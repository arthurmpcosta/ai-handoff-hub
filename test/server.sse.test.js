import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { startHub, openEvents } from './server-helpers.js';
import { tmpDir, rm, handoff } from './helpers.js';
import { appendDecisions } from '../src/core/state-writer.js';

const BIN = path.resolve('bin/aihub.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------- SSE ------------------------------------- */

test('SSE: hello, evento de ingestão e `changed` com os tipos reais afetados', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const sse = await openEvents(t.base, 'demo');
    assert.equal(sse.status, 200);
    const hello = await sse.waitFor((e) => e.event === 'hello');
    assert.equal(hello.data.project, 'demo');
    assert.equal(t.hub.watchers.watchers.has('demo'), true);

    await t.api('POST', '/api/projects/demo/ingest', { text: handoff({ decisions: ['D-NEW: x'] }) });
    const ing = await sse.waitFor((e) => e.event === 'ingested');
    assert.deepEqual([ing.data.file, ing.data.stage, ing.data.to], ['001-previa-gemini.md', 'previa', 'analise']);
    const ch = await sse.waitFor((e) => e.event === 'changed' && e.data.kinds.includes('handoffs'));
    for (const k of ['state', 'decisions', 'task', 'handoffs']) assert.ok(ch.data.kinds.includes(k), `faltou ${k}: ${ch.data.kinds}`);
    assert.ok(!ch.data.kinds.includes('pipeline'));
    await sse.close();
    rm(root);
  } finally {
    await t.stop();
  }
});

test('SSE: mudança feita FORA do servidor (outro processo) também chega; packs/ e .lock são ignorados', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const sse = await openEvents(t.base, 'demo');
    await sse.waitFor((e) => e.event === 'hello');
    const before = sse.events.length;

    // ruído que não deve gerar evento
    fs.mkdirSync(path.join(root, '.ai-pipeline/tasks/T-001-primeira-tarefa/packs'), { recursive: true });
    fs.writeFileSync(path.join(root, '.ai-pipeline/tasks/T-001-primeira-tarefa/packs/previa.md'), 'x');
    fs.writeFileSync(path.join(root, '.ai-pipeline/.lock'), '');
    fs.rmSync(path.join(root, '.ai-pipeline/.lock'));
    await sleep(250);
    assert.equal(sse.events.length, before);

    const r = spawnSync(process.execPath, [BIN, 'ingest', '-'], { cwd: root, env: { ...t.env, AIHUB_HOME: t.home }, input: handoff(), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const ch = await sse.waitFor((e) => e.event === 'changed' && e.data.kinds.includes('handoffs'));
    assert.ok(ch.data.kinds.includes('state'));

    // inbox e run.json são tipos próprios
    fs.mkdirSync(path.join(root, '.ai-pipeline/inbox'), { recursive: true });
    fs.writeFileSync(path.join(root, '.ai-pipeline/inbox/x.md'), 'x');
    await sse.waitFor((e) => e.event === 'changed' && e.data.kinds.includes('inbox'));
    await sse.close();
    rm(root);
  } finally {
    await t.stop();
  }
});

test('SSE: projeto inexistente 404; assinatura global recebe terminal e dropzone; watcher some ao desconectar', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    assert.equal((await fetch(`${t.base}/api/events?project=nada`)).status, 404);
    assert.equal((await fetch(`${t.base}/api/events`)).status, 400);

    const global = await openEvents(t.base, '*');
    const proj = await openEvents(t.base, 'demo');
    await global.waitFor((e) => e.event === 'hello');
    await proj.waitFor((e) => e.event === 'hello');

    await t.api('POST', '/api/terminal', { slug: 'outro', path: '/x' });
    const term = await proj.waitFor((e) => e.event === 'terminal'); // evento global chega a quem assina um projeto
    assert.equal(term.data.terminal.slug, 'outro');

    await t.api('POST', '/api/projects/demo/dropzone', {});
    const dz = await proj.waitFor((e) => e.event === 'dropzone');
    assert.equal(dz.data.path, path.join(t.home, 'dropzone', 'demo.md'));

    await proj.close();
    await global.close();
    for (let i = 0; i < 40 && t.hub.watchers.watchers.size; i++) await sleep(50);
    assert.equal(t.hub.watchers.watchers.size, 0);
    rm(root);
  } finally {
    await t.stop();
  }
});

/* ------------------------- concorrência com .lock (CLI × servidor) ------------------------- */

