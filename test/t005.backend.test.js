import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeProject, tmpDir, rm, handoff } from './helpers.js';
import { main } from '../src/cli/index.js';
import { openIn } from '../src/core/open-in.js';
import { ingestCore } from '../src/core/ingest.js';
import { readDecisions, appendDecisions, setTaskStage } from '../src/core/state-writer.js';
import { parsePlan, resolvePart, citedDecisionIds, buildBrief, executionPlan } from '../src/core/brief.js';
import { normalizePartName, saveCheckpoint, listCheckpoints, clearTaskRun, markRunning, readRun, CHECKPOINT_MAX_BYTES } from '../src/core/run.js';
import { createTask, taskDir } from '../src/core/task.js';
import { commandsStatus } from '../src/core/commands-status.js';
import { classify } from '../src/server/watcher.js';
import { buildWorkspace } from '../src/server/workspace.js';
import { TOOL_ROOT } from '../src/core/paths.js';

const PLAN = `## Objetivo
Algo.

## Plano de Execução

### Parte: backend
- Arquivos Alvo: src/a.js
- Casos de Teste: x

### Parte: web
- Arquivos Alvo: web/b.tsx

## Observações finais
Texto fora do plano.
`;

function implProject({ handoffs = {} } = {}) {
  const root = makeProject({ startStage: 'implementacao' });
  const dir = path.join(taskDir(root, 'T-001'), 'handoffs');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(handoffs)) fs.writeFileSync(path.join(dir, name), text);
  return root;
}
const cli = async (root, args, extra = {}) => {
  const out = []; const err = [];
  const code = await main([...args, '--cwd', root], { cwd: root, env: { ...process.env, AIHUB_HOME: tmpDir('aihub-home-') }, out: (s) => { out.push(s); }, err: (s) => { err.push(s); }, stdin: async () => extra.stdin ?? '' });
  return { code, out: out.join('\n'), err: err.join('\n') };
};

/* ------------------------------ D-120: open-in ------------------------------ */

test('D-120: processos com janela (explorer, /select, Code.exe) saem com windowsHide:false', async () => {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home };
  fs.mkdirSync(path.join(home, 'dropzone'));
  fs.writeFileSync(path.join(home, 'dropzone', 'demo.md'), 'x');
  fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ editor: ['C:\\x\\Code.exe'] }));
  try {
    const calls = [];
    const launch = async (cmd, args, opts) => { calls.push({ cmd, opts }); return { pid: 1 }; };
    await openIn({ target: 'folder', projectDir: 'C:\\p', slug: 'demo', env, platform: 'win32', launch });
    await openIn({ target: 'dropzone', projectDir: 'C:\\p', slug: 'demo', env, platform: 'win32', launch });
    await openIn({ target: 'vscode', projectDir: 'C:\\p', slug: 'demo', env, platform: 'win32', launch });
    assert.equal(calls.length, 3);
    for (const c of calls) assert.equal(c.opts.windowsHide, false, c.cmd);
    assert.equal(calls[1].opts.windowsVerbatimArguments, true);
  } finally { rm(home); }
});

/* --------------------------- D-122: origem com a tarefa --------------------------- */

test('D-122: decisões novas gravam "T-NNN · Etapa (ferramenta)" e continuam legíveis; entradas antigas intactas', () => {
  const root = makeProject({ startStage: 'previa' });
  try {
    appendDecisions(root, [{ id: 'D-NEW', text: 'antiga' }], { origin: 'Prévia (gemini)', date: '2026-01-01' });
    const r = ingestCore(root, handoff({ stage: 'previa', decisions: ['D-NEW: nova decisão'] }), { date: '2026-02-02' });
    assert.equal(r.ok, true);
    const ds = readDecisions(root);
    assert.equal(ds[0].origin, 'Prévia (gemini)');
    assert.equal(ds[1].origin, 'T-001 · Prévia (gemini)');
    assert.equal(ds[1].text, 'nova decisão');
  } finally { rm(root); }
});

/* ----------------------- parser do plano / normalização ----------------------- */

