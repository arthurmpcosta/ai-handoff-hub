import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api, ApiError, RejectedError } from '../api/client';
import type { DropzoneStatusResult, PackFilters, Workspace } from '../api/types';
import { EMPTY_FILTERS, filtersSig, normalizeFilters, normalizePath } from '../features/workspace/packFilters';
import { copyText } from '../lib/clipboard';
import { cardMode, initialState, reducer, workspaceKey } from '../features/workspace/machine';
import { useToast } from '../components/ui/Toast';

export type Connection = 'connecting' | 'connected' | 'reconnecting';

/**
 * Estado REMOTO da Dropzone (D-107): a fonte autoritativa é GET /dropzone (arquivo + metadados + integridade), não a memória da aba.
 * Falha de consulta NÃO é arquivo ausente: os dados anteriores ficam, marcados como não verificados.
 */
export interface DropzoneRemote {
  status: 'loading' | 'ok' | 'error';
  data: DropzoneStatusResult | null;
  error: string | null;
  /** Momento (desta sessão) da última verificação bem-sucedida; null = nunca verificado. */
  verifiedAt: number | null;
}
const DZ_DEBOUNCE_MS = 80; // agrupa HTTP + SSE + reconexão da MESMA gravação numa só consulta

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
  const [dzRemote, setDzRemote] = useState<DropzoneRemote>({ status: 'loading', data: null, error: null, verifiedAt: null });
  const dzSeq = useRef(0);
  const dzTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // D-110: projeto removido do registro (em outra aba ou pelo terminal). Bloqueia ações, fecha SSE e devolve ao Picker.
  const [gone, setGone] = useState(false);
  const goneRef = useRef(false);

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

  const markGone = useCallback(() => {
    if (goneRef.current) return;
    goneRef.current = true;
    loadSeq.current++; // respostas em voo deixam de valer
    dzSeq.current++;
    clearTimeout(dzTimer.current);
    packRev.current++;
    dispatch({ type: 'KEY_CHANGED', key: null }); // pacotes/estado operacional descartados
    setGone(true);
  }, []);
  /** Só marca remoção depois de confirmar no registro: 404 isolado ou falha de rede não bastam (D-110). */
  const confirmGone = useCallback(async () => {
    try {
      const r = await api.projects();
      if (!r.projects.some((p) => p.slug === slugRef.current)) markGone();
    } catch { /* sem resposta: não é remoção */ }
  }, [markGone]);

  const refreshDropzone = useCallback(() => {
    if (goneRef.current) return;
    clearTimeout(dzTimer.current);
    dzTimer.current = setTimeout(() => {
      const my = ++dzSeq.current;
      const startedIn = slugRef.current;
      api.dropzoneStatus(startedIn).then((d) => {
        if (my !== dzSeq.current || slugRef.current !== startedIn) return;
        setDzRemote({ status: 'ok', data: d, error: null, verifiedAt: Date.now() });
      }).catch((e) => {
        if (my !== dzSeq.current || slugRef.current !== startedIn) return;
        if (e instanceof ApiError && e.code === 'unknown_project') { void confirmGone(); return; }
        setDzRemote((prev) => ({ ...prev, status: 'error', error: e instanceof ApiError ? e.message : 'Falha ao verificar a Dropzone.' }));
      });
    }, DZ_DEBOUNCE_MS);
  }, [confirmGone]);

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
        if (e.code === 'unknown_project') { void confirmGone(); return; }
        setLoadError(e);
        if (e.isNetwork) setConn('reconnecting');
      }
    }
  }, [slug, confirmGone]);

  // trocou de projeto: recomeça do zero (nada de estado local do projeto anterior)
  useEffect(() => {
    setWs(null);
    setLoadError(null);
    setOverride(null);
    setConn('connecting');
    setDzRemote({ status: 'loading', data: null, error: null, verifiedAt: null });
    goneRef.current = false;
    setGone(false);
    loadSeq.current++;
    void load();
    refreshDropzone();
  }, [slug, load, refreshDropzone]);

  useEffect(() => {
    dispatch({ type: 'KEY_CHANGED', key });
  }, [key]);

  // SSE
  useEffect(() => {
    if (typeof EventSource === 'undefined' || gone) return; // projeto removido: nenhuma reconexão (sem loop)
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
      if (seenHello) { schedule(true); refreshDropzone(); } // reconectou: reconcilia com o servidor
      seenHello = true;
    });
    es.onerror = () => setConn('reconnecting');
    es.addEventListener('changed', (e) => {
      const kinds: string[] = JSON.parse((e as MessageEvent).data).kinds ?? [];
      schedule(kinds.some((k) => PACK_KINDS.has(k)));
    });
    es.addEventListener('ingested', () => schedule(true));
    es.addEventListener('terminal', () => schedule(false));
    // Gravação na Dropzone: o evento só AVISA; o estado vem de GET /dropzone e a invalidação do prompt local é decidida pelos
    // metadados/hash (o eco da nossa própria gravação tem o mesmo sha256 e não invalida nada). Nunca toca no clipboard nem no foco.
    es.addEventListener('dropzone', () => refreshDropzone());
    // Projeto desregistrado por outra aba/CLI: o servidor avisa e encerra o stream; confirmamos no registro antes de sair.
    es.addEventListener('removed', () => void confirmGone());
    return () => {
      clearTimeout(timer);
      es.close();
    };
  }, [slug, load, refreshDropzone, confirmGone, gone]);

  // Voltar para a aba: só atualiza dados (sem mexer no foco).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void load();
        refreshDropzone();
        setPackTick((t) => t + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load, refreshDropzone]);

  // Preparar o pacote ANTES de habilitar o copiar (o texto precisa estar pronto para o gesto).
  const needsPack = Boolean(!gone && ws?.task && ws.task.status === 'open' && ws.stage && ws.stage.tool !== 'claude-code');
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

  // Dropzone: reverifica quando a tarefa/etapa em foco muda (o servidor recalcula stale) — sem hash no Workspace (D-103).
  useEffect(() => { refreshDropzone(); }, [scope, refreshDropzone]);

  // Invalidação do prompt operacional (D-107/D-108): só com EVIDÊNCIA vinda do servidor — arquivo sumiu, foi editado, pertence a outro
  // contexto ou o sha256 difere do que ESTA aba gravou. Eco da mesma gravação (mesmo hash) não invalida. Não mexe no clipboard
  // e não impede a ingestão de um retorno válido.
  useEffect(() => {
    const d = state.dropzone;
    const remote = dzRemote.data;
    if (!key || !remote || (d.status !== 'saved' && d.status !== 'copied' && d.status !== 'copy_error')) return;
    const mine = d.result.meta?.sha256 ?? null;
    let reason: 'missing' | 'modified' | 'stale' | 'replaced' | null = null;
    if (!remote.exists) reason = 'missing';
    else if (remote.modified_externally) reason = 'modified';
    else if (remote.stale) reason = 'stale';
    else if (mine && (!remote.meta || remote.meta.sha256 !== mine)) reason = 'replaced';
    if (reason) dispatch({ type: 'DZ_INVALIDATED', key, reason });
  }, [dzRemote.data, state.dropzone, key]);

  /* ----------------------------- ações (todas por gesto do usuário) ----------------------------- */

  const copyPack = useCallback(() => {
    const text = state.pack.data?.text;
    if (!text || !key) return;
    // Guard no handler, além do disabled visual (D-076): o pacote tem de corresponder aos filtros ATUAIS.
    if (state.pack.status !== 'ready' || state.pack.sig !== sigRef.current) return;
    void copyText(text).then((ok) => dispatch({ type: 'COPY_RESULT', key, ok, kind: 'full' })); // 1ª instrução é a cópia: dentro do gesto
  }, [state.pack.data, state.pack.status, state.pack.sig, key]);

  const saveDropzone = useCallback(() => {
    if (!key || goneRef.current || dzFlight.current || mutRef.current || inFlight.current || state.dropzone.status === 'saving') return;
    if (state.pack.status !== 'ready' || state.pack.sig !== sigRef.current) return; // só grava com snapshot correspondente à configuração atual
    const snapshot = normalizeFilters(filterRef.current.key === key ? filterRef.current.f : EMPTY_FILTERS); // configuração imutável desta gravação
    dzFlight.current = true;
    dispatch({ type: 'DZ_SAVING', key });
    api
      .dropzone(slug, profile ?? undefined, snapshot)
      .then((result) => {
        dispatch({ type: 'DZ_SAVED', key, result });
        refreshDropzone(); // estado autoritativo (inclui falha de sidecar: aparece como arquivo sem metadados)
      })
      .catch((e) => {
        dispatch({ type: 'DZ_SAVE_FAILED', key, message: e instanceof ApiError ? e.message : 'Falha ao gravar na Dropzone.' });
      })
      .finally(() => { dzFlight.current = false; });
  }, [slug, profile, key, state.dropzone.status, state.pack.status, state.pack.sig, refreshDropzone]);

  const copyPrompt = useCallback(() => {
    const d = state.dropzone;
    if (!key || (d.status !== 'saved' && d.status !== 'copy_error' && d.status !== 'copied')) return;
    void copyText(d.result.prompt).then((ok) => dispatch({ type: 'DZ_COPY_RESULT', key, ok })); // sem regravar o arquivo
  }, [state.dropzone, key]);

  const submit = useCallback(
    async (text: string, expectOverride?: { task: string | null; stage: string | null }) => {
      if (inFlight.current || mutRef.current || dzFlight.current || goneRef.current || !key || !ws) return; // uma submissão por vez; nunca durante mutação de contexto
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
      refreshDropzone: () => { void refreshDropzone(); },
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
    [load, slug, scope, setExcluded, setDiffOff, clearFilters, dropFilters, refreshDropzone],
  );

  /**
   * Mutação de contexto (criar/encerrar/reabrir/trocar tarefa), com guard síncrono. Só aplica o que o servidor confirmou
   * (o endpoint devolve o Workspace). Resposta perdida: recarrega do servidor e relança — nunca repete sozinha.
   */
  const mutate = useCallback(
    async (kind: ContextMutation, call: () => Promise<Workspace>, focus: boolean): Promise<Workspace> => {
      if (inFlight.current || dzFlight.current || mutRef.current || goneRef.current) throw new ContextBusyError();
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
  return { ws, setWs, loadError, conn, state, mode, profile, key, filters, packFresh, mutating, contextBusy, dzRemote, gone, createTask, focusTask, reopenTask, closeTask, copyPack, saveDropzone, copyPrompt, submit, retrySubmit, ...actions };
}
