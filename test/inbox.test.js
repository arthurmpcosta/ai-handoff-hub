import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startHub, openEvents } from './server-helpers.js';
import { makeProject, rm, handoff, tmpDir } from './helpers.js';
import { listInbox, ingestInboxFileCore, MAX_INBOX_BYTES } from '../src/core/inbox.js';
import { readTask } from '../src/core/task.js';

const BIN = path.resolve('bin/aihub.js');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const inboxOf = (root) => path.join(root, '.ai-pipeline', 'inbox');
const put = (root, name, text) => {
  fs.mkdirSync(inboxOf(root), { recursive: true });
  fs.writeFileSync(path.join(inboxOf(root), name), text);
};
const stageOf = (root) => readTask(root, 'T-001').data.current_stage;
const handoffs = (root) => { try { return fs.readdirSync(path.join(readTask(root, 'T-001').dir, 'handoffs')); } catch { return []; } };

test('listInbox: só .md da raiz com nome seguro; dry-run sem mutação; limite antes da leitura', () => {
  const root = makeProject();
  try {
    const text = handoff({ decisions: ['D-NEW: decisão A'] });
    put(root, 'ok.md', text);
    put(root, 'ruim.md', 'sem envelope');
    put(root, 'nota.txt', 'x');
    put(root, '.oculto.md', 'x');
    fs.mkdirSync(path.join(inboxOf(root), 'sub'));
    fs.writeFileSync(path.join(inboxOf(root), 'sub', 'a.md'), 'x');
    const big = path.join(inboxOf(root), 'grande.md');
    fs.closeSync(fs.openSync(big, 'w'));
    fs.truncateSync(big, MAX_INBOX_BYTES + 1);
    const before = fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8');

    const r = listInbox(root);
    assert.deepEqual(r.files.map((f) => f.file), ['grande.md', 'ok.md', 'ruim.md']);
    assert.deepEqual(r.context, { task: 'T-001', stage: 'previa' });
    const [grande, ok, ruim] = r.files;
    assert.equal(ok.ok, true);
    assert.equal(ok.sha256, sha(text));
    assert.equal(ok.stage, 'previa');
    assert.ok(ok.to);
    assert.equal(ok.decisions[0].text, 'decisão A');
    assert.equal(ruim.ok, false);
    assert.equal(ruim.errors[0].code, 'no_envelope');
    assert.equal(grande.sha256, null);
    assert.equal(grande.errors[0].code, 'inbox_too_large');
    assert.equal(stageOf(root), 'previa');
    assert.equal(fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8'), before);
    assert.equal(handoffs(root).length, 0);
  } finally { rm(root); }
});

test('listInbox: sem inbox/ ou sem tarefa devolve erros por arquivo, não lista vazia enganosa', () => {
  const root = makeProject({ withTask: false });
  try {
    assert.deepEqual(listInbox(root).files, []);
    put(root, 'a.md', handoff());
    const f = listInbox(root).files[0];
    assert.equal(f.ok, false);
    assert.equal(f.errors[0].code, 'no_active_task');
  } finally { rm(root); }
});

test('ingestInboxFileCore: aceita, move para processed com prefixo e colisão ganha sufixo', () => {
  const root = makeProject();
  try {
    const text = handoff({ decisions: ['D-NEW: decisão A'] });
    put(root, 'h.md', text);
    const r = ingestInboxFileCore(root, 'h.md', sha(text), { expect: { task: 'T-001', stage: 'previa' }, now: new Date(2026, 0, 2, 3, 4, 5) });
    assert.equal(r.ok, true);
    assert.equal(r.inbox.archived, true);
    assert.equal(r.inbox.archived_as, '20260102-030405-h.md');
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'h.md')), false);
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'processed', r.inbox.archived_as)), true);
    assert.notEqual(stageOf(root), 'previa');
    assert.equal(r.decisions.length, 1);

  } finally { rm(root); }
});

test('arquivamento: colisão no mesmo segundo ganha sufixo incremental sem sobrescrever', () => {
  const root = makeProject();
  try {
    const proc = path.join(inboxOf(root), 'processed');
    fs.mkdirSync(proc, { recursive: true });
    fs.writeFileSync(path.join(proc, '20260102-030405-h.md'), 'a');
    fs.writeFileSync(path.join(proc, '20260102-030405-h-2.md'), 'b');
    const text = handoff();
    put(root, 'h.md', text);
    const r = ingestInboxFileCore(root, 'h.md', sha(text), { now: new Date(2026, 0, 2, 3, 4, 5) });
    assert.equal(r.inbox.archived_as, '20260102-030405-h-3.md');
    assert.equal(fs.readFileSync(path.join(proc, '20260102-030405-h.md'), 'utf8'), 'a');
    assert.equal(fs.readFileSync(path.join(proc, '20260102-030405-h-2.md'), 'utf8'), 'b');
  } finally { rm(root); }
});

