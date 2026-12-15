import { describe, expect, it } from 'vitest';
import { cardMode, focusTargetFor, initialState, reducer, workspaceKey, type UiState } from './machine';
import { makePack, makeWs } from '../../test/fake';
import { tokenView } from '../../lib/tokens';

const K = 'demo|T-001|uiux|default';
const ready = (over: Partial<UiState> = {}): UiState => ({ ...initialState, key: K, pack: { status: 'ready', data: makePack() }, ...over });

describe('máquina de estados do Workspace', () => {
  const ws = makeWs();

  it('carregando → pronto quando o pacote da MESMA chave chega', () => {
    let s = reducer(initialState, { type: 'KEY_CHANGED', key: K });
    expect(cardMode(ws, s)).toBe('loading');
    s = reducer(s, { type: 'PACK_READY', key: K, data: makePack() });
    expect(cardMode(ws, s)).toBe('ready');
  });

  it('ignora pacote obsoleto (outra tarefa/etapa/perfil)', () => {
    const s0 = reducer(initialState, { type: 'KEY_CHANGED', key: K });
    const s1 = reducer(s0, { type: 'PACK_READY', key: 'demo|T-002|uiux|default', data: makePack({ text: 'ERRADO' }) });
    expect(s1).toBe(s0);
    expect(cardMode(ws, s1)).toBe('loading');
  });

  it('acima do limite vira variante própria; copiar leva a "aguardando"', () => {
    const over = ready({ pack: { status: 'ready', data: makePack({ tokens: 1500 }) } });
    expect(cardMode(ws, over)).toBe('over_limit');
    expect(cardMode(ws, reducer(over, { type: 'COPY_RESULT', key: K, ok: true, kind: 'full' }))).toBe('awaiting');
  });

  it('falha de cópia mantém "pronto" e sinaliza cópia manual (não finge sucesso)', () => {
    const s = reducer(ready(), { type: 'COPY_RESULT', key: K, ok: false, kind: 'full' });
    expect(cardMode(ws, s)).toBe('ready');
    expect(s.copied).toBe('none');
    expect(s.copyFailed).toBe(true);
  });

  it('trocar de chave descarta estado local (cópia, erros, dropzone) mas não o foco pendente', () => {
    let s = ready({ copied: 'full', validation: { ok: false, errors: [], warnings: [], reformatRequest: 'x' }, pendingFocus: true });
    s = reducer(s, { type: 'KEY_CHANGED', key: 'demo|T-001|implementacao|default' });
    expect(s.copied).toBe('none');
    expect(s.validation).toBeNull();
    expect(s.pendingFocus).toBe(true);
  });

  it('uma submissão por vez', () => {
    const a = reducer(ready(), { type: 'SUBMIT_START', key: K, text: 'um' });
    expect(cardMode(ws, a)).toBe('submitting');
    const b = reducer(a, { type: 'SUBMIT_START', key: K, text: 'dois' });
    expect(b.pendingText).toBe('um');
  });

  it('rejeição mantém contexto; falha de operação retém o texto; stale não retém', () => {
    const sub = reducer(ready(), { type: 'SUBMIT_START', key: K, text: 'T' });
    const rej = reducer(sub, { type: 'SUBMIT_REJECTED', key: K, result: { ok: false, errors: [{ code: 'x', message: 'm' }], warnings: [], reformatRequest: 'r' } });
    expect(cardMode(ws, rej)).toBe('validation_error');
    expect(rej.pack.data).not.toBeNull();
    const fail = reducer(sub, { type: 'SUBMIT_FAILED', key: K, message: 'rede' });
    expect(cardMode(ws, fail)).toBe('op_error');
    expect(fail.pendingText).toBe('T');
    const stale = reducer(sub, { type: 'SUBMIT_FAILED', key: K, message: 's', stale: true });
    expect(stale.pendingText).toBeNull();
  });

  it('aceite zera o transitório e agenda o foco na próxima etapa', () => {
    const next = makeWs({ stageId: 'analise' });
    const s = reducer(ready({ copied: 'full' }), { type: 'SUBMIT_OK', ws: next });
    expect(s.copied).toBe('none');
    expect(s.pendingFocus).toBe(true);
    const k2 = 'demo|T-001|analise|default';
    const k = reducer(s, { type: 'KEY_CHANGED', key: k2 });
    const done = reducer(k, { type: 'PACK_READY', key: k2, data: makePack() });
    expect(done.focusRequest?.target).toBe('copy');
    expect(done.pendingFocus).toBe(false);
  });

  it('foco pós-ingestão: Claude Code → run; acima do limite → dropzone; fim → history', () => {
    expect(reducer(ready(), { type: 'SUBMIT_OK', ws: makeWs({ stageId: 'implementacao' }) }).focusRequest?.target).toBe('run');
    expect(reducer(ready(), { type: 'SUBMIT_OK', ws: makeWs({ stageId: 'fim' }) }).focusRequest?.target).toBe('history');
    expect(focusTargetFor(makeWs(), makePack({ tokens: 5000 }))).toBe('dropzone');
    const k = 'demo|T-001|analise|default';
    let s = reducer(ready(), { type: 'SUBMIT_OK', ws: makeWs({ stageId: 'analise' }) });
    s = reducer(reducer(s, { type: 'KEY_CHANGED', key: k }), { type: 'PACK_READY', key: k, data: makePack({ tokens: 5000 }) });
    expect(s.focusRequest?.target).toBe('dropzone');
  });

  it('Dropzone em dois gestos: salvar → (foco no prompt) → copiar; falha de cópia não regrava', () => {
    const result = { project: 'demo', task: 'T-001', path: '/x/demo.md', name: 'demo.md', bytes: 1, prompt: 'P', tokens: { full: 9, prompt: 1 }, stage: 'uiux' };
    let s = reducer(ready(), { type: 'DZ_SAVING', key: K });
    expect(s.dropzone.status).toBe('saving');
    s = reducer(s, { type: 'DZ_SAVED', key: K, result });
    expect(s.dropzone.status).toBe('saved');
    expect(s.focusRequest?.target).toBe('copyPrompt');
    expect(s.copied).toBe('none'); // gravar não é copiar
    s = reducer(s, { type: 'DZ_COPY_RESULT', key: K, ok: false });
    expect(s.dropzone.status).toBe('copy_error');
    s = reducer(s, { type: 'DZ_COPY_RESULT', key: K, ok: true });
    expect(s.dropzone.status).toBe('copied');
    expect(s.copied).toBe('prompt');
    expect(reducer(ready(), { type: 'DZ_SAVE_FAILED', key: K, message: 'x' }).dropzone.status).toBe('save_error');
  });

  it('modos fixos pelo servidor: sem tarefa, concluída, Claude Code', () => {
    expect(cardMode(makeWs({ task: null, stage: null }), initialState)).toBe('no_task');
    expect(cardMode(makeWs({ stageId: 'fim' }), initialState)).toBe('completed');
    expect(cardMode(makeWs({ stageId: 'implementacao' }), initialState)).toBe('claude_code');
  });

  it('chave inclui projeto, tarefa, etapa e perfil', () => {
    expect(workspaceKey(makeWs(), 'frontend')).toBe('demo|T-001|uiux|frontend');
    expect(workspaceKey(null, null)).toBeNull();
  });
});

describe('faixas de tokens (D-030)', () => {
  const band = (n: number, l: number | null) => tokenView(n, l).band;
  it('79% verde, 80% e 100% amarelo, >100% vermelho, indisponível', () => {
    expect(band(79, 100)).toBe('ok');
    expect(band(80, 100)).toBe('warn');
    expect(band(100, 100)).toBe('warn');
    expect(band(101, 100)).toBe('over');
    expect(band(5, 0)).toBe('unavailable');
    expect(band(NaN, 100)).toBe('unavailable');
    expect(band(5, null)).toBe('unlimited');
  });
  it('barra limitada a 100% e percentual real preservado', () => {
    const v = tokenView(250, 100);
    expect(v.barPercent).toBe(100);
    expect(v.percent).toBe(250);
    expect(tokenView(0, 100).percent).toBe(0); // zero real, não "indisponível"
    expect(tokenView(null, 100).percent).toBeNull();
  });
});