test('plano: parser único tolera acento, caixa, numeração e ignora títulos em bloco de código', () => {
  const md = `## plano de execucao\n\n### Parte 1: Backend\n\n### Parte: 2 — Interface Web\n\n\`\`\`\n### Parte: fantasma\n\`\`\`\n\n### parte: Ação\n`;
  const plan = parsePlan(md);
  assert.deepEqual(plan.parts.map((p) => p.id), ['backend', 'interface-web', 'acao']);
  assert.equal(parsePlan('## Outra coisa\n### Parte: x'), null);
  for (const raw of ['Backend', 'Parte: backend', 'Parte 1: Backend', '1 - backend', 'BACKEND']) assert.equal(normalizePartName(raw), 'backend', raw);
  assert.equal(normalizePartName('parte-b'), 'parte-b');
  assert.equal(normalizePartName('   '), '');
});

test('plano: ids repetidos após normalização são ambíguos e erro explícito', () => {
  const plan = parsePlan('## Plano de Execução\n### Parte: Web\n### Parte 2: web\n### Parte: api\n');
  assert.deepEqual(plan.ambiguous, ['web']);
  assert.throws(() => resolvePart(plan, 'web'), { code: 'ambiguous_part' });
  assert.throws(() => resolvePart(plan, 'zzz'), { code: 'unknown_part' });
  assert.equal(resolvePart(plan, 'API').id, 'api');
  assert.deepEqual(resolvePart(null, 'Qualquer Nome'), { id: 'qualquer-nome', known: false });
});

/* ----------------------------------- brief ----------------------------------- */

test('D-123/D-133: intervalos não puxam as pontas; D-NEW não gera referência', () => {
  assert.deepEqual(citedDecisionIds('Veja D-001 a D-054 e D-120, também D-003–D-009, D-NEW e D-007 — D-008.'), ['D-120']);
});

test('brief: filtra por origem da tarefa + citações; sem fallback de últimas N; legado sem prefixo', () => {
  const root = implProject({ handoffs: { '001-previa-gemini.md': 'Cita D-002 e o intervalo D-001 a D-004.\n\n## Decisões Travadas\n- D-005: x\n' } });
  try {
    appendDecisions(root, ['a', 'b', 'c', 'd', 'e', 'f'].map((t) => ({ id: 'D-NEW', text: t })), { origin: 'Legado (x)', date: '2026-01-01' });
    appendDecisions(root, [{ id: 'D-NEW', text: 'g' }], { origin: 'T-001 · Prévia (gemini)', date: '2026-01-01' });
    appendDecisions(root, [{ id: 'D-NEW', text: 'h' }], { origin: 'T-010 · Prévia (gemini)', date: '2026-01-01' });
    const b = buildBrief(root);
    assert.deepEqual(b.decisions.map((d) => d.id), ['D-002', 'D-005', 'D-007']);
    assert.equal(b.decisions_total, 8);
    assert.match(b.text, /8 decisões no total em \.ai-pipeline\/DECISIONS\.md — procure com grep pelo módulo\./);
    assert.equal(buildBrief(root, { fullDecisions: true }).decisions.length, 8);
    assert.ok(b.tokens > 0 && b.legacy_tokens > 0);
  } finally { rm(root); }
});

