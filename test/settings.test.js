import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir, rm } from './helpers.js';
import {
  readSettings, writeSettings, replaceSettingsFile, settingsPath, withSettingsLock, settingsLockFile, readSettingsRaw, webIntegrationEnabled,
} from '../src/core/settings.js';
import { readEditorSetting } from '../src/core/open-in.js';

function envWith(content) {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home };
  if (content !== undefined) fs.writeFileSync(settingsPath(env), typeof content === 'string' ? content : JSON.stringify(content));
  return { env, home };
}
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

test('leitura: arquivo ausente → defaults, hash vazio', () => {
  const { env, home } = envWith();
  const s = readSettings(env);
  assert.equal(s.exists, false);
  assert.equal(s.sha256, '');
  assert.equal(s.editor, null);
  assert.deepEqual(s.notifications, { external_ingest: true, inbox_ready: true });
  assert.equal(webIntegrationEnabled(env), false);
  rm(home);
});

test('leitura tolerante por seção: seção ruim não derruba as outras', () => {
  const { env, home } = envWith({ editor: 'code', notifications: { inbox_ready: false, external_ingest: 'x' }, web_integration: { enabled: true }, tool_urls: { default: { gemini: 'https://g.example/' } } });
  const s = readSettings(env);
  assert.equal(s.editor, null);
  assert.equal(s.notifications.inbox_ready, false);
  assert.equal(s.notifications.external_ingest, true);
  assert.equal(s.web_integration.enabled, true);
  assert.equal(s.tool_urls.default.gemini, 'https://g.example/');
  assert.ok(s.warnings.length >= 2);
  assert.equal(s.sha256.length, 64);
  rm(home);
});

test('JSON geral inválido: parse_error, sem lançar; escrita recusa e não altera o arquivo', () => {
  const { env, home } = envWith('{ quebrado');
  const s = readSettings(env);
  assert.ok(s.parse_error);
  assert.equal(code(() => writeSettings({ baseSha256: s.sha256, set: { notifications: { inbox_ready: false } } }, env)), 'settings_unparseable');
  assert.equal(fs.readFileSync(settingsPath(env), 'utf8'), '{ quebrado');
  assert.equal(code(() => readEditorSetting(env)), 'bad_editor_config');
  rm(home);
});

test('hash de arquivo ausente é "" e a primeira escrita cria o arquivo', () => {
  const { env, home } = envWith();
  assert.equal(readSettingsRaw(env).sha256, '');
  const r = writeSettings({ baseSha256: '', set: { notifications: { inbox_ready: false } } }, env);
  assert.equal(r.exists, true);
  assert.equal(r.sha256.length, 64);
  assert.equal(r.notifications.inbox_ready, false);
  rm(home);
});

test('escrita preserva chaves desconhecidas e seções não enviadas; atualiza só a enviada', () => {
  const { env, home } = envWith({ futuro: { a: 1 }, editor: ['code'], notifications: { inbox_ready: false } });
  const s = readSettings(env);
  const r = writeSettings({ baseSha256: s.sha256, set: { web_integration: { enabled: true } } }, env);
  const disk = JSON.parse(fs.readFileSync(settingsPath(env), 'utf8'));
  assert.deepEqual(disk.futuro, { a: 1 });
  assert.deepEqual(disk.editor, ['code']);
  assert.deepEqual(disk.notifications, { inbox_ready: false });
  assert.deepEqual(disk.web_integration, { enabled: true });
  assert.equal(r.web_integration.enabled, true);
  rm(home);
});

test('editor: null remove a chave; argumentos com espaços são preservados', () => {
  const { env, home } = envWith({ editor: ['code'] });
  let s = readSettings(env);
  s = writeSettings({ baseSha256: s.sha256, set: { editor: ['C:\\Program Files\\Code\\Code.exe', '--flag com espaço'] } }, env);
  assert.deepEqual(readEditorSetting(env), ['C:\\Program Files\\Code\\Code.exe', '--flag com espaço']);
  s = writeSettings({ baseSha256: s.sha256, set: { editor: null } }, env);
  assert.equal('editor' in JSON.parse(fs.readFileSync(settingsPath(env), 'utf8')), false);
  assert.equal(s.editor, null);
  assert.equal(readEditorSetting(env), null);
  rm(home);
});

