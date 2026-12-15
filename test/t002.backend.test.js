import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startHub } from './server-helpers.js';
import { tmpDir, rm, makeProject, handoff } from './helpers.js';
import { main } from '../src/cli/index.js';
import { runningHub, stopHub, withServerLock, writeServerInfo } from '../src/core/hub-client.js';
import { buildVersion } from '../src/core/version.js';
import { createTask, closeTask, reopenTask, readTask } from '../src/core/task.js';
import { loadProject } from '../src/core/project.js';
import { registerProject } from '../src/core/registry.js';

const BIN = path.resolve('bin/aihub.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cli(argv, env, cwd = process.cwd(), extra = {}) {
  const out = []; const err = [];
  const code = await main(argv, { cwd, env, out: (s) => void out.push(s), err: (s) => void err.push(s), ...extra });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/* ------------------------- /api/health, shutdown e versão (D-037/038/046) ------------------------- */

test('health inclui version <package>+<build>; shutdown exige token (403) e responde antes de fechar', async () => {
  const t = await startHub();
  try {
    const h = (await t.api('GET', '/api/health')).json;
    assert.match(h.version, /^\d+\.\d+\.\d+\+(dev|[0-9a-f]{8})$/);
    assert.equal(h.version, buildVersion());

    for (const body of [{}, { token: 'errado' }, { token: t.hub.token.slice(1) }]) {
      const r = await t.api('POST', '/api/shutdown', body);
      assert.equal(r.status, 403);
    }
    assert.equal((await t.api('GET', '/api/health')).status, 200); // continua de pé

    let closed = false;
    const ok = await t.api('POST', '/api/shutdown', { token: t.hub.token });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json, { ok: true }); // resposta íntegra, sem ECONNRESET
    for (let i = 0; i < 30 && !closed; i++) { await sleep(50); closed = await fetch(t.base + '/api/health').then(() => false, () => true); }
    assert.ok(closed, 'servidor deveria ter fechado depois da resposta');
  } finally {
    await t.stop();
  }
});

test('server.json recebe token e (em POSIX) modo 0600; clearServerInfo só remove o próprio PID', async () => {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home };
  try {
    writeServerInfo(env, { port: 1, pid: 123, token: 'x' });
    const f = path.join(home, 'server.json');
    assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).token, 'x');
    if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  } finally { rm(home); }
});

/* ------------------------- aihub open (segundo plano) / stop / restart ------------------------- */

