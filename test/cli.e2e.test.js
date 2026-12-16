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
  assert.match(fs.readFileSync(path.join(proj, '.ai-pipeline/DECISIONS.md'), 'utf8'), /- D-002 — .* — T-001 · Prévia \(gemini\) — decisão dois/);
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
  assert.match(r.stdout, /rode \/hub-run/);

  fs.mkdirSync(path.join(proj, '.ai-pipeline/inbox'), { recursive: true });
  fs.writeFileSync(path.join(proj, '.ai-pipeline/inbox/final.md'), handoff({ stage: 'implementacao', from: 'claude-code', sections: { 'Arquivos Alvo': 'a', Instruções: 'i', 'Critérios de Validação': 'v' } }));
  r = aihub(['ingest']);
  ok(r, 'ingest inbox');
  assert.ok(fs.readdirSync(path.join(proj, '.ai-pipeline/inbox/processed')).some((n) => /^\d{8}-\d{6}-final\.md$/.test(n))); // D-156: prefixo de data e hora
  assert.match(aihub(['task', 'list']).stdout, /\[done\]/);
  assert.equal(aihub(['pack']).status, 1);

  // arquivos criados
  const files = fs.readdirSync(path.join(proj, '.ai-pipeline/tasks/T-001-primeira-tarefa/handoffs'));
  assert.equal(files.length, 5);
  assert.ok(!fs.existsSync(path.join(proj, '.ai-pipeline/.lock')));

  rm(proj);
  rm(home);
});

test('CLI: comando desconhecido falha e --help sai com 0', () => {
  const run = (a) => spawnSync(process.execPath, [BIN, ...a], { encoding: 'utf8' });
  assert.equal(run(['xyz']).status, 1);
  assert.equal(run(['--help']).status, 0);
});

test('CLI: fora de um projeto, pede `aihub init`', () => {
  const dir = tmpDir();
  const r = spawnSync(process.execPath, [BIN, 'pack'], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /aihub init/);
  rm(dir);
});

import { test as t4 } from 'node:test';
import assert4 from 'node:assert/strict';
import fs4 from 'node:fs';
import path4 from 'node:path';
import { main as main4 } from '../src/cli/index.js';
import { tmpDir as tmp4 } from './helpers.js';

async function runCli(argv, env) {
  const out = []; const err = [];
  const code = await main4(argv, { cwd: process.cwd(), env: { ...process.env, ...env }, out: (s) => void out.push(s), err: (s) => void err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

t4('install-commands: instala, não sobrescreve em silêncio e respeita --force', async () => {
  const dir = path4.join(tmp4(), 'commands');
  const env = { AIHUB_CLAUDE_COMMANDS_DIR: dir };
  const first = await runCli(['install-commands'], env);
  assert4.equal(first.code, 0);
  for (const f of ['hub-pack', 'hub-run', 'hub-ingest', 'hub-state', 'hub-task']) assert4.ok(fs4.existsSync(path4.join(dir, `${f}.md`)), f);
  assert4.match(fs4.readFileSync(path4.join(dir, 'hub-run.md'), 'utf8'), /aihub stage start/);

  const again = await runCli(['install-commands'], env);
  assert4.equal(again.code, 0);
  assert4.match(again.out, /já atualizado/);

  fs4.writeFileSync(path4.join(dir, 'hub-pack.md'), 'meu comando customizado');
  const skipped = await runCli(['install-commands'], env);
  assert4.equal(skipped.code, 3);
  assert4.match(skipped.out, /PULADO/);
  assert4.equal(fs4.readFileSync(path4.join(dir, 'hub-pack.md'), 'utf8'), 'meu comando customizado');

  const dry = await runCli(['install-commands', '--force', '--dry-run'], env);
  assert4.equal(fs4.readFileSync(path4.join(dir, 'hub-pack.md'), 'utf8'), 'meu comando customizado');
  assert4.match(dry.out, /sobrescrito/);

  const forced = await runCli(['install-commands', '--force'], env);
  assert4.equal(forced.code, 0);
  assert4.notEqual(fs4.readFileSync(path4.join(dir, 'hub-pack.md'), 'utf8'), 'meu comando customizado');
});
