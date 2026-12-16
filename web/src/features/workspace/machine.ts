import type { DropzoneResult, IngestRejected, PackResult, Workspace } from '../../api/types';
import { EMPTY_FILTERS, filtersSig } from './packFilters';

const EMPTY_SIG = filtersSig(EMPTY_FILTERS);

/**
 * Máquina de estados de APRESENTAÇÃO do Workspace (004 §Fluxos/1). Separada dos contratos
 * persistidos: o que vem do servidor (etapa, tarefa, decisões) nunca é inventado aqui.
 * Estado local (ex.: "copiado nesta sessão") não comprova envio ao chat.
 */
export type FocusTarget = 'copy' | 'dropzone' | 'copyPrompt' | 'run' | 'history';

export type DropzoneState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; result: DropzoneResult }
  | { status: 'save_error'; message: string }
  | { status: 'copy_error'; result: DropzoneResult }
  | { status: 'copied'; result: DropzoneResult };

export type DzInvalidReason = 'missing' | 'modified' | 'stale' | 'replaced';

export interface UiState {
  key: string | null; // projeto|tarefa|etapa|perfil a que o estado pertence
  /** `sig`: assinatura dos filtros efêmeros com que `data` foi montado (D-076). Diferente da atual = pacote obsoleto. */
  pack: { status: 'loading' | 'ready' | 'error'; data: PackResult | null; error?: string; sig?: string };
  copied: 'none' | 'full' | 'prompt';
  copyFailed: boolean; // clipboard negado/indisponível → cópia manual
  submitting: boolean;
  validation: IngestRejected | null;
  opError: { message: string; stale?: boolean } | null;
  pendingText: string | null; // retido só em memória para recuperação
  dropzone: DropzoneState;
  focusRequest: { id: number; target: FocusTarget; force?: boolean } | null;
  pendingFocus: boolean; // aguardando o pacote da próxima etapa para focar o CTA
  pendingForce: boolean; // o foco pendente veio de uma ação explícita de contexto (criar/reabrir/trocar tarefa)
  /** Outra gravação mudou a Dropzone depois da nossa: o prompt local não vale mais (D-053). */
  dzExternalChange: boolean;
  /** Por que o arquivo/prompt deixou de valer (D-107); null quando não há invalidação. */
  dzInvalidReason: DzInvalidReason | null;
  /** Os filtros do Raio-X mudaram depois de uma gravação: o arquivo/prompt gravados não correspondem à configuração atual. */
  dzConfigChanged: boolean;
}

export const initialState: UiState = {
  key: null,
  pack: { status: 'loading', data: null },
  copied: 'none',
  copyFailed: false,
  submitting: false,
  validation: null,
  opError: null,
  pendingText: null,
  dropzone: { status: 'idle' },
  focusRequest: null,
  pendingFocus: false,
  pendingForce: false,
  dzExternalChange: false,
  dzInvalidReason: null,
  dzConfigChanged: false,
};

export type Action =
  | { type: 'KEY_CHANGED'; key: string | null }
  | { type: 'PACK_LOADING'; key: string }
  | { type: 'PACK_READY'; key: string; data: PackResult; sig?: string }
  | { type: 'FILTERS_CHANGED'; key: string }
  | { type: 'PACK_FAILED'; key: string; error: string }
  | { type: 'COPY_RESULT'; key: string; ok: boolean; kind: 'full' | 'prompt' }
  | { type: 'DZ_SAVING'; key: string }
  | { type: 'DZ_SAVED'; key: string; result: DropzoneResult }
  | { type: 'DZ_SAVE_FAILED'; key: string; message: string }
  | { type: 'DZ_COPY_RESULT'; key: string; ok: boolean }
  | { type: 'SUBMIT_START'; key: string; text: string }
  | { type: 'SUBMIT_REJECTED'; key: string; result: IngestRejected }
  | { type: 'SUBMIT_FAILED'; key: string; message: string; stale?: boolean }
  | { type: 'SUBMIT_OK'; ws: Workspace }
  | { type: 'CONTEXT_APPLIED'; ws: Workspace } // criar/reabrir/trocar tarefa: contexto novo confirmado pelo servidor
  | { type: 'EXTERNAL_ADVANCE'; key: string } // handoff ingerido por fora (CLI/MCP/Inbox/outra aba): artefatos e pedidos de foco antigos caem
  | { type: 'DZ_INVALIDATED'; key: string; reason?: DzInvalidReason }
  | { type: 'DISMISS_VALIDATION' }
  | { type: 'DISMISS_OPERROR' }
  | { type: 'DISMISS_COPY_FAILED' }
  | { type: 'FOCUS_CONSUMED'; id: number };