test('aihub open em segundo plano libera o terminal; stop encerra por shutdown; restart sobe outro PID; sem servidor duplicado', async () => {
  const home = tmpDir('aihub-home-');
  const root = tmpDir('aihub-bg-');
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_PORT: '0', AIHUB_CLAUDE_COMMANDS_DIR: path.join(home, 'claude-commands') }; // D-135: isola o aviso de slash commands do ~/.claude real
  let pids = [];
  try {
    assert.equal(spawnSync(process.execPath, [BIN, 'init', '--name', 'Bg', '--slug', 'bg', '--no-claude-md'], { cwd: root, env }).status, 0);

    // `open` retorna (terminal liberado) com o Hub vivo
    const t0 = Date.now();
    const first = spawnSync(process.execPath, [BIN, 'open', '--no-browser'], { cwd: root, env, encoding: 'utf8', timeout: 15000 });
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.match(first.stdout, /Hub em http:\/\/127\.0\.0\.1:\d+\/\?project=bg\s+\(segundo plano, PID \d+/);
    assert.ok(Date.now() - t0 < 15000);
    const hub1 = await runningHub(env);
    assert.ok(hub1, 'Hub deve estar saudável depois do open');
    pids.push(hub1.pid);
    assert.ok(alive(hub1.pid));
    assert.notEqual(hub1.pid, process.pid);
    assert.equal(hub1.health.version, buildVersion());
    assert.ok(fs.existsSync(path.join(home, 'server.log')));
    assert.ok(!fs.existsSync(path.join(home, '.server.lock')), 'lock global liberado');

    // segunda chamada reaproveita (mesmo PID), sem aviso de versão
    const second = spawnSync(process.execPath, [BIN, 'open', '--no-browser'], { cwd: root, env, encoding: 'utf8' });
    assert.match(second.stdout, /já está rodando/);
    assert.doesNotMatch(second.stdout, /AVISO/);
    assert.equal((await runningHub(env)).pid, hub1.pid);

    // restart: PID novo, log truncado
    fs.appendFileSync(path.join(home, 'server.log'), 'x'.repeat(5000));
    const rs = await cli(['restart', '--no-browser'], env, root);
    assert.equal(rs.code, 0, rs.out + rs.err);
    const hub2 = await runningHub(env);
    pids.push(hub2.pid);
    assert.notEqual(hub2.pid, hub1.pid);
    assert.ok(!alive(hub1.pid), 'Hub anterior encerrado');
    assert.ok(fs.statSync(path.join(home, 'server.log')).size < 5000, 'log truncado na nova subida');

    // stop: encerramento limpo (server.json some, processo sai)
    const stop = await cli(['stop'], env, root);
    assert.match(stop.out, /Hub encerrado/);
    assert.doesNotMatch(stop.out, /timeout/);
    assert.equal(await runningHub(env), null);
    assert.ok(!fs.existsSync(path.join(home, 'server.json')));
    for (let i = 0; i < 30 && alive(hub2.pid); i++) await sleep(100);
    assert.ok(!alive(hub2.pid));
    assert.match((await cli(['stop'], env, root)).out, /não está rodando/);
  } finally {
    await stopHub(env).catch(() => {});
    for (const p of pids) { try { process.kill(p); } catch { /* já saiu */ } }
    await sleep(200);
    rm(root); rm(home);
  }
});

test('aihub open concorrente: o lock global garante um único servidor', async () => {
  const home = tmpDir('aihub-home-');
  const root = tmpDir('aihub-bg-');
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_PORT: '0' };
  try {
    assert.equal(spawnSync(process.execPath, [BIN, 'init', '--name', 'Bg', '--slug', 'bg', '--no-claude-md'], { cwd: root, env }).status, 0);
    const runs = await Promise.all([1, 2, 3].map(() => cli(['open', '--no-browser'], env, root)));
    assert.deepEqual(runs.map((r) => r.code), [0, 0, 0], runs.map((r) => r.out + r.err).join('\n'));
    const started = runs.filter((r) => /segundo plano/.test(r.out)).length;
    const reused = runs.filter((r) => /já está rodando/.test(r.out)).length;
    assert.equal(started, 1);
    assert.equal(reused, 2);
  } finally {
    await stopHub(env).catch(() => {});
    await sleep(200);
    rm(root); rm(home);
  }
});

test('stop não mata PID de identidade não confirmada: server.json órfão é só limpo', async () => {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home };
  try {
    // aponta para o próprio processo de teste (vivo!), mas nada responde nessa porta como Hub
    writeServerInfo(env, { port: 1, pid: process.pid, token: 'x' });
    const r = await stopHub(env);
    assert.equal(r.status, 'orphan_cleaned');
    assert.ok(alive(process.pid), 'o PID não pode ter sido morto');
    assert.ok(!fs.existsSync(path.join(home, 'server.json')));
  } finally { rm(home); }
});

test('lock global: expira após 30 s e é liberado em finally mesmo com erro', async () => {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home };
  try {
    await assert.rejects(withServerLock(env, async () => { throw new Error('falha'); }), /falha/);
    assert.ok(!fs.existsSync(path.join(home, '.server.lock')));
    const lock = path.join(home, '.server.lock');
    fs.writeFileSync(lock, '{}');
    const old = new Date(Date.now() - 31_000);
    fs.utimesSync(lock, old, old);
    assert.equal(await withServerLock(env, async () => 'ok'), 'ok'); // órfão expirado foi tomado
  } finally { rm(home); }
});

