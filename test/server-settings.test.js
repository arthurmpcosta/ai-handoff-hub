import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startHub, openEvents, fs, path } from './server-helpers.js';
import { settingsPath, settingsLockFile } from '../src/core/settings.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('GET/PUT /api/settings: envelope, escrita por seção, conflito 409 e JSON inválido 422', async () => {
  const h = await startHub();
  try {
    let r = await h.api('GET', '/api/settings');
    assert.equal(r.status, 200);
    assert.equal(r.json.sha256, '');
    assert.equal(r.json.exists, false);
    assert.equal(r.json.web_integration.enabled, false);

    r = await h.api('PUT', '/api/settings', { base_sha256: '', set: { notifications: { inbox_ready: false } } });
    assert.equal(r.status, 200);
    const sha1 = r.json.sha256;
    assert.equal(r.json.notifications.inbox_ready, false);

    r = await h.api('PUT', '/api/settings', { base_sha256: '', set: { web_integration: { enabled: true } } });
    assert.equal(r.status, 409);
    assert.equal(r.json.error.code, 'settings_changed');
    assert.equal(r.json.error.details.current.sha256, sha1);

    r = await h.api('PUT', '/api/settings', { base_sha256: sha1, set: { editor: ['code'], tool_urls: { default: { gemini: 'http://x' } } } });
    assert.equal(r.status, 422);
    assert.equal(r.json.error.code, 'bad_settings');

    r = await h.api('PUT', '/api/settings', { base_sha256: sha1, set: { editor: ['code'] } });
    assert.equal(r.status, 200);
    r = await h.api('PUT', '/api/settings', { base_sha256: r.json.sha256, set: { editor: null } });
    assert.equal(r.json.editor, null);

    fs.writeFileSync(settingsPath(h.env), '{ruim');
    r = await h.api('GET', '/api/settings');
    assert.ok(r.json.parse_error);
    r = await h.api('PUT', '/api/settings', { base_sha256: r.json.sha256, set: { notifications: { inbox_ready: true } } });
    assert.equal(r.status, 422);
    assert.equal(r.json.error.code, 'settings_unparseable');
    assert.equal(fs.readFileSync(settingsPath(h.env), 'utf8'), '{ruim');
  } finally { await h.stop(); }
});

test('PUTs concorrentes (API vs. lock externo da CLI) serializam sem perder escrita', async () => {
  const h = await startHub();
  try {
    const first = await h.api('PUT', '/api/settings', { base_sha256: '', set: { notifications: { inbox_ready: false } } });
    const lock = settingsLockFile(h.env);
    fs.writeFileSync(lock, ''); // simula CLI segurando o lock
    setTimeout(() => fs.rmSync(lock, { force: true }), 200);
    const t0 = Date.now();
    const r = await h.api('PUT', '/api/settings', { base_sha256: first.json.sha256, set: { web_integration: { enabled: true } } });
    assert.equal(r.status, 200);
    assert.ok(Date.now() - t0 >= 150, 'esperou o lock externo');
    // duas escritas simultâneas com o mesmo hash: exatamente uma vence
    const [a, b] = await Promise.all([
      h.api('PUT', '/api/settings', { base_sha256: r.json.sha256, set: { notifications: { inbox_ready: true } } }),
      h.api('PUT', '/api/settings', { base_sha256: r.json.sha256, set: { notifications: { external_ingest: false } } }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  } finally { await h.stop(); }
});

test('SSE global "settings" com sha256 ao mudar settings.json; nada para server.log; fecha o watcher', async () => {
  const h = await startHub();
  const ev = await openEvents(h.base, '*');
  try {
    await ev.waitFor((e) => e.event === 'hello');
    await sleep(80);
    fs.writeFileSync(path.join(h.home, 'server.log'), 'ruído');
    await sleep(250);
    assert.equal(ev.events.filter((e) => e.event === 'settings').length, 0);
    fs.writeFileSync(settingsPath(h.env), JSON.stringify({ notifications: { inbox_ready: false } }));
    const e = await ev.waitFor((x) => x.event === 'settings');
    assert.equal(e.data.sha256.length, 64);
    // gravação idêntica não gera evento novo
    const n = ev.events.filter((x) => x.event === 'settings').length;
    fs.writeFileSync(settingsPath(h.env), JSON.stringify({ notifications: { inbox_ready: false } }));
    await sleep(250);
    assert.equal(ev.events.filter((x) => x.event === 'settings').length, n);
  } finally {
    await ev.close();
    await h.stop();
    assert.equal(h.hub.settingsWatcher.w, null);
  }
});
