import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHandoff } from '../src/core/handoff-parser.js';
import { validateHandoff, buildReformatRequest } from '../src/core/validator.js';
import { loadPreset } from '../src/core/pipeline.js';
import { handoff } from './helpers.js';

const pipeline = loadPreset('padrao-5-etapas');
const ctx = { project: 'demo', taskId: 'T-001', expectedStage: 'previa', pipeline };
const check = (text, c = ctx) => validateHandoff(parseHandoff(text), c);
const codes = (r) => r.errors.map((e) => e.code);

test('handoff correto passa', () => assert.equal(check(handoff()).ok, true));
test('sem envelope', () => assert.deepEqual(codes(check('oi')), ['no_envelope']));
test('projeto errado traz esperado/recebido', () => {
  const r = check(handoff({ project: 'outro' }));
  assert.deepEqual(codes(r), ['wrong_project']);
  assert.equal(r.errors[0].expected, 'demo');
  assert.equal(r.errors[0].received, 'outro');
});
test('tarefa e etapa erradas', () => {
  assert.deepEqual(codes(check(handoff({ task: 'T-009', stage: 'uiux' }))), ['wrong_task', 'wrong_stage']);
});
test('seção obrigatória ausente ou vazia', () => {
  const r = check(handoff({ sections: { Objetivo: 'x', Proposta: '   ' } }));
  assert.deepEqual(r.errors[0].sections, ['Proposta', 'Dúvidas']);
});
test('next inexistente', () => assert.deepEqual(codes(check(handoff({ next: 'nao-existe' }))), ['bad_next']));
test('from divergente é só aviso', () => {
  const r = check(handoff({ from: 'chatgpt' }));
  assert.equal(r.ok, true);
  assert.equal(r.warnings[0].code, 'tool_mismatch');
});
test('cabeçalho sem campos obrigatórios', () => {
  const r = check('<!-- HANDOFF:START -->\n---\nproject: demo\n---\n## A\nx\n<!-- HANDOFF:END -->');
  assert.deepEqual(codes(r), ['bad_header']);
});
test('pedido de reformatação cita projeto, tarefa, etapa e seções', () => {
  const r = check(handoff({ sections: { Objetivo: 'x' } }));
  const req = buildReformatRequest({ project: 'demo', taskId: 'T-001', stage: 'previa', errors: r.errors });
  for (const s of ['demo', 'T-001', 'previa', 'Proposta', 'Dúvidas', 'HANDOFF:START']) assert.ok(req.includes(s), s);
});
