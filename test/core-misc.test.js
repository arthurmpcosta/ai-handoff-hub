import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath, redactSecrets } from '../src/core/secrets-filter.js';
import { estimateTokens, tokenLevel } from '../src/core/tokens.js';
import { buildPack, savePack } from '../src/core/packer.js';
import { createTask, listTasks, switchTask, closeTask, loadTaskPipeline, readTask } from '../src/core/task.js';
import { loadPipeline, savePipeline, nextStageId, checkPipeline, loadPreset, savePreset } from '../src/core/pipeline.js';
import { loadProject, findProjectRoot } from '../src/core/project.js';
import { scaffoldProject, CLAUDE_MD_BEGIN } from '../src/core/scaffold.js';
import { registerProject, listProjects, touchProject } from '../src/core/registry.js';
import { writeContract, contractOutdated } from '../src/core/contract.js';
import { copyToClipboard } from '../src/core/clipboard.js';
import { makeProject, tmpDir, rm } from './helpers.js';

test('secrets-filter: caminhos secretos', () => {
  for (const p of ['.env', '.env.local', 'a/b/.env.production', 'k.pem', 'sub/id_rsa', 'x/server.key', 'node_modules/a/b.js', '.git/config', 'config/credentials.json', '.npmrc']) {
    assert.equal(isSecretPath(p), true, p);
  }
  for (const p of ['src/index.js', 'README.md', 'src/env.js', 'docs/keyboard.md']) assert.equal(isSecretPath(p), false, p);
});

test('secrets-filter: mascara tokens conhecidos', () => {
  const t = 'a ghp_' + 'A'.repeat(36) + ' b AKIA' + 'B'.repeat(16) + '\n-----BEGIN RSA PRIVATE KEY-----\nxx\n-----END RSA PRIVATE KEY-----';
  const r = redactSecrets(t);
  assert.equal(r.redactions, 3);
  assert.doesNotMatch(r.text, /ghp_|AKIA|PRIVATE KEY/);
});

test('tokens: faixas 79%, 80%, 100%, >100%, indisponível', () => {
  assert.equal(tokenLevel(79, 100).level, 'ok');
  assert.equal(tokenLevel(80, 100).level, 'warn');
  assert.equal(tokenLevel(100, 100).level, 'warn');
  assert.equal(tokenLevel(101, 100).level, 'over');
  assert.equal(tokenLevel(5, 0), null);
  assert.equal(tokenLevel(NaN, 10), null);
  assert.equal(tokenLevel(5, null).level, 'ok');
  assert.equal(estimateTokens('abcdefgh'), 2);
});

test('packer: respeita perfil, exclui segredos e testes, mascara tokens', () => {
  const root = makeProject({
    files: {
      'src/a.js': 'export const a = 1;',
      'src/a.test.js': 'teste',
      'src/.env': 'SEGREDO=1',
      'src/leak.js': 'const k = "ghp_' + 'Z'.repeat(36) + '";',
      'README.md': '# demo',
      'node_modules/x/i.js': 'x',
    },
  });
  const pack = buildPack(root);
  const names = pack.files.map((f) => f.path);
  assert.deepEqual(names, ['README.md', 'src/a.js', 'src/leak.js']);
  assert.doesNotMatch(pack.text, /SEGREDO|ghp_/);
  assert.equal(pack.redactions, 1);
  assert.match(pack.text, /Etapa: Prévia/);
  assert.match(pack.text, /project: demo/);
  assert.equal(pack.tool, 'gemini');
  assert.equal(pack.level.level, 'ok');
  assert.ok(fs.existsSync(savePack(root, pack)));
  rm(root);
});

test('packer: perfil inexistente é erro claro; --profile troca o perfil', () => {
  const root = makeProject({ files: { 'web/x.tsx': 'x', 'src/y.js': 'y' } });
  assert.throws(() => buildPack(root, { profile: 'nope' }), { code: 'bad_profile' });
  assert.deepEqual(buildPack(root, { profile: 'frontend' }).files.map((f) => f.path), ['web/x.tsx']);
  rm(root);
});

