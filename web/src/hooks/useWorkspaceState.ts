import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api, ApiError, RejectedError } from '../api/client';
import type { Workspace } from '../api/types';
import { copyText } from '../lib/clipboard';
import { cardMode, initialState, reducer, workspaceKey } from '../features/workspace/machine';
import { useToast } from '../components/ui/Toast';

export type Connection = 'connecting' | 'connected' | 'reconnecting';
const PACK_KINDS = new Set(['state', 'decisions', 'handoffs', 'task', 'pipeline', 'inbox', 'project']);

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
  const [state, dispatch] = useReducer(reducer, initialState);
  const loadSeq = useRef(0);
  const inFlight = useRef(false);
  const submitExpect = useRef<{ task: string | null; stage: string | null } | null>(null);

  const scope = ws?.task && ws.stage ? `${ws.task.id}|${ws.stage.id}` : null;
  const profile = ws?.stage ? (override && override.scope === scope ? override.profile : ws.stage.context_profile) : null;
  const key = workspaceKey(ws, profile);
  const mode = ws ? cardMode(ws, state) : null;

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
    return () => {
      clearTimeout(timer);
      es.close();
    };
  }, [slug, load]);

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
    dispatch({ type: 'PACK_LOADING', key });
    api
      .pack(slug, profile ?? undefined, ctrl.signal)
      .then((data) => dispatch({ type: 'PACK_READY', key, data }))
      .catch((e) => {
        if ((e as Error).name === 'AbortError') return;
        dispatch({ type: 'PACK_FAILED', key, error: e instanceof ApiError ? e.message : 'Falha ao preparar o pacote.' });
      });
    return () => ctrl.abort();
  }, [key, needsPack, slug, profile, packTick]);

  /* ----------------------------- ações (todas por gesto do usuário) ----------------------------- */

  const copyPack = useCallback(() => {
    const text = state.pack.data?.text;
    if (!text || !key) return;
    void copyText(text).then((ok) => dispatch({ type: 'COPY_RESULT', key, ok, kind: 'full' })); // 1ª instrução é a cópia: dentro do gesto
  }, [state.pack.data, key]);

  const saveDropzone = useCallback(() => {
    if (!key || state.dropzone.status === 'saving') return;
    dispatch({ type: 'DZ_SAVING', key });
    api
      .dropzone(slug, profile ?? undefined)
      .then((result) => dispatch({ type: 'DZ_SAVED', key, result }))
      .catch((e) => dispatch({ type: 'DZ_SAVE_FAILED', key, message: e instanceof ApiError ? e.message : 'Falha ao gravar na Dropzone.' }));
  }, [slug, profile, key, state.dropzone.status]);

  const copyPrompt = useCallback(() => {
    const d = state.dropzone;
    if (!key || (d.status !== 'saved' && d.status !== 'copy_error' && d.status !== 'copied')) return;
    void copyText(d.result.prompt).then((ok) => dispatch({ type: 'DZ_COPY_RESULT', key, ok })); // sem regravar o arquivo
  }, [state.dropzone, key]);

  const submit = useCallback(
    async (text: string, expectOverride?: { task: string | null; stage: string | null }) => {
      if (inFlight.current || !key || !ws) return; // uma submissão por vez (ref síncrona: colagens duplicadas)
      const expect = expectOverride ?? { task: ws.task?.id ?? null, stage: ws.stage?.id ?? null };
      inFlight.current = true;
      submitExpect.current = expect;
      dispatch({ type: 'SUBMIT_START', key, text });
      try {
        const r = await api.ingest(slug, text, expect);
        dispatch({ type: 'SUBMIT_OK', ws: r.workspace });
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

  const actions = useMemo(
    () => ({
      reload: () => void load(),
      refreshPack: () => setPackTick((t) => t + 1),
      setProfile: (p: string) => scope && setOverride({ scope, profile: p }),
      createTask: async (title: string) => {
        const r = await api.createTask(slug, title);
        setWs(r.workspace);
      },
      focusTask: async (id: string) => {
        setWs(await api.focusTask(slug, id));
      },
      dismissValidation: () => dispatch({ type: 'DISMISS_VALIDATION' }),
      dismissCopyFailed: () => dispatch({ type: 'DISMISS_COPY_FAILED' }),
      consumeFocus: (id: number) => dispatch({ type: 'FOCUS_CONSUMED', id }),
      dismissOpError: () => {
        dispatch({ type: 'DISMISS_OPERROR' });
        void load();
      },
    }),
    [load, slug, scope],
  );

  return { ws, setWs, loadError, conn, state, mode, profile, key, copyPack, saveDropzone, copyPrompt, submit, retrySubmit, ...actions };
}
