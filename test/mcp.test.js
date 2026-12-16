import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { makeProject, tmpDir, rm, handoff } from './helpers.js';
import { main } from '../src/cli/index.js';
import { TOOL_ROOT } from '../src/core/paths.js';
import { taskDir, listHandoffs } from '../src/core/task.js';
import { readRun } from '../src/core/run.js';
import { readDecisions } from '../src/core/state-writer.js';
import { pipelinePath } from '../src/core/paths.js';

const BIN = path.join(TOOL_ROOT, 'bin', 'aihub.js');
const PLAN = '## Objetivo\nx\n\n## Plano de Execução\n\n### Parte: mcp\n- a\n\n### Parte: web\n- b\n';
const FINAL = () => handoff({ stage: 'implementacao', from: 'claude-code', sections: { 'Arquivos Alvo': 'a', Instruções: 'i', 'Critérios de Validação': 'v' }, decisions: ['D-NEW: decisão de teste mcp'] });

/** Cliente stdio sobre um processo real `aihub mcp`. */
function client(cwd, env = {}) {
  const p = spawn(process.execPath, [BIN, 'mcp'], { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = ''; let err = '';
  p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  let id = 0;
  const waiters = new Map();
  const lines = [];
  let pending = '';
  p.stdout.on('data', (d) => {
    pending += d;
    let i;
    while ((i = pending.indexOf('\n')) >= 0) {
      const l = pending.slice(0, i); pending = pending.slice(i + 1);
      lines.push(l);
      const m = JSON.parse(l); // qualquer linha que não seja JSON quebra o teste (stdout limpo)
      waiters.get(m.id)?.(m);
    }
  });
  const send = (obj) => p.stdin.write(JSON.stringify(obj) + '\n');
  const call = (method, params) => new Promise((resolve) => { const i = ++id; waiters.set(i, resolve); send({ jsonrpc: '2.0', id: i, method, params }); });
  const tool = (name, args) => call('tools/call', { name, arguments: args });
  const close = () => new Promise((r) => { p.on('close', () => r({ out, err, lines })); p.stdin.end(); });
  return { p, send, call, tool, close };
}

function implProject() {
  const root = makeProject({ startStage: 'implementacao' });
  const dir = path.join(taskDir(root, 'T-001'), 'handoffs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '001-uiux-chatgpt.md'), `<!-- HANDOFF:START -->\n---\nproject: demo\ntask: T-001\nstage: uiux\nfrom: chatgpt\nnext: implementacao\npipeline_version: 1\n---\n# H\n\n${PLAN}\n<!-- HANDOFF:END -->\n`);
  return root;
}

test('mcp: initialize, ping, tools/list (4 ferramentas), notificação sem resposta, stdout limpo', async () => {
  const root = implProject();
  const c = client(root);
  const init = await c.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.serverInfo.name, 'aihub');
  assert.ok(init.result.capabilities.tools);
  c.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepEqual((await c.call('ping')).result, {});
  const list = await c.call('tools/list');
  assert.deepEqual(list.result.tools.map((t) => t.name).sort(), ['aihub_brief', 'aihub_checkpoint', 'aihub_ingest', 'aihub_stage_start']);
  const unk = await c.call('foo/bar');
  assert.equal(unk.error.code, -32601);
  const { lines } = await c.close();
  assert.equal(lines.length, 4, 'a notificação não gera resposta');
  rm(root);
});

test('mcp: sem projeto no cwd → no_project (isError); argumentos malformados → -32602', async () => {
  const empty = tmpDir();
  const c = client(empty);
  const r = await c.tool('aihub_brief', {});
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /no_project/);
  assert.equal((await c.tool('aihub_nope', {})).error.code, -32602);
  assert.equal((await c.tool('aihub_checkpoint', { part: 'x' })).error.code, -32602);
  assert.equal((await c.tool('aihub_ingest', { content: 5 })).error.code, -32602);
  assert.equal((await c.tool('aihub_brief', { extra: 1 })).error.code, -32602);
  assert.equal((await c.call('tools/call', {})).error.code, -32602);
  await c.close();
  rm(empty);
});

test('mcp: erro de JSON e requisição inválida não derrubam a sessão', async () => {
  const root = implProject();
  const c = client(root);
  c.p.stdin.write('{nao json\n');
  c.send([{ jsonrpc: '2.0', id: 9, method: 'ping' }]);
  assert.deepEqual((await c.call('ping')).result, {});
  const { lines } = await c.close();
  assert.equal(JSON.parse(lines[0]).error.code, -32700);
  assert.equal(JSON.parse(lines[1]).error.code, -32600);
  rm(root);
});

test('mcp: brief, stage_start, checkpoint, dry-run e ingestão real sem duplicação', async () => {
  const root = implProject();
  const c = client(root);
  const brief = await c.tool('aihub_brief', { part: 'mcp' });
  assert.equal(brief.result.isError, undefined);
  assert.match(brief.result.content[0].text, /Briefing/);

  const bad = await c.tool('aihub_stage_start', { part: 'inexistente' });
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /unknown_part/);

  const st = await c.tool('aihub_stage_start', { part: 'mcp' });
  assert.match(st.result.content[0].text, /parte mcp/);
  assert.equal(readRun(root).part, 'mcp');

  const ck = await c.tool('aihub_checkpoint', { part: 'mcp', content: 'feito' });
  assert.match(ck.result.content[0].text, /gravado/);
  const big = await c.tool('aihub_checkpoint', { part: 'mcp', content: 'x'.repeat(5000) });
  assert.equal(big.result.isError, true);
  assert.match(big.result.content[0].text, /checkpoint_too_large/);

  const before = listHandoffs(root, 'T-001').length;
  const dry = await c.tool('aihub_ingest', { content: FINAL(), dry_run: true });
  assert.equal(dry.result.isError, undefined);
  assert.equal(JSON.parse(dry.result.content[0].text).dryRun, true);
  assert.equal(listHandoffs(root, 'T-001').length, before, 'dry-run não grava');

  const real = await c.tool('aihub_ingest', { content: FINAL() });
  assert.equal(real.result.isError, undefined);
  assert.equal(listHandoffs(root, 'T-001').length, before + 1);
  const nDec = readDecisions(root).length;

  const again = await c.tool('aihub_ingest', { content: FINAL() });
  assert.equal(again.result.isError, true);
  assert.equal(listHandoffs(root, 'T-001').length, before + 1, 'sem duplicação');
  assert.equal(readDecisions(root).length, nDec);
  const { err } = await c.close();
  assert.equal(err, '');
  rm(root);
});

