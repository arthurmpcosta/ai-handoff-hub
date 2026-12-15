import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api, ApiError, RejectedError } from '../api/client';
import type { PackFilters, Workspace } from '../api/types';
import { EMPTY_FILTERS, filtersSig, normalizeFilters, normalizePath } from '../features/workspace/packFilters';
import { copyText } from '../lib/clipboard';
import { cardMode, initialState, reducer, workspaceKey } from '../features/workspace/machine';
import { useToast } from '../components/ui/Toast';

export type Connection = 'connecting' | 'connected' | 'reconnecting';

/** Última gravação conhecida da Dropzone do projeto (D-053): informação de sessão, não vinculada à tarefa em foco. */
export interface DropzoneSessionInfo {
  project: string;
  task: string;
  stage: string;
  path: string;
  /** 'confirmed' só quando uma gravação anterior da MESMA sessão foi vista e esta é uma gravação distinta. */
  overwrite: 'confirmed' | 'unknown';
  /** Momento em que a confirmação chegou a ESTA sessão do navegador (não é horário de gravação em disco). */
  observedAt: number;
}
const dzSessions = new Map<string, DropzoneSessionInfo>(); // sobrevive à troca de tarefa e de tela; nunca mistura projetos
const ECHO_WINDOW_MS = 8000;

export type ContextMutation = 'create' | 'close' | 'reopen' | 'focus';
/** Mutação de contexto recusada porque outra operação está em voo (guard síncrono). */
export class ContextBusyError extends Error {
  constructor() { super('Há outra operação em andamento. Aguarde terminar.'); }
}
// `project` (perfis) e `templates` também invalidam o pacote preparado (D-063: perfis e templates são vivos).
const PACK_KINDS = new Set(['state', 'decisions', 'handoffs', 'task', 'pipeline', 'inbox', 'project', 'templates']);
export const PACK_DEBOUNCE_MS = 200;

/**
 * Estado do Workspace: retrato do servidor + máquina de apresentação + SSE.
 * Regras (004/D-028): reidratar do servidor em reload/reconexão; ignorar respostas obsoletas
 * (por sequência e por chave projeto|tarefa|etapa|perfil); NUNCA escrever no clipboard fora de um gesto.
 */
