import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpDir, rm } from './helpers.js';
import { main } from '../src/cli/index.js';
import { settingsPath } from '../src/core/settings.js';

async function cli(args, env) {
  const out = [];
  const err = [];
  const code = await main(args, { cwd: process.cwd(), env, out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const mk = (settings) => {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home };
  if (settings !== undefined) fs.writeFileSync(settingsPath(env), settings);
  return { env, home };
};
// "editor" falso: um script node que reescreve o arquivo recebido
const fakeEditor = (home, body) => {
  const js = `${home}/ed.js`;
  fs.writeFileSync(js, `const fs=require('fs');const f=process.argv[2];${body}`);
  return `node "${js}"`;
};

test('settings path / show / show --json', async () => {
  const { env, home } = mk(JSON.stringify({ editor: ['code'], notifications: { inbox_ready: false } }));
  assert.equal((await cli(['settings', 'path'], env)).out, settingsPath(env));
  const s = await cli(['settings', 'show'], env);
  assert.equal(s.code, 0);
  assert.match(s.out, /inbox_ready=false/);
  const j = JSON.parse((await cli(['settings', 'show', '--json'], env)).out);
  assert.deepEqual(j.editor, ['code']);
  assert.equal(j.sha256.length, 64);
  rm(home);
});

test('settings show com JSON inválido avisa sem falhar', async () => {
  const { env, home } = mk('{ruim');
  const s = await cli(['settings', 'show'], env);
  assert.equal(s.code, 0);
  assert.match(s.out, /ATENÇÃO/);
  rm(home);
});

test('settings edit: grava edição válida, rejeita inválida e detecta conflito', async () => {
  const { env, home } = mk(JSON.stringify({ x: 1 }));
  env.VISUAL = fakeEditor(home, `fs.writeFileSync(f, JSON.stringify({x:1,web_integration:{enabled:true}}));`);
  assert.equal((await cli(['settings', 'edit'], env)).code, 0);
  assert.equal(JSON.parse(fs.readFileSync(settingsPath(env), 'utf8')).web_integration.enabled, true);

  env.VISUAL = fakeEditor(home, `fs.writeFileSync(f, '{"editor":[]}');`);
  const bad = await cli(['settings', 'edit'], env);
  assert.equal(bad.code, 1);
  assert.equal(JSON.parse(fs.readFileSync(settingsPath(env), 'utf8')).editor, undefined);

  env.VISUAL = fakeEditor(home, `fs.writeFileSync(${JSON.stringify(settingsPath(env))}, '{"outro":true}'); fs.writeFileSync(f, '{"x":9}');`);
  const conflict = await cli(['settings', 'edit'], env);
  assert.equal(conflict.code, 1);
  assert.match(conflict.err, /mudou/);
  assert.equal(JSON.parse(fs.readFileSync(settingsPath(env), 'utf8')).outro, true);
  rm(home);
});

test('settings edit com JSON inválido no disco abre o conteúdo bruto (sem trocar por defaults)', async () => {
  const { env, home } = mk('{ruim');
  env.VISUAL = fakeEditor(home, `if (fs.readFileSync(f,'utf8') !== '{ruim') process.exit(3); fs.writeFileSync(f, '{"x":1}');`);
  assert.equal((await cli(['settings', 'edit'], env)).code, 0);
  assert.equal(fs.readFileSync(settingsPath(env), 'utf8').includes('"x": 1'), true);
  rm(home);
});
