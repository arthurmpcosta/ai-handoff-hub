import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startHub } from './server-helpers.js';
import { handoff } from './helpers.js';
import { extractLastEnvelope } from '../src/core/envelope.js';
import * as ext from '../extension/extract.js';
import { parsePort, baseUrl, describeFailure, DEFAULT_PORT } from '../extension/lib.js';
import { readTask } from '../src/core/task.js';

const EXT = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const inboxOf = (root) => path.join(root, '.ai-pipeline', 'inbox');
const enable = async (h) => {
  const g = await h.api('GET', '/api/settings');
  const r = await h.api('PUT', '/api/settings', { base_sha256: g.json.sha256, set: { web_integration: { enabled: true } } });
  assert.equal(r.status, 200);
};
const drop = (h, content, headers = { origin: EXT }, extra = {}) => h.api('POST', '/api/projects/demo/inbox/drop', { content, ...extra }, headers);

test('extração: último par START/END, parity com a cópia da extensão e fallbacks', () => {
  const old = handoff({ from: 'gemini' });
  const cur = handoff({ from: 'chatgpt' });
  const page = `pacote de entrada\n${old}\n\nresposta:\n${cur}\nfim`;
  const env = extractLastEnvelope(page);
  assert.match(env, /from: chatgpt/);
  assert.ok(!env.includes('from: gemini'));
  assert.equal(ext.extractLastEnvelope(page), env);
  for (const t of ['', 'sem marcadores', '<!-- HANDOFF:START --> sem fim', 'x <!-- HANDOFF:END --> <!-- HANDOFF:START -->', null, 42]) {
    assert.equal(extractLastEnvelope(t), null);
    assert.equal(ext.extractLastEnvelope(t), null);
  }
  const d = ext.describeEnvelope(env);
  assert.equal(d.project, 'demo'); assert.equal(d.task, 'T-001'); assert.equal(d.stage, 'previa'); assert.equal(d.from, 'chatgpt');
});

test('lib da extensão: porta, URL loopback e mensagens de erro', () => {
  assert.equal(parsePort('4317'), 4317);
  for (const bad of ['', 'abc', '80', '70000', '12.5', '4317; x', null]) assert.equal(parsePort(bad), null);
  assert.equal(DEFAULT_PORT, 4317);
  assert.equal(baseUrl(4317), 'http://127.0.0.1:4317');
  assert.match(describeFailure({ networkError: true }), /127\.0\.0\.1/);
  assert.match(describeFailure({ status: 403, json: { error: { code: 'web_integration_disabled' } } }), /desligada/);
  assert.match(describeFailure({ status: 422, json: { errors: [{ code: 'wrong_stage', message: 'x' }] } }), /etapa/);
  assert.match(describeFailure({ status: 500, json: null }), /HTTP 500/);
});

test('manifest: MV3, só loopback, sem acesso aos domínios dos chats', () => {
  const m = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.host_permissions, ['http://127.0.0.1/*']);
  assert.ok(!m.content_scripts);
  for (const f of ['background.js', 'popup.html', 'popup.js', 'options.html', 'options.js']) assert.ok(fs.existsSync(path.join('extension', f)), f);
});

test('drop: opt-in desligado recusa e nada é gravado', async () => {
  const h = await startHub();
  try {
    const root = h.project();
    const r = await drop(h, handoff());
    assert.equal(r.status, 403);
    assert.equal(r.json.error.code, 'web_integration_disabled');
    assert.ok(!fs.existsSync(inboxOf(root)));
  } finally { await h.stop(); }
});

test('drop: grava o último envelope na Inbox, não ingere, deduplica, sem CORS', async () => {
  const h = await startHub();
  try {
    const root = h.project();
    await enable(h);
    const page = `${handoff({ from: 'gemini' })}\n\nresposta:\n${handoff({ from: 'chatgpt' })}`;
    const r = await drop(h, page);
    assert.equal(r.status, 200);
    assert.equal(r.json.ingested, false);
    assert.equal(r.json.deduplicated, false);
    assert.match(r.json.file, /^ext-previa-chatgpt-[0-9a-f]{8}\.md$/);
    const saved = fs.readFileSync(path.join(inboxOf(root), r.json.file), 'utf8');
    assert.match(saved, /from: chatgpt/);
    assert.ok(!saved.includes('from: gemini'));
    assert.equal(readTask(root, 'T-001').data.current_stage, 'previa'); // etapa não avançou
    assert.equal(fs.readdirSync(inboxOf(root)).length, 1);

    const again = await drop(h, page);
    assert.equal(again.status, 200);
    assert.equal(again.json.deduplicated, true);
    assert.equal(fs.readdirSync(inboxOf(root)).length, 1);

    const raw = await fetch(`${h.base}/api/projects/demo/inbox/drop`, { method: 'POST', headers: { 'content-type': 'application/json', origin: EXT }, body: JSON.stringify({ content: page }) });
    assert.equal([...raw.headers.keys()].filter((k) => k.startsWith('access-control')).length, 0);
  } finally { await h.stop(); }
});

test('drop: origens não permitidas, projeto desconhecido, erros de conteúdo e etapa', async () => {
  const h = await startHub();
  try {
    const root = h.project();
    await enable(h);
    for (const origin of ['https://chatgpt.com', 'http://evil.test', 'chrome-extension://AB/../x', 'null']) {
      const r = await drop(h, handoff(), { origin });
      assert.equal(r.status, 403, origin);
      assert.equal(r.json.error.code, 'bad_origin');
    }
    // a origem de extensão só vale na rota de drop
    const other = await h.api('POST', '/api/projects/demo/inbox/ingest', { file: 'a.md', sha256: 'x' }, { origin: EXT });
    assert.equal(other.status, 403);
    const sh = await h.api('POST', '/api/shutdown', { token: 'x' }, { origin: EXT });
    assert.equal(sh.status, 403);
    assert.equal(sh.json.error.code, 'bad_origin');

    let r = await h.api('POST', '/api/projects/nada/inbox/drop', { content: handoff() }, { origin: EXT });
    assert.equal(r.status, 404);
    r = await drop(h, 'sem marcadores');
    assert.equal(r.status, 422);
    assert.equal(r.json.error.code, 'no_envelope');
    r = await h.api('POST', '/api/projects/demo/inbox/drop', {}, { origin: EXT });
    assert.equal(r.status, 400);
    r = await drop(h, handoff({ stage: 'revisao', from: 'claude-web' }));
    assert.equal(r.status, 422);
    assert.equal(r.json.ok, false);
    assert.ok(r.json.errors.length > 0);
    r = await drop(h, handoff(), { origin: EXT }, { expect: { task: 'T-001', stage: 'revisao' } });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'stale');
    assert.ok(!fs.existsSync(inboxOf(root)) || fs.readdirSync(inboxOf(root)).length === 0);
  } finally { await h.stop(); }
});

test('drop: limite de payload e mesmo portão para a origem do dashboard', async () => {
  const h = await startHub();
  try {
    h.project();
    await enable(h);
    // O servidor corta a conexão ao passar do limite (readJsonBody): 413 ou socket fechado; nunca grava.
    const big = await drop(h, 'x'.repeat(6 * 1024 * 1024 + 10)).then((r) => r.status, () => 'closed');
    assert.ok(big === 413 || big === 'closed', String(big));
    // Same-origin (dashboard) também passa pelo mesmo portão.
    const same = await h.api('POST', '/api/projects/demo/inbox/drop', { content: handoff() });
    assert.equal(same.status, 200);
  } finally { await h.stop(); }
});