test('concorrência: 4 processos da CLI + 1 requisição HTTP com o MESMO handoff → exatamente uma escrita', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const text = handoff({ decisions: ['D-NEW: única', 'D-NEW: também única'] });
    const env = { ...process.env, AIHUB_HOME: t.home };
    const runCli = () =>
      new Promise((resolve) => {
        const p = spawn(process.execPath, [BIN, 'ingest', '-'], { cwd: root, env });
        let out = '';
        p.stdout.on('data', (d) => (out += d));
        p.stderr.on('data', (d) => (out += d));
        p.on('close', (code) => resolve({ code, out }));
        p.stdin.end(text);
      });
    const results = await Promise.all([runCli(), runCli(), runCli(), runCli(), t.api('POST', '/api/projects/demo/ingest', { text })]);
    const cli = results.slice(0, 4);
    const http = results[4];

    const accepted = cli.filter((r) => r.code === 0).length + (http.status === 200 && !http.json.replayed ? 1 : 0);
    assert.equal(accepted, 1, JSON.stringify(results.map((r) => r.code ?? r.status)));
    const rejected = cli.filter((r) => r.code === 2);
    for (const r of rejected) assert.match(r.out, /Etapa esperada "analise"/);

    const dir = path.join(root, '.ai-pipeline/tasks/T-001-primeira-tarefa/handoffs');
    assert.deepEqual(fs.readdirSync(dir), ['001-previa-gemini.md']);
    const dec = fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8').match(/^- D-\d+/gm);
    assert.deepEqual(dec, ['- D-001', '- D-002']);
    assert.equal(fs.existsSync(path.join(root, '.ai-pipeline/.lock')), false);
    rm(root);
  } finally {
    await t.stop();
  }
});

test('concorrência: dois handoffs DIFERENTES em paralelo nunca corrompem a numeração', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const env = { ...process.env, AIHUB_HOME: t.home };
    const a = handoff({ decisions: ['D-NEW: a1', 'D-NEW: a2'], next: 'analise' });
    const runCli = (input) =>
      new Promise((resolve) => {
        const p = spawn(process.execPath, [BIN, 'ingest', '-'], { cwd: root, env });
        p.on('close', (code) => resolve(code));
        p.stdin.end(input);
      });
    // 6 envios do mesmo envelope + decisões distintas não existem: só uma etapa pode ser aceita por vez
    const codes = await Promise.all(Array.from({ length: 6 }, () => runCli(a)));
    assert.equal(codes.filter((c) => c === 0).length, 1);
    const ids = fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8').match(/^- D-\d+/gm);
    assert.deepEqual(ids, ['- D-001', '- D-002']);
    rm(root);
  } finally {
    await t.stop();
  }
});

test('lock: lock ocupado vira 409 `locked` (sem travar o servidor) e nada é gravado', async () => {
  const t = await startHub();
  const prev = process.env.AIHUB_LOCK_TIMEOUT_MS;
  process.env.AIHUB_LOCK_TIMEOUT_MS = '300';
  try {
    const root = t.project();
    fs.writeFileSync(path.join(root, '.ai-pipeline/.lock'), '');
    const started = Date.now();
    const r = await t.api('POST', '/api/projects/demo/ingest', { text: handoff() });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'locked');
    assert.ok(Date.now() - started < 3000);
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.stage.id, 'previa');

    fs.rmSync(path.join(root, '.ai-pipeline/.lock'));
    assert.equal((await t.api('POST', '/api/projects/demo/ingest', { text: handoff() })).status, 200);
    rm(root);
  } finally {
    if (prev === undefined) delete process.env.AIHUB_LOCK_TIMEOUT_MS;
    else process.env.AIHUB_LOCK_TIMEOUT_MS = prev;
    await t.stop();
  }
});

test('lock: escrita em DECISIONS.md é atômica (nunca deixa arquivo parcial)', () => {
  const root = tmpDir();
  fs.mkdirSync(path.join(root, '.ai-pipeline'), { recursive: true });
  for (let i = 0; i < 30; i++) appendDecisions(root, [{ id: 'D-NEW', text: `decisão ${i}` }], { origin: 'x' });
  const lines = fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8').match(/^- D-\d+ — .+ — x — decisão \d+$/gm);
  assert.equal(lines.length, 30);
  assert.equal(fs.readdirSync(path.join(root, '.ai-pipeline')).filter((f) => f.endsWith('.tmp')).length, 0);
  rm(root);
});

/* ------------------------------------ aihub open ------------------------------------ */