test('validação do editor (Windows: .cmd/.bat recusados; vazio/inválido)', () => {
  const { env, home } = envWith();
  const w = (editor) => code(() => writeSettings({ baseSha256: '', set: { editor } }, env, { platform: 'win32' }));
  assert.equal(w(['C:\\x\\code.cmd']), 'bad_settings');
  assert.equal(w(['run.BAT']), 'bad_settings');
  assert.equal(w([]), 'bad_settings');
  assert.equal(w('code'), 'bad_settings');
  assert.equal(w(['code', '']), 'bad_settings');
  assert.equal(code(() => writeSettings({ baseSha256: '', set: { editor: ['C:\\x\\Code.exe'] } }, env, { platform: 'win32' })), null);
  rm(home);
});

test('validação HTTPS em tool_urls e remoção explícita de override vazio', () => {
  const { env, home } = envWith();
  const bad = (tool_urls) => code(() => writeSettings({ baseSha256: '', set: { tool_urls } }, env));
  assert.equal(bad({ default: { gemini: 'http://x.example' } }), 'bad_settings');
  assert.equal(bad({ projects: { p: { gemini: 'javascript:1' } } }), 'bad_settings');
  assert.equal(bad({ x: 1 }), 'bad_settings');
  const ok = writeSettings({ baseSha256: '', set: { tool_urls: { default: { gemini: 'https://g.example/' }, projects: { p: {} } } } }, env);
  assert.deepEqual(ok.tool_urls.projects, {}); // override vazio removido
  assert.deepEqual(ok.tool_urls.default, { gemini: 'https://g.example/' });
  rm(home);
});

test('notifications e web_integration: tipos e chaves', () => {
  const { env, home } = envWith();
  const bad = (set) => code(() => writeSettings({ baseSha256: '', set }, env));
  assert.equal(bad({ notifications: { sound: true } }), 'bad_settings');
  assert.equal(bad({ notifications: { inbox_ready: 'sim' } }), 'bad_settings');
  assert.equal(bad({ web_integration: { enabled: 1 } }), 'bad_settings');
  assert.equal(bad({ desconhecida: {} }), 'bad_settings');
  assert.equal(bad({}), 'bad_args');
  rm(home);
});

test('conflito de hash: 409 settings_changed com estado atual; nada gravado', () => {
  const { env, home } = envWith({ notifications: { inbox_ready: false } });
  const stale = readSettings(env).sha256;
  fs.writeFileSync(settingsPath(env), JSON.stringify({ notifications: { inbox_ready: true } }));
  let err;
  try { writeSettings({ baseSha256: stale, set: { web_integration: { enabled: true } } }, env); } catch (e) { err = e; }
  assert.equal(err.code, 'settings_changed');
  assert.equal(err.details.current.notifications.inbox_ready, true);
  assert.equal('web_integration' in JSON.parse(fs.readFileSync(settingsPath(env), 'utf8')), false);
  rm(home);
});

test('replaceSettingsFile valida tudo, mantém chaves desconhecidas e checa o hash', () => {
  const { env, home } = envWith({ x: 1 });
  const sha = readSettings(env).sha256;
  assert.equal(code(() => replaceSettingsFile('{ruim', { baseSha256: sha }, env)), 'bad_settings');
  assert.equal(code(() => replaceSettingsFile('{"editor":[]}', { baseSha256: sha }, env)), 'bad_settings');
  assert.equal(code(() => replaceSettingsFile('{"x":2}', { baseSha256: 'outro' }, env)), 'settings_changed');
  replaceSettingsFile('{"x":2,"notifications":{"inbox_ready":false}}', { baseSha256: sha }, env);
  assert.equal(JSON.parse(fs.readFileSync(settingsPath(env), 'utf8')).x, 2);
  rm(home);
});

test('lock global dedicado: caminho próprio e liberação após uso e após erro', () => {
  const { env, home } = envWith();
  assert.equal(path.basename(settingsLockFile(env)), '.settings.lock');
  withSettingsLock(() => assert.ok(fs.existsSync(settingsLockFile(env))), env);
  assert.equal(fs.existsSync(settingsLockFile(env)), false);
  assert.throws(() => withSettingsLock(() => { throw new Error('x'); }, env));
  assert.equal(fs.existsSync(settingsLockFile(env)), false);
  rm(home);
});