export function useWorkspaceState(slug: string) {
  const toast = useToast();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [conn, setConn] = useState<Connection>('connecting');
  const [override, setOverride] = useState<{ scope: string; profile: string } | null>(null);
  const [packTick, setPackTick] = useState(0);
  // Filtros efêmeros do Raio-X (D-056/D-076), amarrados à chave do contexto: trocar projeto/tarefa/etapa/perfil os zera sem
  // nenhum efeito intermediário (nunca há fetch com filtro de outro contexto). Ref síncrona para os guards dos handlers.
  const [filterState, setFilterState] = useState<{ key: string | null; f: PackFilters }>({ key: null, f: EMPTY_FILTERS });
  const filterRef = useRef(filterState);
  const packRev = useRef(0); // revisão monotônica: só a resposta da requisição mais recente vale (mesmo com a mesma chave)
  const lastFetchedSig = useRef<string | null>(null);
  const [state, dispatch] = useReducer(reducer, initialState);
  const loadSeq = useRef(0);
  const inFlight = useRef(false);
  const submitExpect = useRef<{ task: string | null; stage: string | null } | null>(null);
  // Autoridade única de mutações de contexto (D-050): guards síncronos além do disabled visual.
  const mutRef = useRef<ContextMutation | null>(null);
  const dzFlight = useRef(false);
  const slugRef = useRef(slug);
  slugRef.current = slug;
  const [mutating, setMutating] = useState<ContextMutation | null>(null);
  const [dzInfo, setDzInfo] = useState<DropzoneSessionInfo | null>(() => dzSessions.get(slug) ?? null);
  const echoes = useRef<{ task: string; stage: string; at: number }[]>([]);

  const scope = ws?.task && ws.stage ? `${ws.task.id}|${ws.stage.id}` : null;
  const profile = ws?.stage ? (override && override.scope === scope ? override.profile : ws.stage.context_profile) : null;
  const key = workspaceKey(ws, profile);
  const keyRef = useRef(key);
  keyRef.current = key;
  const filters = filterState.key === key ? filterState.f : EMPTY_FILTERS;
  const sig = filtersSig(filters);
  const sigRef = useRef(sig);
  sigRef.current = sig;
  filterRef.current = { key, f: filters };
  const mode = ws ? cardMode(ws, state) : null;
  /** Qualquer operação que mude ou dependa do contexto ativo está em voo (ingestão, Dropzone, criar/encerrar/reabrir/trocar). */
  const contextBusy = state.submitting || state.dropzone.status === 'saving' || mutating !== null;

  const applyDropzoneWrite = useCallback((w: { task: string; stage: string; path: string }) => {
    const prev = dzSessions.get(slugRef.current) ?? null;
    const next: DropzoneSessionInfo = { project: slugRef.current, ...w, overwrite: prev ? 'confirmed' : 'unknown', observedAt: Date.now() };
    dzSessions.set(slugRef.current, next);
    setDzInfo(next);
  }, []);

  const load = useCallback(async () => {
    const id = ++loadSeq.current;
    try {
      const w = await api.workspace(slug);
      if (id !== loadSeq.current) return; // resposta atrasada de uma leitura anterior
      setWs(w);
      setLoadError(null);
    } catch (e) {
      if (id !== loadSeq.current) return;
      if (e instanceof ApiError) {
        setLoadError(e);
        if (e.isNetwork) setConn('reconnecting');
      }
    }
  }, [slug]);

  // trocou de projeto: recomeça do zero (nada de estado local do projeto anterior)
  useEffect(() => {
    setWs(null);
    setLoadError(null);
    setOverride(null);
    setConn('connecting');
    setDzInfo(dzSessions.get(slug) ?? null);
    echoes.current = [];
    loadSeq.current++;
    void load();
  }, [slug, load]);

  useEffect(() => {
    dispatch({ type: 'KEY_CHANGED', key });
  }, [key]);

  // SSE
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(`/api/events?project=${encodeURIComponent(slug)}`);
    let seenHello = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (refreshPack: boolean) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void load();
        if (refreshPack) setPackTick((t) => t + 1);
      }, 150);
    };
    es.addEventListener('hello', () => {
      setConn('connected');
      if (seenHello) schedule(true); // reconectou: reconcilia com o servidor
      seenHello = true;
    });
    es.onerror = () => setConn('reconnecting');
    es.addEventListener('changed', (e) => {
      const kinds: string[] = JSON.parse((e as MessageEvent).data).kinds ?? [];
      schedule(kinds.some((k) => PACK_KINDS.has(k)));
    });
    es.addEventListener('ingested', () => schedule(true));
    es.addEventListener('terminal', () => schedule(false));
    // Gravação na Dropzone (D-053): o eco da NOSSA gravação (resposta HTTP + SSE) conta uma vez só. Evento externo
    // atualiza o indicador e invalida o prompt local; nunca toca no clipboard nem no foco.
    es.addEventListener('dropzone', (e) => {
      let d: { path?: string; stage?: string; task?: string } = {};
      try { d = JSON.parse((e as MessageEvent).data); } catch { return; }
      if (!d.path || !d.stage || !d.task) return;
      const now = Date.now();
      echoes.current = echoes.current.filter((x) => now - x.at <= ECHO_WINDOW_MS);
      const i = echoes.current.findIndex((x) => x.task === d.task && x.stage === d.stage);
      if (i >= 0) { echoes.current.splice(i, 1); return; }
      applyDropzoneWrite({ task: d.task, stage: d.stage, path: d.path });
      if (keyRef.current) dispatch({ type: 'DZ_INVALIDATED', key: keyRef.current });
    });
    return () => {
      clearTimeout(timer);
      es.close();
    };
  }, [slug, load, applyDropzoneWrite]);

  // Voltar para a aba: só atualiza dados (sem mexer no foco).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void load();
        setPackTick((t) => t + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // Preparar o pacote ANTES de habilitar o copiar (o texto precisa estar pronto para o gesto).
  const needsPack = Boolean(ws?.task && ws.task.status === 'open' && ws.stage && ws.stage.tool !== 'claude-code');
  useEffect(() => {
    if (!key || !needsPack) return;
    const ctrl = new AbortController();
    const f = filterRef.current.key === key ? filterRef.current.f : EMPTY_FILTERS;
    const mySig = filtersSig(f);
    dispatch({ type: 'PACK_LOADING', key }); // já invalida a cópia (pack.sig ≠ assinatura atual) enquanto espera
    // Alterações de filtro: debounce curto (agrupa cliques rápidos). Demais causas: imediato.
    const delay = lastFetchedSig.current !== null && lastFetchedSig.current !== mySig ? PACK_DEBOUNCE_MS : 0;
    lastFetchedSig.current = mySig;
    const timer = setTimeout(() => {
      const rev = ++packRev.current;
      api
        .pack(slug, profile ?? undefined, ctrl.signal, normalizeFilters(f))
        .then((data) => { if (rev === packRev.current) dispatch({ type: 'PACK_READY', key, data, sig: mySig }); })
        .catch((e) => {
          if ((e as Error).name === 'AbortError' || rev !== packRev.current) return;
          dispatch({ type: 'PACK_FAILED', key, error: e instanceof ApiError ? e.message : 'Falha ao preparar o pacote.' });
        });
    }, delay);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [key, needsPack, slug, profile, packTick, sig]);

  /* ----------------------------- ações (todas por gesto do usuário) ----------------------------- */

  const copyPack = useCallback(() => {
    const text = state.pack.data?.text;
    if (!text || !key) return;
    // Guard no handler, além do disabled visual (D-076): o pacote tem de corresponder aos filtros ATUAIS.
    if (state.pack.status !== 'ready' || state.pack.sig !== sigRef.current) return;
    void copyText(text).then((ok) => dispatch({ type: 'COPY_RESULT', key, ok, kind: 'full' })); // 1ª instrução é a cópia: dentro do gesto
  }, [state.pack.data, state.pack.status, state.pack.sig, key]);

  const saveDropzone = useCallback(() => {
    if (!key || dzFlight.current || mutRef.current || inFlight.current || state.dropzone.status === 'saving') return;
    if (state.pack.status !== 'ready' || state.pack.sig !== sigRef.current) return; // só grava com snapshot correspondente à configuração atual
    const snapshot = normalizeFilters(filterRef.current.key === key ? filterRef.current.f : EMPTY_FILTERS); // configuração imutável desta gravação
    dzFlight.current = true;
    const echo = { task: ws?.task?.id ?? '', stage: ws?.stage?.id ?? '', at: Date.now() };
    echoes.current.push(echo); // o SSE da própria gravação pode chegar antes da resposta HTTP
    dispatch({ type: 'DZ_SAVING', key });
    api
      .dropzone(slug, profile ?? undefined, snapshot)
      .then((result) => {
        applyDropzoneWrite({ task: result.task, stage: result.stage, path: result.path });
        dispatch({ type: 'DZ_SAVED', key, result });
      })
      .catch((e) => {
        echoes.current = echoes.current.filter((x) => x !== echo); // falha não atualiza o indicador
        dispatch({ type: 'DZ_SAVE_FAILED', key, message: e instanceof ApiError ? e.message : 'Falha ao gravar na Dropzone.' });
      })
      .finally(() => { dzFlight.current = false; });
  }, [slug, profile, key, ws, state.dropzone.status, state.pack.status, state.pack.sig, applyDropzoneWrite]);

  const copyPrompt = useCallback(() => {
    const d = state.dropzone;
    if (!key || (d.status !== 'saved' && d.status !== 'copy_error' && d.status !== 'copied')) return;
    void copyText(d.result.prompt).then((ok) => dispatch({ type: 'DZ_COPY_RESULT', key, ok })); // sem regravar o arquivo
  }, [state.dropzone, key]);

  const submit = useCallback(
    async (text: string, expectOverride?: { task: string | null; stage: string | null }) => {
      if (inFlight.current || mutRef.current || dzFlight.current || !key || !ws) return; // uma submissão por vez; nunca durante mutação de contexto
      const expect = expectOverride ?? { task: ws.task?.id ?? null, stage: ws.stage?.id ?? null };
      inFlight.current = true;
      submitExpect.current = expect;
      dispatch({ type: 'SUBMIT_START', key, text });
      try {
        const r = await api.ingest(slug, text, expect);
        dispatch({ type: 'SUBMIT_OK', ws: r.workspace });
        setFilterState({ key: null, f: EMPTY_FILTERS }); // ingestão aceita zera os filtros efêmeros
        setWs(r.workspace);
        setPackTick((t) => t + 1);
        toast(`Handoff salvo · próxima etapa: ${r.workspace.stage?.label ?? 'concluída'}`);
      } catch (e) {
        if (e instanceof RejectedError) dispatch({ type: 'SUBMIT_REJECTED', key, result: e.result });
        else if (e instanceof ApiError && e.code === 'stale') {
          dispatch({ type: 'SUBMIT_FAILED', key, stale: true, message: 'O estado mudou no servidor desde a última leitura. Nada foi gravado; o Workspace foi recarregado.' });
          void load();
        } else if (e instanceof ApiError && e.isNetwork) {
          dispatch({ type: 'SUBMIT_FAILED', key, message: 'Sem resposta do servidor: não dá para saber se o handoff foi salvo. Tentar de novo é seguro — o servidor reconcilia antes de gravar.' });
        } else {
          dispatch({ type: 'SUBMIT_FAILED', key, message: e instanceof ApiError ? e.message : 'Erro inesperado ao enviar o handoff.' });
        }
      } finally {
        inFlight.current = false;
      }
    },
    [key, ws, slug, toast, load],
  );

  const retrySubmit = useCallback(() => {
    if (state.pendingText) void submit(state.pendingText, submitExpect.current ?? undefined);
  }, [state.pendingText, submit]);

  /** Alterar filtros: invalida na hora (guard síncrono via ref) e a máquina descarta o estado da Dropzone. */
  const setFilters = useCallback((update: (cur: PackFilters) => PackFilters) => {
    const k = keyRef.current;
    if (!k || dzFlight.current || inFlight.current || mutRef.current) return; // contexto ocupado: não muda a configuração durante gravação/ingestão
    const cur = filterRef.current.key === k ? filterRef.current.f : EMPTY_FILTERS;
    const next = normalizeFilters(update(cur));
    if (filtersSig(next) === filtersSig(cur)) return;
    filterRef.current = { key: k, f: next };
    sigRef.current = filtersSig(next);
    setFilterState({ key: k, f: next });
    dispatch({ type: 'FILTERS_CHANGED', key: k });
  }, []);
  const setExcluded = useCallback((path: string, excluded: boolean) => setFilters((f) => {
    const p = normalizePath(path);
    const rest = f.excludedFiles.filter((x) => normalizePath(x) !== p);
    return { ...f, excludedFiles: excluded ? [...rest, p] : rest };
  }), [setFilters]);
  const setDiffOff = useCallback((off: boolean) => setFilters((f) => ({ ...f, diffOff: off })), [setFilters]);
  const clearFilters = useCallback(() => setFilters(() => EMPTY_FILTERS), [setFilters]);
  /** Depois de "Tornar permanente" salvo: remove só o que foi efetivamente incorporado ao perfil. */
  const dropFilters = useCallback((paths: string[], diff: boolean) => setFilters((f) => ({
    excludedFiles: f.excludedFiles.filter((x) => !paths.map(normalizePath).includes(normalizePath(x))),
    diffOff: diff ? false : f.diffOff,
  })), [setFilters]);

  const actions = useMemo(
    () => ({
      reload: () => void load(),
      refreshPack: () => setPackTick((t) => t + 1),
      setExcluded, setDiffOff, clearFilters, dropFilters,
      setProfile: (p: string) => scope && setOverride({ scope, profile: p }),
      dismissValidation: () => dispatch({ type: 'DISMISS_VALIDATION' }),
      dismissCopyFailed: () => dispatch({ type: 'DISMISS_COPY_FAILED' }),
      consumeFocus: (id: number) => dispatch({ type: 'FOCUS_CONSUMED', id }),
      dismissOpError: () => {
        dispatch({ type: 'DISMISS_OPERROR' });
        void load();
      },
    }),
    [load, slug, scope, setExcluded, setDiffOff, clearFilters, dropFilters],
  );

  /**
   * Mutação de contexto (criar/encerrar/reabrir/trocar tarefa), com guard síncrono. Só aplica o que o servidor confirmou
   * (o endpoint devolve o Workspace). Resposta perdida: recarrega do servidor e relança — nunca repete sozinha.
   */
  const mutate = useCallback(
    async (kind: ContextMutation, call: () => Promise<Workspace>, focus: boolean): Promise<Workspace> => {
      if (inFlight.current || dzFlight.current || mutRef.current) throw new ContextBusyError();
      mutRef.current = kind;
      setMutating(kind);
      const startedIn = slug;
      try {
        const next = await call();
        if (slugRef.current === startedIn) {
          loadSeq.current++; // invalida leituras anteriores ainda em voo
          setWs(next);
          setLoadError(null);
          if (focus) dispatch({ type: 'CONTEXT_APPLIED', ws: next });
          setPackTick((t) => t + 1);
        }
        return next;
      } catch (e) {
        if (e instanceof ApiError && e.isNetwork) void load(); // reconcilia antes de qualquer nova tentativa
        throw e;
      } finally {
        mutRef.current = null;
        setMutating(null);
      }
    },
    [slug, load],
  );

  const createTask = useCallback((title: string, goal?: string) => mutate('create', async () => (await api.createTask(slug, title, goal)).workspace, true), [mutate, slug]);
  const focusTask = useCallback((id: string) => mutate('focus', () => api.focusTask(slug, id), true), [mutate, slug]);
  const reopenTask = useCallback((id: string) => mutate('reopen', () => api.reopenTask(slug, id), true), [mutate, slug]);
  const closeTask = useCallback((id: string) => mutate('close', () => api.closeTask(slug, id), false), [mutate, slug]);

  const packFresh = state.pack.status === 'ready' && state.pack.sig === sig;
  return { ws, setWs, loadError, conn, state, mode, profile, key, filters, packFresh, mutating, contextBusy, dzInfo, createTask, focusTask, reopenTask, closeTask, copyPack, saveDropzone, copyPrompt, submit, retrySubmit, ...actions };
}