test('brief: parte posicional ≡ --part; recorte preserva seções fora do plano; fallback com aviso', async () => {
  const root = implProject({ handoffs: { '001-previa-gemini.md': PLAN } });
  try {
    const b = buildBrief(root, { part: 'Backend' });
    assert.equal(b.part, 'backend');
    assert.match(b.handoff.text, /src\/a\.js/);
    assert.doesNotMatch(b.handoff.text, /web\/b\.tsx/);
    assert.match(b.handoff.text, /## Objetivo/);
    assert.match(b.handoff.text, /Texto fora do plano/);
    assert.match(b.handoff.text, /## Plano de Execução/);

    const pos = await cli(root, ['brief', 'backend']);
    const flag = await cli(root, ['brief', '--part', 'backend']);
    assert.equal(pos.code, 0);
    assert.equal(pos.out, flag.out);

    const miss = buildBrief(root, { part: 'inexistente' });
    assert.equal(miss.part, null);
    assert.equal(miss.warnings.length, 1);
    assert.match(miss.handoff.text, /web\/b\.tsx/);
    assert.match(miss.text, /AVISO: Parte "inexistente" não existe/);

    const free = await cli(root, ['brief', 'Implemente', 'primeiro']);
    assert.equal(free.code, 0);
    assert.match(free.out, /AVISO/);

    const json = await cli(root, ['brief', '--json']);
    assert.equal(JSON.parse(json.out).task.id, 'T-001');
    assert.ok(!fs.readdirSync(path.join(root, '.ai-pipeline')).some((f) => /brief/i.test(f)), 'brief não grava arquivo');
  } finally { rm(root); }
});

test('brief: inclui checkpoints da etapa em ordem', () => {
  const root = implProject({ handoffs: { '001-previa-gemini.md': PLAN } });
  try {
    saveCheckpoint(root, 'T-001', 'web', 'cp web');
    saveCheckpoint(root, 'T-001', 'backend', 'cp backend');
    const b = buildBrief(root);
    assert.deepEqual(b.checkpoints.map((c) => c.part), ['web', 'backend']);
    assert.ok(b.text.indexOf('cp web') < b.text.indexOf('cp backend'));
  } finally { rm(root); }
});

/* --------------------------------- checkpoints --------------------------------- */

test('checkpoint: grava checkpoint-NN-<slug>.md, regrava a mesma parte, rejeita >4 KB / vazio / nome inseguro', () => {
  const root = implProject();
  try {
    const a = saveCheckpoint(root, 'T-001', 'Parte 1: Backend', 'ok');
    assert.equal(a.file, 'checkpoint-01-backend.md');
    assert.ok(fs.existsSync(path.join(taskDir(root, 'T-001'), 'run', a.file)));
    assert.equal(saveCheckpoint(root, 'T-001', 'web', 'w').file, 'checkpoint-02-web.md');
    const again = saveCheckpoint(root, 'T-001', 'backend', 'novo');
    assert.equal(again.file, 'checkpoint-01-backend.md');
    assert.equal(again.replaced, true);
    assert.equal(listCheckpoints(root, 'T-001').length, 2);

    saveCheckpoint(root, 'T-001', 'cheio', 'a'.repeat(CHECKPOINT_MAX_BYTES));
    assert.throws(() => saveCheckpoint(root, 'T-001', 'grande', 'a'.repeat(CHECKPOINT_MAX_BYTES + 1)), { code: 'checkpoint_too_large' });
    assert.throws(() => saveCheckpoint(root, 'T-001', '', 'x'), { code: 'bad_args' });
    assert.throws(() => saveCheckpoint(root, 'T-001', '../..', 'x'), { code: 'bad_args' });
    assert.throws(() => saveCheckpoint(root, 'T-001', 'x', '   '), { code: 'bad_args' });
    const evil = saveCheckpoint(root, 'T-001', '..\\..\\segredo/x', 'x');
    assert.match(evil.file, /^checkpoint-\d\d-[a-z0-9-]+\.md$/);
  } finally { rm(root); }
});

test('CLI: stage start --part e stage checkpoint (stdin e --file) com plano; parte desconhecida é rejeitada', async () => {
  const root = implProject({ handoffs: { '001-previa-gemini.md': PLAN } });
  try {
    const bad = await cli(root, ['stage', 'start', '--part', 'nada']);
    assert.equal(bad.code, 1);
    assert.match(bad.err, /não existe no Plano de Execução/);
    assert.equal(readRun(root), null);

    const ok = await cli(root, ['stage', 'start', '--part', 'Parte: Backend']);
    assert.equal(ok.code, 0);
    assert.equal(readRun(root).part, 'backend');
    assert.equal((await cli(root, ['stage', 'start'])).code, 0);
    assert.equal(readRun(root).part, undefined);

    const cp = await cli(root, ['stage', 'checkpoint', '--part', 'backend', '-'], { stdin: 'feito: backend' });
    assert.equal(cp.code, 0);
    assert.match(cp.out, /checkpoint-01-backend\.md/);
    const f = path.join(root, 'cp.md'); fs.writeFileSync(f, 'via arquivo');
    assert.equal((await cli(root, ['stage', 'checkpoint', '--part', 'web', '--file', f])).code, 0);
    assert.equal((await cli(root, ['stage', 'checkpoint', '--part', 'zzz', '-'], { stdin: 'x' })).code, 1);
    assert.equal((await cli(root, ['stage', 'checkpoint', '--part', 'web'])).code, 1, 'sem conteúdo');
    assert.equal((await cli(root, ['stage', 'checkpoint', '-'], { stdin: 'x' })).code, 1, 'sem --part');

    const big = await cli(root, ['stage', 'checkpoint', '--part', 'web', '-'], { stdin: 'x'.repeat(5000) });
    assert.equal(big.code, 1);
    assert.match(big.err, /4096/);
    assert.equal(listCheckpoints(root, 'T-001').length, 2);
  } finally { rm(root); }
});

test('workspace: claude_code expõe part, plan, checkpoints e próxima parte; sem plano nada é inventado', () => {
  const root = implProject({ handoffs: { '001-previa-gemini.md': PLAN } });
  try {
    markRunning(root, { task: 'T-001', stage: 'implementacao', part: 'backend' });
    let cc = buildWorkspace(root).claude_code;
    assert.equal(cc.status, 'running');
    assert.equal(cc.part, 'backend');
    assert.equal(cc.next_part, 'backend');
    assert.deepEqual(cc.plan.parts.map((p) => [p.id, p.checkpoint]), [['backend', false], ['web', false]]);
    saveCheckpoint(root, 'T-001', 'backend', 'x');
    cc = buildWorkspace(root).claude_code;
    assert.equal(cc.next_part, 'web');
    assert.equal(cc.plan.checkpoints_in_plan, 1);
    saveCheckpoint(root, 'T-001', 'web', 'x');
    cc = buildWorkspace(root).claude_code;
    assert.equal(cc.next_part, null);
    assert.equal(cc.plan.all_checkpointed, true);
    assert.equal(executionPlan(root, 'T-001').source, '001-previa-gemini.md');
  } finally { rm(root); }
  const plain = implProject({ handoffs: { '001-previa-gemini.md': 'sem plano' } });
  try {
    const cc = buildWorkspace(plain).claude_code;
    assert.equal(cc.plan, null);
    assert.equal(cc.next_part, null);
  } finally { rm(plain); }
});

test('D-128: limpeza em ingestCore e setTaskStage, isolada por tarefa; dry-run e ingestão rejeitada preservam', () => {
  const root = makeProject({ startStage: 'previa' });
  try {
    createTask(root, { title: 'Outra', startStage: 'implementacao' });
    saveCheckpoint(root, 'T-002', 'p', 'da outra tarefa');
    const pj = path.join(root, '.ai-pipeline', 'project.json');
    fs.writeFileSync(pj, fs.readFileSync(pj, 'utf8').replace('"T-002"', '"T-001"'));
    saveCheckpoint(root, 'T-001', 'p', 'desta');

    assert.equal(ingestCore(root, handoff({ stage: 'uiux', from: 'chatgpt' })).ok, false);
    assert.equal(listCheckpoints(root, 'T-001').length, 1, 'rejeitado não limpa');
    assert.equal(ingestCore(root, handoff({ stage: 'previa' }), { dryRun: true }).ok, true);
    assert.equal(listCheckpoints(root, 'T-001').length, 1, 'dry-run não limpa');

    assert.equal(ingestCore(root, handoff({ stage: 'previa' })).ok, true);
    assert.equal(listCheckpoints(root, 'T-001').length, 0);
    assert.equal(listCheckpoints(root, 'T-002').length, 1, 'outra tarefa intacta');
    clearTaskRun(root, 'T-001');
    saveCheckpoint(root, 'T-001', 'q', 'x');
    setTaskStage(root, 'T-001', 'revisao');
    assert.equal(listCheckpoints(root, 'T-001').length, 0);
    assert.equal(listCheckpoints(root, 'T-002').length, 1);
  } finally { rm(root); }
});

/* ------------------------- watcher, gitignore, slash commands ------------------------- */

test('D-134: watcher classifica checkpoints como run e ignora a pasta; gitignore cobre tasks/*/run/', () => {
  assert.equal(classify('tasks/T-001-x/run/checkpoint-01-backend.md'), 'run');
  assert.equal(classify('tasks\\T-001-x\\run\\checkpoint-01-backend.md'), 'run');
  assert.equal(classify('tasks/T-001-x/run'), null);
  assert.equal(classify('tasks/T-001-x/run/lixo.tmp'), null);
  assert.equal(classify('tasks/T-001-x/handoffs/001-a-b.md'), 'handoffs');
  for (const f of [path.join(TOOL_ROOT, 'templates', 'gitignore.txt'), path.join(TOOL_ROOT, '.ai-pipeline', '.gitignore')]) {
    assert.match(fs.readFileSync(f, 'utf8'), /^tasks\/\*\/run\/\r?$/m, f);
  }
  const root = makeProject({ startStage: 'implementacao' });
  try {
    assert.match(fs.readFileSync(path.join(root, '.ai-pipeline', '.gitignore'), 'utf8'), /^tasks\/\*\/run\/\r?$/m);
  } finally { rm(root); }
});

test('D-132/D-135: commandsStatus — ausente sem falso positivo, parcial, divergente, atual; respeita AIHUB_CLAUDE_COMMANDS_DIR', () => {
  const dir = tmpDir('aihub-cmds-');
  const env = { ...process.env, AIHUB_CLAUDE_COMMANDS_DIR: dir };
  const src = path.join(TOOL_ROOT, 'claude-commands');
  const hub = fs.readdirSync(src).filter((f) => /^hub-.+\.md$/.test(f));
  try {
    let s = commandsStatus(env);
    assert.equal(s.dir, path.resolve(dir));
    assert.deepEqual([s.installed, s.needs_update, s.missing], [false, false, []]);
    for (const f of hub) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    s = commandsStatus(env);
    assert.deepEqual([s.installed, s.needs_update, s.outdated, s.missing], [true, false, [], []]);
    fs.writeFileSync(path.join(dir, hub[0]), 'velho');
    s = commandsStatus(env);
    assert.equal(s.needs_update, true);
    assert.deepEqual(s.outdated, [hub[0]]);
    fs.copyFileSync(path.join(src, hub[0]), path.join(dir, hub[0]));
    fs.rmSync(path.join(dir, hub[1]));
    s = commandsStatus(env);
    assert.deepEqual([s.needs_update, s.missing], [true, [hub[1]]]);
    const root = makeProject({ startStage: 'previa' });
    try { assert.equal(buildWorkspace(root, { env }).commands.needs_update, true); } finally { rm(root); }
  } finally { rm(dir); }
});

test('templates: embutidos e do repositório pedem Restrições aplicáveis; revisão/uiux orientam o Plano de Execução', () => {
  for (const stage of ['analise', 'revisao', 'uiux']) {
    const a = fs.readFileSync(path.join(TOOL_ROOT, 'templates', 'stages', `${stage}.md`), 'utf8');
    const b = fs.readFileSync(path.join(TOOL_ROOT, '.ai-pipeline', 'templates', `${stage}.md`), 'utf8');
    assert.equal(a, b, stage);
    assert.match(a, /Restrições aplicáveis/);
    assert.equal(/### Parte: <nome>/.test(a), stage !== 'analise', stage);
  }
  const run = fs.readFileSync(path.join(TOOL_ROOT, 'claude-commands', 'hub-run.md'), 'utf8');
  assert.match(run, /aihub brief/);
  assert.match(run, /node --test --test-reporter=dot/);
  assert.match(run, /vitest --reporter=dot/);
});
