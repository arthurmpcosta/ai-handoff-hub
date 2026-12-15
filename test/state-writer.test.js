import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { appendDecisions, readDecisions, renderState, validateState, compactState, applyManualState, refreshState, MAX_STATE_LINES } from '../src/core/state-writer.js';
import { ingestHandoff } from '../src/core/ingest.js';
import { readTask } from '../src/core/task.js';
import { makeProject, rm, handoff } from './helpers.js';

const origin = 'Teste (x)';

test('D-NEW recebe números sequenciais; explícito correto é mantido', () => {
  const root = makeProject();
  const a = appendDecisions(root, [{ id: 'D-NEW', text: 'a' }, { id: 'D-002', text: 'b' }, { id: 'D-NEW', text: 'c' }], { origin, date: '2026-01-01' });
  assert.deepEqual(a.map((d) => [d.id, d.renumbered]), [['D-001', false], ['D-002', false], ['D-003', false]]);
  rm(root);
});

test('ID duplicado ou fora de sequência é renumerado, nunca erro', () => {
  const root = makeProject();
  appendDecisions(root, [{ id: 'D-NEW', text: 'a' }], { origin });
  const a = appendDecisions(root, [{ id: 'D-001', text: 'repetida' }, { id: 'D-050', text: 'salto' }], { origin });
  assert.deepEqual(a.map((d) => [d.id, d.renumbered]), [['D-002', true], ['D-003', true]]);
  assert.equal(readDecisions(root).length, 3);
  rm(root);
});

test('texto multilinha vira uma linha; entradas antigas não mudam', () => {
  const root = makeProject();
  appendDecisions(root, [{ id: 'D-NEW', text: 'linha 1\n   linha 2' }], { origin });
  const before = fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8');
  appendDecisions(root, [{ id: 'D-NEW', text: 'outra' }], { origin });
  const after = fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8');
  assert.ok(after.startsWith(before));
  assert.equal(readDecisions(root)[0].text, 'linha 1 linha 2');
  rm(root);
});

test('STATE renderizado é válido e reflete a etapa', () => {
  const root = makeProject();
  const s = renderState(root);
  assert.deepEqual(validateState(s), []);
  assert.match(s, /Atual: Prévia \(`previa`\) → gemini/);
  assert.match(s, /Próxima: Análise & Fluxograma/);
  rm(root);
});

test('validateState acusa seção ausente e excesso de linhas', () => {
  assert.match(validateState('# x\n## Projeto\n')[0], /seção ausente/);
  const big = renderState(makeProject()) + '\n-'.repeat(MAX_STATE_LINES);
  assert.ok(validateState(big).some((e) => /linhas/.test(e)));
});

test('seções manuais sobrevivem ao refresh; resetNext as restaura', () => {
  const root = makeProject();
  const edited = renderState(root).replace('- (nenhum)', '- [ ] aguardar chave de API').replace(/## Próximo passo\n.*/, '## Próximo passo\n- fazer X');
  assert.deepEqual(applyManualState(root, edited), []);
  refreshState(root);
  const s = fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8');
  assert.match(s, /fazer X/);
  assert.match(s, /aguardar chave de API/);
  refreshState(root, { resetNext: true });
  assert.doesNotMatch(fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8'), /fazer X/);
  rm(root);
});

test('state edit ignora alterações em seções geradas', () => {
  const root = makeProject();
  const edited = renderState(root).replace('Pipeline: v1', 'Pipeline: v99');
  applyManualState(root, edited);
  assert.doesNotMatch(fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8'), /v99/);
  rm(root);
});

test('compact remove bloqueios resolvidos', () => {
  const root = makeProject();
  const s = renderState(root).replace('- (nenhum)', '- [x] resolvido\n- [ ] aberto');
  fs.writeFileSync(path.join(root, '.ai-pipeline/STATE.md'), s);
  assert.deepEqual(compactState(root), []);
  const out = fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8');
  assert.doesNotMatch(out, /resolvido/);
  assert.match(out, /aberto/);
  rm(root);
});

test('ingest: grava handoff numerado, renumera D-NEW, avança a etapa e atualiza STATE', () => {
  const root = makeProject();
  const r = ingestHandoff(root, handoff({ decisions: ['D-NEW: usar SSE', 'D-NEW: sem login'] }), { date: '2026-02-02' });
  assert.equal(r.ok, true);
  assert.equal(r.file, '001-previa-gemini.md');
  assert.deepEqual(r.decisions.map((d) => d.id), ['D-001', 'D-002']);
  assert.equal(r.to, 'analise');
  const saved = fs.readFileSync(path.join(root, '.ai-pipeline/tasks/T-001-primeira-tarefa/handoffs/001-previa-gemini.md'), 'utf8');
  assert.match(saved, /- D-001: usar SSE/);
  assert.doesNotMatch(saved, /D-NEW/);
  assert.equal(readTask(root, 'T-001').data.current_stage, 'analise');
  assert.match(fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8'), /Atual: Análise/);
  rm(root);
});

test('ingest duplicado do mesmo texto é rejeitado (etapa já avançou) sem escrita dupla', () => {
  const root = makeProject();
  const text = handoff({ decisions: ['D-NEW: a'] });
  assert.equal(ingestHandoff(root, text).ok, true);
  const again = ingestHandoff(root, text);
  assert.equal(again.ok, false);
  assert.equal(again.errors[0].code, 'wrong_stage');
  assert.equal(readDecisions(root).length, 1);
  rm(root);
});

test('ingest rejeitado não altera nada e devolve pedido de reformatação', () => {
  const root = makeProject();
  const r = ingestHandoff(root, handoff({ sections: { Objetivo: 'x' } }));
  assert.equal(r.ok, false);
  assert.match(r.reformatRequest, /Proposta/);
  assert.equal(readTask(root, 'T-001').data.current_stage, 'previa');
  assert.equal(readDecisions(root).length, 0);
  rm(root);
});

test('dry-run valida sem gravar', () => {
  const root = makeProject();
  const r = ingestHandoff(root, handoff(), { dryRun: true });
  assert.equal(r.ok, true);
  assert.equal(readTask(root, 'T-001').data.current_stage, 'previa');
  rm(root);
});

test('`next` do handoff pula etapas; última etapa conclui a tarefa', () => {
  const root = makeProject();
  assert.equal(ingestHandoff(root, handoff({ next: 'implementacao' })).to, 'implementacao');
  const last = handoff({ stage: 'implementacao', from: 'claude-code', sections: { 'Arquivos Alvo': 'a', Instruções: 'b', 'Critérios de Validação': 'c' } });
  const r = ingestHandoff(root, last);
  assert.equal(r.ok, true);
  assert.equal(r.to, null);
  assert.equal(readTask(root, 'T-001').data.status, 'done');
  assert.throws(() => ingestHandoff(root, last), { code: 'task_closed' });
  rm(root);
});