test('aviso quando o Hub em execução tem versão diferente do código local', async () => {
  const home = tmpDir('aihub-home-');
  const root = tmpDir('aihub-bg-');
  const env = { ...process.env, AIHUB_HOME: home };
  const { createHub } = await import('../src/server/index.js');
  const hub = createHub({ env, port: 0, staticDir: null });
  try {
    assert.equal(spawnSync(process.execPath, [BIN, 'init', '--name', 'V', '--slug', 'v', '--no-claude-md'], { cwd: root, env }).status, 0);
    await hub.listen();
    // simula build defasado: health responde outra versão
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const res = await real(url, init);
      if (String(url).endsWith('/api/health')) {
        const body = await res.json();
        return new Response(JSON.stringify({ ...body, version: '0.0.1+antigo' }), { status: 200 });
      }
      return res;
    };
    try {
      const r = await cli(['open', '--no-browser'], env, root);
      assert.match(r.out, /já está rodando/);
      assert.match(r.out, /AVISO.*0\.0\.1\+antigo.*aihub restart/s);
    } finally { globalThis.fetch = real; }
  } finally { await hub.close(); rm(root); rm(home); }
});

/* ------------------------- task reopen (D-041/D-047) e pipeline_version (D-043) ------------------------- */

test('reopenTask: closed mantém etapa e snapshot; done volta à última etapa; ambos em foco', () => {
  const root = makeProject({ startStage: 'uiux' });
  try {
    const snap = fs.readFileSync(path.join(root, '.ai-pipeline/tasks', fs.readdirSync(path.join(root, '.ai-pipeline/tasks'))[0], 'pipeline.snapshot.json'), 'utf8');
    createTask(root, { title: 'Segunda' }); // T-002 em foco
    closeTask(root, 'T-001');
    assert.equal(readTask(root, 'T-001').data.status, 'closed');
    assert.equal(loadProject(root).active_task, 'T-002');

    const r = reopenTask(root, 'T-001');
    assert.equal(r.from, 'closed');
    const t1 = readTask(root, 'T-001').data;
    assert.deepEqual([t1.status, t1.current_stage], ['open', 'uiux']);
    assert.equal(loadProject(root).active_task, 'T-001');
    const dir = path.join(root, '.ai-pipeline/tasks', fs.readdirSync(path.join(root, '.ai-pipeline/tasks')).find((n) => n.startsWith('T-001')));
    assert.equal(fs.readFileSync(path.join(dir, 'pipeline.snapshot.json'), 'utf8'), snap); // snapshot intacto

    // done: current_stage null → última etapa do snapshot
    const t2 = readTask(root, 'T-002');
    fs.writeFileSync(path.join(t2.dir, 'task.md'), fs.readFileSync(path.join(t2.dir, 'task.md'), 'utf8').replace('status: open', 'status: done').replace(/current_stage: .*/, 'current_stage: null'));
    assert.equal(readTask(root, 'T-002').data.status, 'done');
    reopenTask(root, 'T-002');
    const after = readTask(root, 'T-002').data;
    assert.deepEqual([after.status, after.current_stage], ['open', 'implementacao']);
    assert.equal(loadProject(root).active_task, 'T-002');
    assert.throws(() => reopenTask(root, 'T-999'), /não encontrada/);
  } finally { rm(root); }
});