test('ingestInboxFileCore: hash divergente, contexto divergente, nome inválido e ausente não mutam', () => {
  const root = makeProject();
  try {
    const text = handoff();
    put(root, 'h.md', text);
    const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
    assert.equal(code(() => ingestInboxFileCore(root, 'h.md', sha('outro'))), 'inbox_changed');
    assert.equal(code(() => ingestInboxFileCore(root, 'h.md', 'zz')), 'bad_args');
    assert.equal(code(() => ingestInboxFileCore(root, 'h.md', sha(text), { expect: { task: 'T-001', stage: 'uiux' } })), 'stale');
    assert.equal(code(() => ingestInboxFileCore(root, '../h.md', sha(text))), 'bad_name');
    assert.equal(code(() => ingestInboxFileCore(root, 'nao.md', sha(text))), 'inbox_not_found');
    assert.equal(stageOf(root), 'previa');
    assert.equal(handoffs(root).length, 0);
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'h.md')), true);
    // arquivo editado entre a validação e a ingestão
    put(root, 'h.md', text + '\n');
    assert.equal(code(() => ingestInboxFileCore(root, 'h.md', sha(text))), 'inbox_changed');
  } finally { rm(root); }
});

test('ingestInboxFileCore: rejeitado preserva o arquivo e não avança', () => {
  const root = makeProject();
  try {
    const text = handoff({ project: 'outro' });
    put(root, 'h.md', text);
    const r = ingestInboxFileCore(root, 'h.md', sha(text));
    assert.equal(r.ok, false);
    assert.ok(r.errors.length);
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'h.md')), true);
    assert.equal(stageOf(root), 'previa');
  } finally { rm(root); }
});

test('falha de arquivamento após persistência: ok parcial, sem duplicar nem reingerir', () => {
  const root = makeProject();
  try {
    const text = handoff({ decisions: ['D-NEW: decisão A'] });
    put(root, 'h.md', text);
    fs.writeFileSync(path.join(inboxOf(root), 'processed'), 'sou um arquivo'); // mkdir de processed/ falha
    const r = ingestInboxFileCore(root, 'h.md', sha(text));
    assert.equal(r.ok, true);
    assert.equal(r.inbox.archived, false);
    assert.ok(r.inbox.archive_error.message);
    assert.equal(handoffs(root).length, 1);
    assert.notEqual(stageOf(root), 'previa');
    const decisions = fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8');
    // o arquivo continua lá, mas é reconhecido como já ingerido
    const f = listInbox(root).files[0];
    assert.equal(f.ok, false);
    assert.equal(f.errors[0].code, 'already_ingested');
    assert.throws(() => ingestInboxFileCore(root, 'h.md', sha(text)), { code: 'already_ingested' });
    assert.equal(handoffs(root).length, 1);
    assert.equal(fs.readFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'utf8'), decisions);
  } finally { rm(root); }
});

test('CLI `aihub ingest` sem argumento usa o mesmo core (arquiva) e não ingere sozinho nada além da inbox', () => {
  const root = makeProject();
  const home = tmpDir('aihub-home-');
  try {
    put(root, 'a.md', handoff());
    const env = { ...process.env, AIHUB_HOME: home };
    const r = spawnSync(process.execPath, [BIN, 'ingest', '--json'], { cwd: root, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out[0].ok, true);
    assert.match(out[0].inbox.archived_as, /-a\.md$/);
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'a.md')), false);
    assert.notEqual(stageOf(root), 'previa');
  } finally { rm(root); rm(home); }
});

test('nenhuma ingestão automática: só listar não muda nada, mesmo com o servidor observando', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const ev = await openEvents(t.base, 'demo');
    put(root, 'h.md', handoff());
    await ev.waitFor((e) => e.event === 'changed' && e.data.kinds.includes('inbox'));
    const g = await t.api('GET', '/api/projects/demo/inbox');
    assert.equal(g.status, 200);
    assert.equal(g.json.files[0].ok, true);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(stageOf(root), 'previa');
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'h.md')), true);
    await ev.close();
  } finally { await t.stop(); }
});

