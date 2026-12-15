import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpDir, rm, handoff } from './helpers.js';

const BIN = path.resolve('bin/aihub.js');

/** Ponta a ponta: processo real da CLI em diretório temporário, home e clipboard isolados. */
test('CLI ponta a ponta: init → task → pack → ingest → ... → concluída', () => {
  const proj = tmpDir('aihub-e2e-');
  const home = tmpDir('aihub-home-');
  const clip = path.join(home, 'clip.txt');
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_CLIPBOARD_FILE: clip };
  const aihub = (args, input) => spawnSync(process.execPath, [BIN, ...args], { cwd: proj, env, input, encoding: 'utf8' });
  const ok = (r, msg) => assert.equal(r.status, 0, `${msg}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`);

  fs.mkdirSync(path.join(proj, 'src'));
  fs.writeFileSync(path.join(proj, 'src/app.js'), 'export default 42;');
  fs.writeFileSync(path.join(proj, '.env'), 'TOKEN=nao-vaze');

  let r = aihub(['init', '--name', 'Demo E2E', '--slug', 'demo', '--claude-md']);
  ok(r, 'init');
  assert.ok(fs.existsSync(path.join(proj, '.ai-pipeline/pipeline.json')));
  assert.match(fs.readFileSync(path.join(proj, 'CLAUDE.md'), 'utf8'), /aihub:begin/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'projects.json'), 'utf8')).projects[0].slug, 'demo');

  ok(aihub(['task', 'new', 'Primeira tarefa']), 'task new');

  r = aihub(['pack']);
  ok(r, 'pack');
  const clipText = fs.readFileSync(clip, 'utf8');
  assert.match(clipText, /export default 42/);
  assert.doesNotMatch(clipText, /nao-vaze/);
  assert.match(r.stdout, /copiado para o clipboard/);

  // rejeição: etapa errada → código 2 e pedido de reformatação
  r = aihub(['ingest', '-'], handoff({ stage: 'uiux', from: 'chatgpt' }));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Etapa esperada "previa"/);
  assert.match(r.stderr, /Pedido de reformatação/);
  assert.match(aihub(['stage', 'status']).stdout, /Prévia \(previa\)/);

  // dry-run não grava
  ok(aihub(['ingest', '-', '--dry-run'], handoff()), 'dry-run');
  assert.match(aihub(['stage', 'status']).stdout, /Prévia \(previa\)/);

  // aceito: avança e numera D-NEW
  r = aihub(['ingest', '-'], handoff({ decisions: ['D-NEW: decisão um', 'D-NEW: decisão dois'] }));
  ok(r, 'ingest');
  assert.match(r.stdout, /001-previa-gemini\.md/);
  assert.match(r.stdout, /D-001/);
  assert.match(r.stdout, /D-002/);
  assert.match(aihub(['stage', 'status']).stdout, /Análise & Fluxograma/);
  assert.match(fs.readFileSync(path.join(proj, '.ai-pipeline/DECISIONS.md'), 'utf8'), /- D-002 — .* — Prévia \(gemini\) — decisão dois/);
  assert.match(aihub(['state', 'show']).stdout, /Atual: Análise & Fluxograma/);

  // reenvio do mesmo texto: rejeitado, sem escrita duplicada
  r = aihub(['ingest', '-'], handoff({ decisions: ['D-NEW: decisão um'] }));
  assert.equal(r.status, 2);
  assert.equal((fs.readFileSync(path.join(proj, '.ai-pipeline/DECISIONS.md'), 'utf8').match(/^- D-/gm) ?? []).length, 2);

  // inbox/ (handoff vindo do terminal) + etapa do Claude Code não vai para o clipboard
  const stages = [
    ['analise', 'claude-web', { 'Decisões Travadas': '- D-NEW: x', Fluxograma: 'f', 'Pontos de Atenção': 'p' }],
    ['revisao', 'gemini', { Aprovado: 'a', Ajustes: 'b', 'Decisões Travadas': 'c' }],
    ['uiux', 'chatgpt', { Telas: 't', Fluxos: 'f', Componentes: 'c', 'Critérios de Validação': 'v' }],
  ];
  for (const [stage, from, sections] of stages) {
    ok(aihub(['ingest', '-'], handoff({ stage, from, sections })), `ingest ${stage}`);
  }
  fs.writeFileSync(clip, 'intacto');
  r = aihub(['pack']);
  ok(r, 'pack claude-code');
  assert.equal(fs.readFileSync(clip, 'utf8'), 'intacto');
  assert.match(r.stdout, /rode \/run/);

  fs.mkdirSync(path.join(proj, '.ai-pipeline/inbox'), { recursive: true });
  fs.writeFileSync(path.join(proj, '.ai-pipeline/inbox/final.md'), handoff({ stage: 'implementacao', from: 'claude-code', sections: { 'Arquivos Alvo': 'a', Instruções: 'i', 'Critérios de Validação': 'v' } }));
  r = aihub(['ingest']);
  ok(r, 'ingest inbox');
  assert.ok(fs.existsSync(path.join(proj, '.ai-pipeline/inbox/processed/final.md')));
  assert.match(aihub(['task', 'list']).stdout, /\[done\]/);
  assert.equal(aihub(['pack']).status, 1);

  // arquivos criados
  const files = fs.readdirSync(path.join(proj, '.ai-pipeline/tasks/T-001-primeira-tarefa/handoffs'));
  assert.equal(files.length, 5);
  assert.ok(!fs.existsSync(path.join(proj, '.ai-pipeline/.lock')));

  rm(proj);
  rm(home);
});

test('CLI: comandos desconhecidos e `open` (Fase 2) retornam erro', () => {
  const run = (a) => spawnSync(process.execPath, [BIN, ...a], { encoding: 'utf8' });
  assert.equal(run(['xyz']).status, 1);
  assert.equal(run(['open']).status, 2);
  assert.equal(run(['--help']).status, 0);
});

test('CLI: fora de um projeto, pede `aihub init`', () => {
  const dir = tmpDir();
  const r = spawnSync(process.execPath, [BIN, 'pack'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /aihub init/);
  rm(dir);
});