let focusSeq = 0;

export function focusTargetFor(ws: Workspace | null, pack: PackResult | null): FocusTarget | null {
  if (!ws?.task || ws.task.status !== 'open' || !ws.stage) return 'history';
  if (ws.stage.tool === 'claude-code') return 'run';
  if (!pack) return null;
  return pack.over_limit ? 'dropzone' : 'copy';
}

export function reducer(state: UiState, a: Action): UiState {
  switch (a.type) {
    case 'KEY_CHANGED':
      // Troca de projeto/tarefa/etapa/perfil: descarta tudo que era transitório e local.
      if (a.key === state.key) return state;
      return { ...initialState, key: a.key, pendingFocus: state.pendingFocus, pendingForce: state.pendingForce, focusRequest: state.focusRequest };
    case 'PACK_LOADING':
      return a.key !== state.key ? state : { ...state, pack: { status: 'loading', data: state.pack.data, sig: state.pack.sig } };
    case 'FILTERS_CHANGED': {
      // D-076: o prompt/arquivo da Dropzone e a cópia do prompt pertencem à configuração anterior. O indicador histórico
      // (D-053) fica no hook; aqui só se invalida o estado operacional.
      if (a.key !== state.key) return state;
      const hadDz = state.dropzone.status === 'saved' || state.dropzone.status === 'copied' || state.dropzone.status === 'copy_error';
      if (!hadDz && state.dropzone.status !== 'save_error') return state;
      return { ...state, dropzone: { status: 'idle' }, dzConfigChanged: hadDz || state.dzConfigChanged, copied: state.copied === 'prompt' ? 'none' : state.copied };
    }
    case 'PACK_READY': {
      if (a.key !== state.key) return state; // resposta obsoleta (outra tarefa/perfil/etapa): ignorar
      const next: UiState = { ...state, pack: { status: 'ready', data: a.data, sig: a.sig ?? EMPTY_SIG } };
      if (state.pendingFocus) {
        const target = a.data.over_limit ? 'dropzone' : 'copy';
        return { ...next, pendingFocus: false, pendingForce: false, focusRequest: { id: ++focusSeq, target, force: state.pendingForce || undefined } };
      }
      return next;
    }
    case 'PACK_FAILED':
      return a.key !== state.key ? state : { ...state, pack: { status: 'error', data: null, error: a.error } };
    case 'COPY_RESULT':
      if (a.key !== state.key) return state;
      return a.ok ? { ...state, copied: a.kind, copyFailed: false } : { ...state, copyFailed: true };
    case 'DZ_SAVING':
      return a.key !== state.key ? state : { ...state, dropzone: { status: 'saving' }, dzExternalChange: false, dzInvalidReason: null, dzConfigChanged: false };
    case 'DZ_INVALIDATED':
      // outra gravação substituiu o arquivo: o prompt copiável antigo deixa de ser oferecido como atual
      return a.key !== state.key || state.dropzone.status === 'idle' || state.dropzone.status === 'saving' ? state : { ...state, dropzone: { status: 'idle' }, dzExternalChange: true, dzInvalidReason: a.reason ?? 'replaced', copied: state.copied === 'prompt' ? 'none' : state.copied };
    case 'DZ_SAVED':
      // Gravação confirmada → 2º gesto: focar "Copiar só o prompt".
      return a.key !== state.key ? state : { ...state, dropzone: { status: 'saved', result: a.result }, focusRequest: { id: ++focusSeq, target: 'copyPrompt' } };
    case 'DZ_SAVE_FAILED':
      return a.key !== state.key ? state : { ...state, dropzone: { status: 'save_error', message: a.message } };
    case 'DZ_COPY_RESULT': {
      if (a.key !== state.key || (state.dropzone.status !== 'saved' && state.dropzone.status !== 'copy_error' && state.dropzone.status !== 'copied')) return state;
      const result = state.dropzone.result;
      return a.ok
        ? { ...state, dropzone: { status: 'copied', result }, copied: 'prompt', copyFailed: false }
        : { ...state, dropzone: { status: 'copy_error', result } };
    }
    case 'SUBMIT_START':
      if (state.submitting || a.key !== state.key) return state; // uma submissão por vez
      return { ...state, submitting: true, validation: null, opError: null, pendingText: a.text };
    case 'SUBMIT_REJECTED':
      return a.key !== state.key ? state : { ...state, submitting: false, validation: a.result, pendingText: null };
    case 'SUBMIT_FAILED':
      return a.key !== state.key ? state : { ...state, submitting: false, opError: { message: a.message, stale: a.stale }, pendingText: a.stale ? null : state.pendingText };
    case 'SUBMIT_OK':
    case 'CONTEXT_APPLIED': {
      // Persistido no servidor: a nova etapa/tarefa vem no workspace. O foco vai para o CTA correspondente.
      // Após ingestão o foco é "suave" (não rouba foco movido de propósito); após criar/reabrir é explícito.
      const force = a.type === 'CONTEXT_APPLIED';
      const target = focusTargetFor(a.ws, null);
      const immediate = target === 'run' || target === 'history';
      return {
        ...initialState,
        key: state.key,
        pack: { status: 'loading', data: null },
        pendingFocus: !immediate,
        pendingForce: !immediate && force,
        focusRequest: immediate ? { id: ++focusSeq, target: target!, force: force || undefined } : null,
      };
    }
    case 'EXTERNAL_ADVANCE':
      // D-165/D-166: nada de clipboard/arquivos/rascunhos é tocado aqui — só o estado de apresentação. O pacote é refeito pelo hook.
      return a.key !== state.key ? state : { ...initialState, key: state.key, pack: { status: 'loading', data: null } };
    case 'DISMISS_VALIDATION':
      return { ...state, validation: null };
    case 'DISMISS_OPERROR':
      return { ...state, opError: null, pendingText: null };
    case 'DISMISS_COPY_FAILED':
      return { ...state, copyFailed: false };
    case 'FOCUS_CONSUMED':
      return state.focusRequest?.id === a.id ? { ...state, focusRequest: null } : state;
  }
}