test('mcp: ingestão recusada em etapa que não é do Claude Code; mutações também', async () => {
  const root = makeProject({ startStage: 'previa' });
  const c = client(root);
  const r = await c.tool('aihub_ingest', { content: handoff({ stage: 'previa' }) });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /bad_stage/);
  const d = await c.tool('aihub_ingest', { content: handoff({ stage: 'previa' }), dry_run: true });
  assert.equal(d.result.isError, true);
  assert.equal((await c.tool('aihub_stage_start', {})).result.isError, true);
  assert.equal((await c.tool('aihub_checkpoint', { part: 'a', content: 'b' })).result.isError, true);
  assert.equal(readRun(root), null);
  await c.close();
  rm(root);
});

test('mcp: mutações respeitam o lock (.lock retido → locked, sem gravar)', async () => {
  const root = implProject();
  fs.writeFileSync(pipelinePath(root, '.lock'), '');
  const c = client(root, { AIHUB_LOCK_TIMEOUT_MS: '300' });
  for (const [n, a] of [['aihub_stage_start', {}], ['aihub_checkpoint', { part: 'mcp', content: 'x' }], ['aihub_ingest', { content: FINAL() }]]) {
    const r = await c.tool(n, a);
    assert.equal(r.result.isError, true, n);
    assert.match(r.result.content[0].text, /locked/, n);
  }
  assert.equal(readRun(root), null);
  await c.close();
  rm(root);
});

test('install-mcp: imprime o comando claude mcp add e não grava configuração', async () => {
  const home = tmpDir();
  const root = tmpDir();
  const out = []; const err = [];
  const clip = path.join(home, 'clip.txt');
  const env = { ...process.env, HOME: home, USERPROFILE: home, AIHUB_CLIPBOARD_FILE: clip };
  const code = await main(['install-mcp'], { cwd: root, env, out: (s) => out.push(s), err: (s) => err.push(s) });
  assert.equal(code, 0);
  assert.match(out[0], /^claude mcp add --scope user aihub -- node .*aihub\.js"? mcp$/);
  assert.equal(fs.existsSync(clip), false);
  assert.equal(fs.existsSync(path.join(root, '.mcp.json')), false);
  assert.equal(fs.existsSync(path.join(home, '.claude.json')), false);
  await main(['install-mcp', '--copy'], { cwd: root, env, out: () => {}, err: () => {} });
  assert.equal(fs.readFileSync(clip, 'utf8'), out[0]);
  assert.equal(fs.existsSync(path.join(home, '.claude.json')), false);
  rm(home); rm(root);
});