test('scaffold: cria estrutura, não sobrescreve, CLAUDE.md só com confirmação (D-024)', () => {
  const root = tmpDir();
  const r = scaffoldProject(root, { name: 'Meu App' });
  assert.equal(r.slug, 'meu-app');
  for (const f of ['project.json', 'pipeline.json', 'CONTRACT.md', 'STATE.md', 'DECISIONS.md', '.gitignore', 'templates/previa.md', 'templates/uiux.md']) {
    assert.ok(fs.existsSync(path.join(root, '.ai-pipeline', f)), f);
  }
  assert.equal(fs.existsSync(path.join(root, 'CLAUDE.md')), false);
  fs.writeFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'meu');
  const again = scaffoldProject(root, { claudeMd: true });
  assert.ok(again.skipped.includes('STATE.md'));
  assert.equal(fs.readFileSync(path.join(root, '.ai-pipeline/STATE.md'), 'utf8'), 'meu');
  assert.equal(again.claudeMd, 'added');
  assert.equal(scaffoldProject(root, { claudeMd: true }).claudeMd, 'present');
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8').split(CLAUDE_MD_BEGIN).length, 2);
  assert.equal(findProjectRoot(path.join(root, '.ai-pipeline', 'tasks')), root);
  rm(root);
});

test('scaffold: slug inválido e pipeline com perfil inexistente são recusados', () => {
  const root = tmpDir();
  assert.throws(() => scaffoldProject(root, { slug: 'Inválido!' }), { code: 'bad_slug' });
  const p = loadPreset('padrao-5-etapas');
  p.stages[0].context_profile = 'fantasma';
  assert.throws(() => scaffoldProject(root, { pipeline: p }), { code: 'invalid_pipeline' });
  rm(root);
});

test('tarefas: criar, focar uma por vez, encerrar, snapshot imune a edição da pipeline', () => {
  const root = makeProject();
  const t2 = createTask(root, { title: 'Segunda' });
  assert.equal(t2.id, 'T-002');
  assert.equal(loadProject(root).active_task, 'T-002');
  switchTask(root, 'T-001');
  assert.deepEqual(listTasks(root).map((t) => [t.id, t.active]), [['T-001', true], ['T-002', false]]);

  const p = loadPipeline(root);
  p.stages.splice(1, 1);
  const saved = savePipeline(root, p, loadProject(root));
  assert.equal(saved.version, 2);
  assert.equal(loadTaskPipeline(root, 'T-001').stages.length, 5);
  assert.equal(loadTaskPipeline(root, 'T-001').version, 1);
  assert.equal(createTask(root, { title: 'Terceira' }).data.pipeline_version, 2);

  closeTask(root, 'T-003');
  assert.equal(readTask(root, 'T-003').data.status, 'closed');
  assert.equal(loadProject(root).active_task, 'T-001');
  assert.throws(() => switchTask(root, 'T-099'), { code: 'no_task' });
  rm(root);
});

test('pipeline: salvar sem mudança não incrementa versão; ids duplicados são erro', () => {
  const root = makeProject();
  const p = loadPipeline(root);
  assert.equal(savePipeline(root, p).version, 1);
  p.stages[1].id = p.stages[0].id;
  assert.match(checkPipeline(p)[0], /duplicado/);
  assert.equal(nextStageId(loadPipeline(root), 'implementacao'), null);
  assert.throws(() => nextStageId(loadPipeline(root), 'previa', 'x'), { code: 'bad_next' });
  rm(root);
});

test('contrato: defasado quando a pipeline muda; regenerar corrige', () => {
  const root = makeProject();
  const p = loadPipeline(root);
  assert.equal(contractOutdated(loadProject(root), p), false);
  p.stages[0].label = 'Prévia 2';
  const saved = savePipeline(root, p);
  assert.equal(contractOutdated(loadProject(root), saved), true);
  const text = writeContract(root, saved);
  assert.match(text, /Prévia 2/);
  assert.match(text, /D-NEW/);
  assert.equal(contractOutdated(loadProject(root), saved), false);
  rm(root);
});

test('registry: cadastro, colisão de slug e ordem por último acesso', () => {
  const home = tmpDir();
  const env = { AIHUB_HOME: home };
  registerProject({ slug: 'a', name: 'A', path: '/x/a' }, env);
  registerProject({ slug: 'b', name: 'B', path: '/x/b' }, env);
  assert.throws(() => registerProject({ slug: 'a', name: 'A', path: '/outro' }, env), { code: 'slug_collision' });
  touchProject('a', env);
  assert.equal(listProjects(env)[0].slug, 'a');
  savePreset('meu', loadPreset('padrao-5-etapas'), env);
  assert.equal(loadPreset('meu', env).version, 1);
  rm(home);
});

test('clipboard: AIHUB_CLIPBOARD_FILE preserva UTF-8', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'clip.txt');
  copyToClipboard('açaí → ✓', { AIHUB_CLIPBOARD_FILE: file });
  assert.equal(fs.readFileSync(file, 'utf8'), 'açaí → ✓');
  rm(dir);
});