test('API: GET com dry-run; POST exige file+sha256, rejeita divergência, aceita e emite SSE', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const text = handoff({ decisions: ['D-NEW: decisão A'] });
    put(root, 'h.md', text);
    const g = await t.api('GET', '/api/projects/demo/inbox');
    assert.deepEqual(g.json.context, { task: 'T-001', stage: 'previa' });
    const f = g.json.files[0];
    assert.equal(f.sha256, sha(text));

    assert.equal((await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md' })).status, 400);
    assert.equal((await t.api('POST', '/api/projects/demo/inbox/ingest', { sha256: f.sha256 })).status, 400);
    const bad = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md', sha256: sha('x') });
    assert.equal(bad.status, 409);
    assert.equal(bad.json.error.code, 'inbox_changed');
    const stale = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md', sha256: f.sha256, expect: { task: 'T-001', stage: 'uiux' } });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error.code, 'stale');
    assert.equal((await t.api('POST', '/api/projects/demo/inbox/ingest', { file: '../x.md', sha256: f.sha256 })).status, 422);
    assert.equal(stageOf(root), 'previa');

    const ev = await openEvents(t.base, 'demo');
    const ok = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md', sha256: f.sha256, expect: g.json.context });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.ok, true);
    assert.equal(ok.json.inbox.archived, true);
    assert.equal(ok.json.workspace.task.current_stage ?? ok.json.workspace.stage?.id ?? ok.json.to, ok.json.to);
    await ev.waitFor((e) => e.event === 'ingested' && e.data.source === 'inbox');
    await ev.close();
    assert.equal((await t.api('GET', '/api/projects/demo/inbox')).json.files.length, 0);
    // segunda tentativa: arquivo não existe mais
    assert.equal((await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md', sha256: f.sha256 })).status, 404);
  } finally { await t.stop(); }
});

test('API: arquivo inválido -> 422 preservado; lock ocupado -> 409 locked sem mutação', async () => {
  const t = await startHub();
  const prev = process.env.AIHUB_LOCK_TIMEOUT_MS;
  try {
    const root = t.project();
    const bad = handoff({ project: 'outro' });
    put(root, 'ruim.md', bad);
    const r = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'ruim.md', sha256: sha(bad) });
    assert.equal(r.status, 422);
    assert.equal(r.json.ok, false);
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'ruim.md')), true);
    assert.equal(stageOf(root), 'previa');

    const good = handoff();
    put(root, 'ok.md', good);
    process.env.AIHUB_LOCK_TIMEOUT_MS = '150';
    const lock = path.join(root, '.ai-pipeline', '.lock');
    fs.writeFileSync(lock, '');
    const locked = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'ok.md', sha256: sha(good) });
    assert.equal(locked.status, 409);
    assert.equal(locked.json.error.code, 'locked');
    fs.rmSync(lock);
    assert.equal(stageOf(root), 'previa');
    assert.equal(fs.existsSync(path.join(inboxOf(root), 'ok.md')), true);
  } finally {
    if (prev === undefined) delete process.env.AIHUB_LOCK_TIMEOUT_MS; else process.env.AIHUB_LOCK_TIMEOUT_MS = prev;
    await t.stop();
  }
});

test('API: duas ingestões concorrentes do mesmo arquivo -> só uma grava', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const text = handoff();
    put(root, 'h.md', text);
    const body = { file: 'h.md', sha256: sha(text), expect: { task: 'T-001', stage: 'previa' } };
    const rs = await Promise.all([1, 2, 3].map(() => t.api('POST', '/api/projects/demo/inbox/ingest', body)));
    assert.equal(rs.filter((r) => r.status === 200).length, 1);
    assert.equal(rs.filter((r) => r.status === 404 || r.status === 409).length, 2);
    assert.equal(handoffs(root).length, 1);
  } finally { await t.stop(); }
});

test('API: falha de arquivamento -> 200 parcial com inbox.archived=false', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const text = handoff();
    put(root, 'h.md', text);
    fs.writeFileSync(path.join(inboxOf(root), 'processed'), 'x');
    const r = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md', sha256: sha(text) });
    assert.equal(r.status, 200);
    assert.equal(r.json.inbox.archived, false);
    const again = await t.api('POST', '/api/projects/demo/inbox/ingest', { file: 'h.md', sha256: sha(text) });
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'already_ingested');
    assert.equal(handoffs(root).length, 1);
  } finally { await t.stop(); }
});
