import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { SettingsDoc, Workspace } from '../api/types';
import type { InboxRemote } from './useWorkspaceState';
import { LocalOps, notifyTag, reconcile, type Baseline, type NotifyCategory } from '../lib/notifyDetect';

type Prefs = SettingsDoc['notifications'];

export interface NotificationsInput {
  slug: string;
  ws: Workspace | null;
  conn: 'connecting' | 'connected' | 'reconnecting';
  /** Época de sincronização atual e a época em que `ws`/`inbox` foram lidos: só leituras da época atual formam linha de base. */
  epoch: number;
  wsEpoch: number;
  inbox: InboxRemote;
  ctxSig: string;
  local: LocalOps;
  /** Muda quando as configurações globais mudam (SSE `settings` ou gravação pelo drawer). */
  settingsKey: string | number;
}

const supported = () => typeof Notification !== 'undefined';
const viewing = () => document.visibilityState === 'visible' && document.hasFocus();

/**
 * Notificações nativas do navegador (D-189..D-191), derivadas de DELTAS reconciliados — nunca diretamente de SSE.
 * Sem linha de base confiável (primeira carga, F5, reconexão, troca de projeto/tarefa) nada é emitido. Permissão é pedida só
 * pelo drawer, por clique. Clicar na notificação apenas foca a aba: nunca ingere nem altera o pipeline.
 * Também é a única dona de `document.title` (contador de eventos únicos não vistos).
 */
export function useNotifications(i: NotificationsInput) {
  const { slug, ws, conn, epoch, wsEpoch, inbox, ctxSig, local, settingsKey } = i;
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [unseen, setUnseen] = useState(0);
  const prefsRef = useRef<Prefs | null>(null);
  prefsRef.current = prefs;
  const baseRef = useRef<Baseline | null>(null);
  const notified = useRef(new Set<string>());
  const wsRef = useRef(ws);
  wsRef.current = ws;
  const slugRef = useRef(slug);
  slugRef.current = slug;
  const seq = useRef(0);

  // Preferências persistidas (categorias ausentes = true vêm resolvidas do servidor). Falha: sem notificações, nunca defaults inventados.
  useEffect(() => {
    const my = ++seq.current;
    api.settings().then((d) => { if (my === seq.current) setPrefs(d.notifications); }).catch(() => { if (my === seq.current) setPrefs(null); });
    return () => { seq.current++; };
  }, [settingsKey, epoch]);

  const emit = useCallback((category: NotifyCategory, identity: string) => {
    const p = prefsRef.current;
    if (!p || !p[category] || !supported() || Notification.permission !== 'granted') return; // permissão = interruptor geral (D-176)
    if (viewing()) return; // aba em uso: sem alerta externo
    const tag = notifyTag(slugRef.current, category, identity);
    if (notified.current.has(tag)) return;
    notified.current.add(tag);
    setUnseen((n) => n + 1);
    const w = wsRef.current;
    const lines: string[] = [];
    if (category === 'inbox_ready') lines.push('Novo handoff disponível.');
    else {
      lines.push('Handoff recebido externamente.');
    }
    lines.push(`${w?.project.name ?? slugRef.current}${w?.task ? ` · ${w.task.id}` : ''}`);
    if (category === 'external_ingest' && w?.task) {
      if (w.task.status === 'done') lines.push('Tarefa concluída.');
      else if (w.stage) lines.push(`Próxima etapa: ${w.stage.label}`); // só o que o servidor confirmou
    }
    try {
      const n = new Notification('AI Handoff Hub', { body: lines.join('\n'), tag });
      n.onclick = () => { try { window.focus(); n.close(); } catch { /* sem foco: ignora */ } };
    } catch { /* navegador recusou: o contador já registrou o evento */ }
  }, []);

  // Handoffs externos que chegaram durante uma operação local e não eram o eco confirmado.
  useEffect(() => {
    local.setRelease((ids) => ids.forEach((id) => emit('external_ingest', id)));
    return () => local.setRelease(null);
  }, [local, emit]);

  // Reconciliação: só com leitura confiável da época atual.
  useEffect(() => {
    const trusted = conn === 'connected' && ws !== null && ws.project.slug === slug && wsEpoch === epoch;
    if (!trusted) { baseRef.current = null; return; }
    const taskId = ws.task?.id ?? null;
    const inboxOk = inbox.status === 'ok' && inbox.epoch === epoch && inbox.ctxSig === ctxSig && inbox.data !== null
      && inbox.data.project === slug && inbox.data.context.task === taskId && inbox.data.context.stage === (ws.stage?.id ?? null);
    const facts = {
      slug,
      taskId,
      handoffId: ws.last_handoff ? `${ws.last_handoff.file}|${ws.last_handoff.mtime}` : null,
      inbox: inboxOk && inbox.data
        ? { ctx: ctxSig, valid: inbox.data.files.filter((f) => f.ok && f.sha256).map((f) => ({ file: f.file, sha256: f.sha256 as string })) }
        : null,
    };
    const r = reconcile(baseRef.current, facts);
    baseRef.current = r.base;
    if (r.handoff && !local.isOwn(r.handoff)) {
      if (local.busy) local.defer(r.handoff); // não presume autoria: espera a resposta confirmar
      else emit('external_ingest', r.handoff);
    }
    for (const k of r.inbox) emit('inbox_ready', k);
  }, [conn, ws, wsEpoch, epoch, inbox, ctxSig, slug, local, emit]);

  // Troca de projeto: contador e dedupe pertencem à sessão do projeto em foco.
  useEffect(() => { baseRef.current = null; notified.current = new Set(); setUnseen(0); }, [slug]);

  // Contador: zera ao voltar com a aba visível e focada.
  useEffect(() => {
    const clear = () => { if (viewing()) setUnseen(0); };
    document.addEventListener('visibilitychange', clear);
    window.addEventListener('focus', clear);
    return () => { document.removeEventListener('visibilitychange', clear); window.removeEventListener('focus', clear); };
  }, []);

  // Único escritor de document.title; restaura ao desmontar.
  const baseTitle = useRef<string | null>(null);
  useEffect(() => {
    if (baseTitle.current === null) baseTitle.current = document.title;
    document.title = unseen > 0 ? `(${unseen}) ${baseTitle.current}` : baseTitle.current;
  }, [unseen]);
  useEffect(() => () => { if (baseTitle.current !== null) document.title = baseTitle.current; }, []);

  return { unseen };
}