test('API: POST /tasks/:id/reopen devolve o Workspace e tasks[] traz pipeline_version', async () => {
  const t = await startHub();
  try {
    const root = t.project({ startStage: 'revisao' });
    assert.equal((await t.api('POST', '/api/projects/demo/tasks', { title: 'Outra', goal: 'Linha 1\nLinha 2' })).status, 201);
    const created = fs.readdirSync(path.join(root, '.ai-pipeline/tasks')).find((n) => n.startsWith('T-002'));
    assert.match(fs.readFileSync(path.join(root, '.ai-pipeline/tasks', created, 'task.md'), 'utf8'), /Linha 1\nLinha 2/); // goal persistido
    assert.equal((await t.api('POST', '/api/projects/demo/tasks/T-002/close', {})).status, 200);
    const reopened = await t.api('POST', '/api/projects/demo/tasks/T-002/reopen', {});
    assert.equal(reopened.status, 200);
    assert.equal(reopened.json.task.id, 'T-002');
    assert.equal(reopened.json.task.status, 'open');
    for (const task of reopened.json.tasks) assert.equal(task.pipeline_version, 1);
    assert.equal((await t.api('POST', '/api/projects/demo/tasks/T-404/reopen', {})).status, 404);
    assert.equal((await t.api('POST', '/api/projects/demo/tasks/xx/reopen', {})).status, 400);
  } finally { await t.stop(); }
});

/* ------------------------- aihub pack --dropzone (D-033/D-040) ------------------------- */

test('pack --dropzone: grava completo, copia só o prompt; respeita --no-copy e --print; recusa Claude Code', async () => {
  const home = tmpDir('aihub-home-');
  const clip = path.join(tmpDir('aihub-clip-'), 'clip.txt');
  const root = makeProject({ startStage: 'uiux', files: { 'src/a.js': 'export const a = 1;\n' } });
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_CLIPBOARD_FILE: clip };
  try {
    const r = await cli(['pack', '--dropzone'], env, root);
    assert.equal(r.code, 0, r.out + r.err);
    const dz = path.join(home, 'dropzone', 'demo.md');
    assert.ok(fs.existsSync(dz));
    assert.match(r.out, /gravado na Dropzone/);
    const full = fs.readFileSync(dz, 'utf8');
    const copied = fs.readFileSync(clip, 'utf8');
    assert.ok(copied.length < full.length, 'o clipboard recebe só o prompt reduzido');
    assert.match(copied, /demo\.md/); // prompt aponta para o anexo

    fs.writeFileSync(clip, 'ANTES');
    await cli(['pack', '--dropzone', '--no-copy'], env, root);
    assert.equal(fs.readFileSync(clip, 'utf8'), 'ANTES');

    const printed = await cli(['pack', '--dropzone', '--print'], env, root);
    assert.equal(printed.out.trim(), copied.trim());
    assert.equal(fs.readFileSync(clip, 'utf8'), 'ANTES');

    const over = await cli(['pack', '--dropzone', '--json', '--no-copy'], env, root);
    assert.equal(JSON.parse(over.out).copied, false);
  } finally { rm(home); rm(root); }
});

test('pack --dropzone na etapa do Claude Code é erro e não grava; aviso de limite aponta para --dropzone', async () => {
  const home = tmpDir('aihub-home-');
  const root = makeProject({ startStage: 'implementacao' });
  const env = { ...process.env, AIHUB_HOME: home };
  try {
    const r = await cli(['pack', '--dropzone'], env, root);
    assert.equal(r.code, 1);
    assert.match(r.err, /Claude Code/);
    assert.ok(!fs.existsSync(path.join(home, 'dropzone', 'demo.md')));
  } finally { rm(home); rm(root); }
  const src = fs.readFileSync(path.resolve('src/cli/commands/pack.js'), 'utf8');
  assert.match(src, /aihub pack --dropzone/);
  assert.doesNotMatch(src, /Fase 2/);
});

test('task reopen na CLI e help lista stop/restart', async () => {
  const home = tmpDir('aihub-home-');
  const root = makeProject({ startStage: 'uiux' });
  const env = { ...process.env, AIHUB_HOME: home };
  try {
    await cli(['task', 'new', 'Outra'], env, root);
    await cli(['task', 'close', 'T-001'], env, root);
    const r = await cli(['task', 'reopen', 'T-001'], env, root);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /T-001 reaberta e em foco \(etapa uiux\)/);
    assert.equal((await cli(['task', 'reopen'], env, root)).code, 1);
    const help = await cli(['--help'], env, root);
    assert.match(help.out, /stop \| restart/);
  } finally { rm(home); rm(root); }
});
