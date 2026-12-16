import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeProject, tmpDir, rm } from './helpers.js';
import { main } from '../src/cli/index.js';
import { readToolUrls, resolveToolUrl, validToolUrl, settingsPath } from '../src/core/settings.js';
import { readEditorSetting, openUrl } from '../src/core/open-in.js';
import { buildWorkspace } from '../src/server/workspace.js';

function envWith(settings) {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_CLIPBOARD_FILE: path.join(home, 'clip.txt') };
  if (settings !== undefined) fs.writeFileSync(settingsPath(env), typeof settings === 'string' ? settings : JSON.stringify(settings));
  return { env, home };
}

test('precedência projeto > global > null', () => {
  const { env, home } = envWith({ tool_urls: { default: { gemini: 'https://g.example/def' }, projects: { demo: { gemini: 'https://g.example/demo' } } } });
  assert.equal(resolveToolUrl('demo', 'gemini', env), 'https://g.example/demo');
  assert.equal(resolveToolUrl('outro', 'gemini', env), 'https://g.example/def');
  assert.equal(resolveToolUrl('demo', 'chatgpt', env), null);
  rm(home);
});

test('slug "default" não colide com o padrão global', () => {
  const { env, home } = envWith({ tool_urls: { default: { gemini: 'https://a.example/' }, projects: { default: { gemini: 'https://b.example/' } } } });
  assert.equal(resolveToolUrl('default', 'gemini', env), 'https://b.example/');
  assert.equal(resolveToolUrl('x', 'gemini', env), 'https://a.example/');
  rm(home);
});

test('validação isolada por chave e rejeição de protocolos', () => {
  const { env, home } = envWith({ editor: ['code'], tool_urls: { default: { gemini: 'http://x.example', chatgpt: 'javascript:alert(1)', 'claude-web': 'https://c.example/p' }, projects: { demo: 'x' } } });
  const t = readToolUrls(env);
  assert.deepEqual(t.default, { 'claude-web': 'https://c.example/p' });
  assert.equal(t.warnings.length, 3);
  assert.deepEqual(readEditorSetting(env), ['code']); // compatibilidade com editor
  for (const bad of ['file:///c:/x', 'ftp://x', 'https://u:p@x.example', '', 42, 'não é url']) assert.equal(validToolUrl(bad), null);
  rm(home);
});

test('JSON inválido não quebra: sem URLs e com aviso', () => {
  const { env, home } = envWith('{ruim');
  assert.equal(resolveToolUrl('demo', 'gemini', env), null);
  assert.equal(readToolUrls(env).warnings.length, 1);
  rm(home);
});

test('openUrl: sem shell (rundll32 no Windows), rejeita não-https', async () => {
  const calls = [];
  const launch = async (cmd, args, o) => calls.push({ cmd, args, o });
  await openUrl('https://g.example/a b', { platform: 'win32', launch });
  assert.equal(calls[0].cmd, 'rundll32.exe');
  assert.equal(calls[0].o.windowsHide, false);
  assert.notEqual(calls[0].o.shell, true);
  await assert.rejects(openUrl('http://x.example', { launch }), /https/);
  await assert.rejects(openUrl('https://x.example', { launch: async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } }), /navegador/);
});

function ctxFor(root, env) {
  const out = []; const err = []; const opened = [];
  return { ctx: { cwd: root, env, out: (s) => out.push(s), err: (s) => err.push(s), openUrl: async (u) => opened.push(u) }, out, err, opened };
}

test('pack --open abre a URL configurada, sem alterar o clipboard além do pacote', async () => {
  const root = makeProject({ startStage: 'previa' });
  const { env, home } = envWith({ tool_urls: { default: { gemini: 'https://gemini.example/gem' } } });
  const { ctx, err, opened } = ctxFor(root, env);
  await main(['pack', '--open'], ctx);
  assert.deepEqual(opened, ['https://gemini.example/gem']);
  assert.equal(err.length, 0);
  assert.ok(fs.readFileSync(env.AIHUB_CLIPBOARD_FILE, 'utf8').length > 100); // pacote copiado, não a URL
  rm(root); rm(home);
});

test('pack --open sem URL: avisa e não abre', async () => {
  const root = makeProject({ startStage: 'previa' });
  const { env, home } = envWith();
  const { ctx, err, opened } = ctxFor(root, env);
  await main(['pack', '--open'], ctx);
  assert.equal(opened.length, 0);
  assert.match(err.join('\n'), /nenhuma URL configurada/);
  rm(root); rm(home);
});

test('buildWorkspace expõe stage_tool_url resolvida e settings_path; muda com a ferramenta da etapa', () => {
  const root = makeProject({ startStage: 'previa' });
  const { env, home } = envWith({ tool_urls: { default: { gemini: 'https://gemini.example/g', 'claude-web': 'https://claude.example/p' } } });
  const ws = buildWorkspace(root, { env });
  assert.equal(ws.stage.tool, 'gemini');
  assert.equal(ws.stage_tool_url, 'https://gemini.example/g');
  assert.equal(ws.settings_path, settingsPath(env));
  const ws2 = buildWorkspace(makeProject({ startStage: 'analise' }), { env });
  assert.equal(ws2.stage_tool_url, ws2.stage.tool === 'claude-web' ? 'https://claude.example/p' : null);
  rm(root); rm(home);
});