export type CardMode =
  | 'no_task' | 'completed' | 'closed' | 'claude_code' | 'submitting' | 'op_error' | 'validation_error'
  | 'loading' | 'pack_error' | 'over_limit' | 'awaiting' | 'ready';

/** Modo do card principal: uma função pura de (workspace, estado de UI). */
export function cardMode(ws: Workspace, s: UiState): CardMode {
  if (!ws.task) return 'no_task';
  if (ws.task.status === 'closed') return 'closed'; // encerrada à mão: nunca "concluída" (D-049)
  if (ws.task.status !== 'open' || !ws.stage) return 'completed';
  if (ws.stage.tool === 'claude-code') return 'claude_code';
  if (s.submitting) return 'submitting';
  if (s.opError) return 'op_error';
  if (s.validation) return 'validation_error';
  if (s.pack.status === 'error') return 'pack_error';
  if (s.pack.status === 'loading' && !s.pack.data) return 'loading';
  if (s.copied !== 'none') return 'awaiting';
  if (s.pack.data?.over_limit) return 'over_limit';
  return 'ready';
}

/** A colagem de handoff é aceita nestes modos (inclusive "pronto": retorno vindo de cópia externa/reload). */
export const PASTE_ELIGIBLE: CardMode[] = ['ready', 'over_limit', 'awaiting', 'validation_error'];

export const workspaceKey = (ws: Workspace | null, profile: string | null) =>
  ws ? `${ws.project.slug}|${ws.task?.id ?? '-'}|${ws.stage?.id ?? '-'}|${profile ?? '-'}` : null;
