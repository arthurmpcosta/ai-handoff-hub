import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseHandoff, findSection } from '../src/core/handoff-parser.js';
import { validateHandoff } from '../src/core/validator.js';
import { loadPreset } from '../src/core/pipeline.js';
import { handoff } from './helpers.js';

const HANDOFFS = path.resolve('.ai-pipeline/tasks/T-001-mvp/handoffs');

test('extrai envelope de bloco de 4 crases, cabeçalho e seções', () => {
  const p = parseHandoff(handoff({ decisions: ['D-NEW: usar SSE'] }));
  assert.equal(p.envelope, true);
  assert.equal(p.meta.project, 'demo');
  assert.equal(p.meta.pipeline_version, 1);
  assert.deepEqual(p.sections.map((s) => s.name), ['Objetivo', 'Proposta', 'Dúvidas', 'Decisões Travadas']);
  assert.equal(p.title, 'Teste');
});

test('texto sem marcadores: envelope false, sem lançar', () => {
  const p = parseHandoff('só uma conversa qualquer');
  assert.equal(p.envelope, false);
  assert.deepEqual(p.sections, []);
});

test('## dentro de bloco de código não vira seção', () => {
  const text = handoff({ sections: { Objetivo: 'a\n```md\n## Falso\n```\nb', Proposta: 'p', Dúvidas: 'd' } });
  const p = parseHandoff(text);
  assert.ok(!p.sections.some((s) => s.name === 'Falso'));
  assert.match(findSection(p, 'Objetivo').content, /## Falso/);
});

test('decisões: D-NEW, negrito e continuação de linha; intervalos ignorados', () => {
  const p = parseHandoff(handoff({
    decisions: ['D-NEW: primeira', '**D-021:** segunda\n  continua aqui', '**D-001 a D-020:** consolidadas', '**D-NEW:** terceira'],
  }));
  assert.deepEqual(p.decisions.map((d) => [d.id, d.text]), [
    ['D-NEW', 'primeira'], ['D-021', 'segunda continua aqui'], ['D-NEW', 'terceira'],
  ]);
});

test('seção com complemento no título satisfaz a obrigatória', () => {
  const p = parseHandoff(handoff({ sections: { 'Fluxograma e Mecânica de Sincronização': 'x' } }));
  assert.ok(findSection(p, 'Fluxograma'));
  assert.equal(findSection(p, 'Flux'), null);
});

test('cabeçalho YAML inválido é reportado, não lançado', () => {
  const p = parseHandoff('<!-- HANDOFF:START -->\n---\nfoo: [\n---\n## A\nx\n<!-- HANDOFF:END -->');
  assert.ok(p.metaError);
});

// Dados reais do projeto: os handoffs 003 e 004 devem validar contra a pipeline padrão.
for (const [file, stage, extra] of [['003-revisao-gemini.md', 'revisao', 'gemini'], ['004-uiux-chatgpt.md', 'uiux', 'chatgpt']]) {
  test(`handoff real ${file} é válido na etapa ${stage}`, () => {
    const p = parseHandoff(fs.readFileSync(path.join(HANDOFFS, file), 'utf8'));
    const r = validateHandoff(p, { project: 'ai-handoff-hub', taskId: 'T-001', expectedStage: stage, pipeline: loadPreset('padrao-5-etapas') });
    assert.deepEqual(r.errors, []);
    assert.equal(p.meta.from, extra);
  });
}

test('handoff real 004 expõe 7 decisões D-NEW', () => {
  const p = parseHandoff(fs.readFileSync(path.join(HANDOFFS, '004-uiux-chatgpt.md'), 'utf8'));
  assert.equal(p.decisions.length, 7);
  assert.ok(p.decisions.every((d) => d.id === 'D-NEW'));
});

test('003 real: D-021 a D-025 extraídas; intervalo D-001 a D-020 ignorado', () => {
  const p = parseHandoff(fs.readFileSync(path.join(HANDOFFS, '003-revisao-gemini.md'), 'utf8'));
  assert.deepEqual(p.decisions.map((d) => d.id), ['D-021', 'D-022', 'D-023', 'D-024', 'D-025']);
});