test('aihub open: sobe o Hub, registra o projeto, abre no Workspace e avisa o terminal; segunda chamada reaproveita', async () => {
  const home = tmpDir('aihub-home-');
  const root = tmpDir('aihub-open-');
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_PORT: '0' };
  let child;
  try {
    assert.equal(spawnSync(process.execPath, [BIN, 'init', '--name', 'Aberto', '--slug', 'aberto', '--no-claude-md'], { cwd: root, env }).status, 0);
    assert.equal(spawnSync(process.execPath, [BIN, 'task', 'new', 'T'], { cwd: root, env }).status, 0);

    child = spawn(process.execPath, [BIN, 'open', '--foreground', '--no-browser', '--port', '0'], { cwd: root, env });
    const url = await new Promise((resolve, reject) => {
      let out = '';
      child.stdout.on('data', (d) => {
        out += d;
        const m = /Hub em (http:\/\/127\.0\.0\.1:\d+\/\?project=aberto)/.exec(out);
        if (m) resolve(m[1]);
      });
      child.on('close', (c) => reject(new Error(`open terminou (${c}): ${out}`)));
      setTimeout(() => reject(new Error('timeout subindo o Hub: ' + out)), 8000).unref();
    });
    const base = new URL(url).origin;
    assert.equal((await (await fetch(`${base}/api/health`)).json()).service, 'ai-handoff-hub');
    const projects = await (await fetch(`${base}/api/projects`)).json();
    assert.equal(projects.projects[0].slug, 'aberto');
    const ws = await (await fetch(`${base}/api/projects/aberto/workspace`)).json();
    assert.equal(ws.terminal.slug, 'aberto');
    assert.equal(ws.terminal.diverges, false);
    assert.equal(ws.task.id, 'T-001');

    // comando da CLI avisa o Hub de onde o terminal está
    const other = tmpDir('aihub-other-');
    assert.equal(spawnSync(process.execPath, [BIN, 'init', '--name', 'Outro', '--slug', 'outro', '--no-claude-md'], { cwd: other, env }).status, 0);
    spawnSync(process.execPath, [BIN, 'task', 'list'], { cwd: other, env });
    const ws2 = await (await fetch(`${base}/api/projects/aberto/workspace`)).json();
    assert.equal(ws2.terminal.slug, 'outro');
    assert.equal(ws2.terminal.diverges, true);

    const second = spawnSync(process.execPath, [BIN, 'open', '--no-browser'], { cwd: root, env, encoding: 'utf8' });
    assert.equal(second.status, 0);
    assert.match(second.stdout, /já está rodando: http:\/\/127\.0\.0\.1:\d+\/\?project=aberto/);
    assert.equal((await (await fetch(`${base}/api/terminal`)).json()).terminal.slug, 'aberto');
    rm(other);
  } finally {
    child?.kill();
    await sleep(200);
    rm(root);
    rm(home);
  }
});

test('aihub open fora de um projeto abre a raiz (Picker); `stage start` grava o marcador de execução', async () => {
  const home = tmpDir('aihub-home-');
  const dir = tmpDir('aihub-open-');
  const env = { ...process.env, AIHUB_HOME: home };
  let child;
  try {
    child = spawn(process.execPath, [BIN, 'serve', '--port', '0'], { cwd: dir, env });
    const url = await new Promise((resolve, reject) => {
      let out = '';
      child.stdout.on('data', (d) => {
        out += d;
        const m = /Hub em (http:\/\/127\.0\.0\.1:\d+\/)\s/.exec(out);
        if (m) resolve(m[1]);
      });
      child.on('close', () => reject(new Error('serve terminou: ' + out)));
      setTimeout(() => reject(new Error('timeout')), 8000).unref();
    });
    assert.doesNotMatch(url, /project=/);
    assert.deepEqual(await (await fetch(`${url}api/projects`)).json(), { projects: [], last: null });

    // stage start
    const proj = tmpDir('aihub-run-');
    spawnSync(process.execPath, [BIN, 'init', '--slug', 'run', '--name', 'Run'], { cwd: proj, env });
    spawnSync(process.execPath, [BIN, 'task', 'new', 'X', '--stage', 'previa'], { cwd: proj, env });
    const notCode = spawnSync(process.execPath, [BIN, 'stage', 'start'], { cwd: proj, env, encoding: 'utf8' });
    assert.equal(notCode.status, 1);
    assert.match(notCode.stderr, /não é do Claude Code/);
    spawnSync(process.execPath, [BIN, 'stage', 'set', 'implementacao'], { cwd: proj, env });
    const ok = spawnSync(process.execPath, [BIN, 'stage', 'start'], { cwd: proj, env, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    const ws = await (await fetch(`${url}api/projects/run/workspace`)).json();
    assert.equal(ws.claude_code.status, 'running');
    spawnSync(process.execPath, [BIN, 'stage', 'back'], { cwd: proj, env });
    assert.equal(fs.existsSync(path.join(proj, '.ai-pipeline/run.json')), false); // mudar de etapa limpa o marcador
    rm(proj);
  } finally {
    child?.kill();
    await sleep(200);
    rm(dir);
    rm(home);
  }
});
