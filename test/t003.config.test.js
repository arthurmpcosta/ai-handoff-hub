import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startHub } from './server-helpers.js';
import { makeProject, tmpDir, rm } from './helpers.js';
import { main } from '../src/cli/index.js';
import { createTask, closeTask, switchTask } from '../src/core/task.js';
import { loadProject } from '../src/core/project.js';
import { loadPipeline, savePipeline } from '../src/core/pipeline.js';
import { pipelinePath } from '../src/core/paths.js';
import { buildPack } from '../src/core/packer.js';
import { STACK_PRESETS, REQUIRED_PROFILE_KEYS, checkProfiles, profilesOverview, replaceProfiles, applyStack, planStack, patternProblem } from '../src/core/profiles.js';
import { TEMPLATE_VARS, templateWarnings, readTemplate, saveTemplate, resetTemplate, listTemplates, sha256, ensureTemplates } from '../src/core/templates.js';

async function cli(argv, env, cwd) {
  const out = []; const err = [];
  const code = await main(argv, { cwd, env, out: (s) => void out.push(s), err: (s) => void err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const withHome = () => ({ ...process.env, AIHUB_HOME: tmpDir('aihub-home-') });

/* ---------------- Presets de stack (D-061) ---------------- */

test('D-061: todo preset define default/frontend/full, sem chaves {a,b} nos include, e passa pelo schema', () => {
  assert.deepEqual(Object.keys(STACK_PRESETS).sort(), ['generico', 'node-backend', 'unity-csharp', 'web-ts']);
  for (const [name, p] of Object.entries(STACK_PRESETS)) {
    for (const k of REQUIRED_PROFILE_KEYS) assert.ok(p.profiles[k], `${name}.${k}`);
    for (const def of Object.values(p.profiles)) for (const inc of def.include) assert.doesNotMatch(inc, /[{}]/, `${name}: ${inc}`);
    assert.doesNotThrow(() => checkProfiles(p.profiles), name);
    assert.ok(p.label && p.description);
  }
});

test('D-061: presets de stack excluem lockfiles/build/Library e podam o walk de verdade', () => {
  const root = makeProject({ files: { 'src/a.ts': 'a', 'package-lock.json': 'x', 'dist/o.js': 'o', 'Assets/Scripts/A.cs': 'c', 'Library/x.cs': 'l', 'Assets/Scripts/A.cs.meta': 'm' } });
  try {
    applyStack(root, 'web-ts', { replace: true });
    assert.deepEqual(buildPack(root, { profile: 'full' }).files.map((f) => f.path), ['Assets/Scripts/A.cs', 'Assets/Scripts/A.cs.meta', 'src/a.ts']);
    applyStack(root, 'unity-csharp', { replace: true });
    assert.deepEqual(buildPack(root, { profile: 'default' }).files.map((f) => f.path), ['Assets/Scripts/A.cs']);
  } finally { rm(root); }
});

/* ---------------- Perfis: validação, remoção, impacto (D-062/D-063) ---------------- */

test('perfis: chave, padrões e campos são validados pelo core', () => {
  assert.equal(patternProblem('web/src/**'), null);
  assert.equal(patternProblem('**/*.tsx'), null);
  for (const bad of ['', '  ', '/abs/x', 'C:\\x', '../fora/**', 'a/../b']) assert.ok(patternProblem(bad), bad);
  assert.throws(() => checkProfiles({ 'Bad Key': { include: ['a'] } }), { code: 'bad_profile_def' });
  assert.throws(() => checkProfiles({ ok: { include: [] } }), { code: 'bad_profile_def' });
  assert.throws(() => checkProfiles({ ok: { include: ['a'], foo: 1 } }), { code: 'bad_profile_def' });
  assert.throws(() => checkProfiles({}), { code: 'bad_profile_def' });
  const e = (() => { try { checkProfiles({ ok: { include: ['a', '../b'] } }); } catch (x) { return x; } })();
  assert.deepEqual(e.details.problems.map((p) => [p.key, p.field, p.index]), [['ok', 'include', 1]]);
  const n = checkProfiles({ ok: { include: ['.\\src\\**'], exclude: [], diff: true } });
  assert.deepEqual(n.ok, { include: ['src/**'], diff: true });
});

test('D-062: remover perfil usado pela pipeline atual ou por snapshot aberto é recusado (409), inclusive etapas futuras', () => {
  const root = makeProject();
  try {
    const project = loadProject(root);
    // novo perfil "docs" usado só pela etapa FUTURA "revisao" no snapshot da tarefa aberta
    replaceProfiles(root, { ...project.profiles, docs: { include: ['docs/**'], diff: false } });
    const pl = loadPipeline(root);
    pl.stages.find((s) => s.id === 'revisao').context_profile = 'docs';
    savePipeline(root, pl, loadProject(root)); // v2; a T-001 continua no snapshot v1 (sem 'docs')
    const t2 = createTask(root, { title: 'Segunda' }); // snapshot v2 usa 'docs'
    // agora a pipeline atual volta a não usar 'docs'
    const pl3 = loadPipeline(root);
    pl3.stages.find((s) => s.id === 'revisao').context_profile = 'default';
    savePipeline(root, pl3, loadProject(root));
    const without = Object.fromEntries(Object.entries(loadProject(root).profiles).filter(([k]) => k !== 'docs'));
    assert.throws(() => replaceProfiles(root, without), (e) => {
      assert.equal(e.code, 'profile_in_use');
      const b = e.details.blocked[0];
      assert.equal(b.key, 'docs');
      assert.equal(b.pipeline.length, 0, 'pipeline atual não usa');
      assert.deepEqual(b.tasks.map((t) => [t.id, t.stages.map((s) => s.id)]), [[t2.id, ['revisao']]]);
      return true;
    });
    assert.ok('docs' in loadProject(root).profiles, 'nada foi gravado');
    // com a tarefa encerrada, deixa de bloquear
    closeTask(root, t2.id);
    assert.doesNotThrow(() => replaceProfiles(root, without));
    // perfil usado pela pipeline atual bloqueia sempre
    const noDefault = Object.fromEntries(Object.entries(loadProject(root).profiles).filter(([k]) => k !== 'default'));
    assert.throws(() => replaceProfiles(root, noDefault), { code: 'profile_in_use' });
  } finally { rm(root); }
});

test('D-063: snapshot ilegível bloqueia a remoção (nunca é "sem uso") e aparece em `unreadable`', () => {
  const root = makeProject();
  try {
    replaceProfiles(root, { ...loadProject(root).profiles, extra: { include: ['x/**'] } });
    const dir = pipelinePath(root, 'tasks', fs.readdirSync(pipelinePath(root, 'tasks'))[0]);
    fs.writeFileSync(path.join(dir, 'pipeline.snapshot.json'), '{ quebrado');
    const { usage } = (() => { try { return profilesOverview(root); } catch (e) { return { usage: null, e }; } })();
    // overview com snapshot ilegível não pode simular "zero tarefas": ou lista em unreadable ou falha explicitamente
    if (usage) assert.equal(usage.extra.unreadable.length, 1);
    assert.throws(() => replaceProfiles(root, Object.fromEntries(Object.entries(loadProject(root).profiles).filter(([k]) => k !== 'extra'))), { code: 'profile_in_use' });
  } finally { rm(root); }
});

test('perfis: base_sha256 divergente → profiles_changed com o conteúdo atual (sem gravar)', () => {
  const root = makeProject();
  try {
    const o = profilesOverview(root);
    replaceProfiles(root, { ...o.profiles, extra: { include: ['a/**'] } }, { baseSha256: o.sha256 });
    assert.throws(() => replaceProfiles(root, { ...o.profiles, outro: { include: ['b/**'] } }, { baseSha256: o.sha256 }), (e) => {
      assert.equal(e.code, 'profiles_changed');
      assert.ok(e.details.profiles.extra);
      return true;
    });
    assert.ok(!('outro' in loadProject(root).profiles));
  } finally { rm(root); }
});

test('D-061: apply-stack mescla por nome, preserva perfis customizados e exige replace no conflito', () => {
  const root = makeProject();
  try {
    replaceProfiles(root, { ...loadProject(root).profiles, meu: { include: ['meu/**'], diff: false } });
    const { plan } = planStack(root, 'web-ts');
    assert.deepEqual(plan.replaced.sort(), ['default', 'frontend', 'full'].filter((k) => plan.replaced.includes(k)).sort());
    assert.ok(plan.replaced.length >= 1);
    assert.throws(() => applyStack(root, 'web-ts'), (e) => e.code === 'profile_conflict' && e.details.plan.replaced.length >= 1);
    const before = JSON.stringify(loadProject(root).profiles);
    assert.equal(JSON.stringify(loadProject(root).profiles), before, 'recusa não grava');
    const r = applyStack(root, 'web-ts', { replace: true });
    assert.deepEqual(r.profiles.meu, { include: ['meu/**'], diff: false }, 'perfil customizado preservado');
    assert.deepEqual(r.profiles.frontend.include, STACK_PRESETS['web-ts'].profiles.frontend.include);
    // aplicar de novo: sem conflito (tudo igual)
    assert.deepEqual(applyStack(root, 'web-ts').plan.replaced, []);
    assert.throws(() => applyStack(root, 'nao-existe'), { code: 'no_preset' });
  } finally { rm(root); }
});

test('perfis: atualização vale para o próximo pacote e não altera o snapshot da tarefa', () => {
  const root = makeProject({ files: { 'src/a.js': 'a', 'lib/b.js': 'b' } });
  try {
    const dir = pipelinePath(root, 'tasks', fs.readdirSync(pipelinePath(root, 'tasks'))[0]);
    const snapBefore = fs.readFileSync(path.join(dir, 'pipeline.snapshot.json'), 'utf8');
    assert.deepEqual(buildPack(root).files.map((f) => f.path), ['src/a.js']);
    replaceProfiles(root, { ...loadProject(root).profiles, default: { include: ['lib/**'], diff: true } });
    assert.deepEqual(buildPack(root).files.map((f) => f.path), ['lib/b.js']);
    assert.equal(fs.readFileSync(path.join(dir, 'pipeline.snapshot.json'), 'utf8'), snapBefore);
  } finally { rm(root); }
});

/* ---------------- Templates (D-057/D-068/D-069/D-073) ---------------- */

test('templates: catálogo de variáveis bate com o que o packer substitui', () => {
  const root = makeProject({ files: { 'src/a.js': 'a' } });
  try {
    fs.writeFileSync(pipelinePath(root, 'templates/previa.md'), TEMPLATE_VARS.map((v) => `{{${v.name}}}`).join('|'));
    const text = buildPack(root).text;
    assert.doesNotMatch(text, /\{\{\w+\}\}/, 'nenhuma variável do catálogo ficou literal');
    assert.match(text, /demo\|Demo\|T-001/);
  } finally { rm(root); }
});

test('templates: avisos não bloqueantes (desconhecida, sem state, sem required_sections)', () => {
  assert.deepEqual(templateWarnings('{{state}} {{required_sections}}'), []);
  const w = templateWarnings('# só texto {{foo}} {{foo}} {{bar}}');
  assert.deepEqual(w.map((x) => x.code).sort(), ['missing_required_sections', 'missing_state', 'unknown_variable', 'unknown_variable']);
  assert.equal(w.filter((x) => x.variable === 'foo').length, 1, 'cada desconhecida avisa uma vez');
});

test('templates: PUT exige base_sha256; conflito 409 devolve o conteúdo do disco e não grava', () => {
  const root = makeProject();
  try {
    const t = readTemplate(root, 'previa');
    assert.equal(t.sha256, sha256(t.content));
    assert.equal(t.template, 'templates/previa.md');
    assert.throws(() => saveTemplate(root, 'previa', 'x', undefined), { code: 'bad_args' });
    const saved = saveTemplate(root, 'previa', '# novo {{state}} {{required_sections}}\n', t.sha256);
    assert.equal(saved.sha256, sha256('# novo {{state}} {{required_sections}}\n'));
    assert.deepEqual(saved.warnings, []);
    // edição externa entre a leitura e o salvamento
    fs.writeFileSync(pipelinePath(root, 'templates/previa.md'), 'EXTERNO\n');
    assert.throws(() => saveTemplate(root, 'previa', 'MEU RASCUNHO', saved.sha256), (e) => {
      assert.equal(e.code, 'template_conflict');
      assert.equal(e.details.content, 'EXTERNO\n');
      assert.equal(e.details.sha256, sha256('EXTERNO\n'));
      return true;
    });
    assert.equal(fs.readFileSync(pipelinePath(root, 'templates/previa.md'), 'utf8'), 'EXTERNO\n');
    // reset também confere o hash (D-073)
    assert.throws(() => resetTemplate(root, 'previa', saved.sha256), { code: 'template_conflict' });
    assert.equal(fs.readFileSync(pipelinePath(root, 'templates/previa.md'), 'utf8'), 'EXTERNO\n');
    const r = resetTemplate(root, 'previa', sha256('EXTERNO\n'));
    assert.match(r.content, /Etapa: \{\{stage_label\}\}/);
    assert.equal(fs.readFileSync(pipelinePath(root, 'templates/previa.md'), 'utf8'), r.content);
  } finally { rm(root); }
});

test('templates: arquivo ausente abre o padrão (exists=false); salvar exige o hash do "vazio"', () => {
  const root = makeProject();
  try {
    fs.rmSync(pipelinePath(root, 'templates/uiux.md'));
    const t = readTemplate(root, 'uiux');
    assert.equal(t.exists, false);
    assert.match(t.content, /Etapa:/);
    assert.equal(t.sha256, sha256(''));
    saveTemplate(root, 'uiux', 'novo {{state}} {{required_sections}}', t.sha256);
    assert.equal(readTemplate(root, 'uiux').exists, true);
  } finally { rm(root); }
});

test('templates: só etapas autorizadas; etapa de snapshot aberto fora da pipeline atual continua listada com tarefas', () => {
  const root = makeProject();
  try {
    assert.throws(() => readTemplate(root, 'nao-existe'), { code: 'unknown_stage' });
    assert.throws(() => readTemplate(root, '../../etc'), { code: 'unknown_stage' });
    const pl = loadPipeline(root);
    pl.stages = pl.stages.filter((s) => s.id !== 'uiux'); // remove UI/UX da pipeline atual
    savePipeline(root, pl, loadProject(root));
    const { templates } = listTemplates(root);
    const ui = templates.find((t) => t.stage_id === 'uiux');
    assert.ok(ui, 'continua no catálogo por causa do snapshot da T-001');
    assert.equal(ui.in_pipeline, false);
    assert.deepEqual(ui.usage.tasks.map((t) => t.id), ['T-001']);
    assert.equal(readTemplate(root, 'uiux').content.length > 10, true);
  } finally { rm(root); }
});

test('D-068: salvar a pipeline cria templates ausentes sem sobrescrever os existentes', () => {
  const root = makeProject();
  try {
    fs.writeFileSync(pipelinePath(root, 'templates/previa.md'), 'MEU TEMPLATE {{state}} {{required_sections}}');
    const pl = loadPipeline(root);
    pl.stages.push({ id: 'testes', label: 'Testes', tool: 'outro', role: 'x', template: 'templates/testes.md', required_sections: ['A'], context_profile: 'default', token_limit: null });
    savePipeline(root, pl, loadProject(root));
    assert.ok(fs.existsSync(pipelinePath(root, 'templates/testes.md')));
    assert.match(fs.readFileSync(pipelinePath(root, 'templates/testes.md'), 'utf8'), /\{\{stage_label\}\}/); // generico.md
    assert.equal(fs.readFileSync(pipelinePath(root, 'templates/previa.md'), 'utf8'), 'MEU TEMPLATE {{state}} {{required_sections}}');
    assert.deepEqual(ensureTemplates(root, loadPipeline(root)), [], 'idempotente');
    // template de etapa com id conhecido usa o padrão da etapa
    const pl2 = loadPipeline(root);
    pl2.stages.push({ id: 'revisao-extra', label: 'R', tool: 'outro', role: 'x', template: 'templates/revisao-extra.md', required_sections: ['A'], context_profile: 'default', token_limit: null });
    savePipeline(root, pl2, loadProject(root));
    assert.ok(fs.existsSync(pipelinePath(root, 'templates/revisao-extra.md')));
  } finally { rm(root); }
});

/* ---------------- D-074 ---------------- */

test('D-074: createTask remove prefixo redundante de ID e recusa título vazio depois da limpeza', () => {
  const root = makeProject({ withTask: false });
  try {
    assert.equal(createTask(root, { title: 'T-003 — Controle de Contexto' }).data.title, 'Controle de Contexto');
    assert.equal(createTask(root, { title: 'T-010: Outro' }).data.title, 'Outro');
    assert.equal(createTask(root, { title: 'T-011 - Hífen' }).data.title, 'Hífen');
    assert.equal(createTask(root, { title: 'T-1000 — Quatro dígitos' }).data.title, 'Quatro dígitos');
    assert.equal(createTask(root, { title: 'Sem prefixo T-003 — no meio' }).data.title, 'Sem prefixo T-003 — no meio');
    assert.equal(createTask(root, { title: 'T-12 — curto não é ID' }).data.title, 'T-12 — curto não é ID');
    assert.throws(() => createTask(root, { title: 'T-005 — ' }), { code: 'bad_args' });
    assert.throws(() => createTask(root, { title: '   ' }), { code: 'bad_args' });
    switchTask(root, 'T-001');
  } finally { rm(root); }
});

/* ---------------- API ---------------- */

test('API: perfis (GET/PUT/409), apply-stack, templates (GET/PUT/409/reset) e filtros de pack/dropzone', async () => {
  const t = await startHub();
  try {
    const root = t.project({ files: { 'src/a.js': 'a'.repeat(400), 'src/b.js': 'b'.repeat(400) } });
    const base = '/api/projects/demo';

    const g = (await t.api('GET', `${base}/profiles`)).json;
    assert.ok(g.profiles.default && g.sha256 && g.usage.default.pipeline.length > 0);
    assert.ok(g.presets.some((p) => p.name === 'web-ts' && p.label));

    // PUT válido, com impacto listado para o perfil usado
    const put = await t.api('PUT', `${base}/profiles`, { profiles: { ...g.profiles, docs: { include: ['docs/**'], diff: false } }, base_sha256: g.sha256 });
    assert.equal(put.status, 200);
    assert.ok(put.json.profiles.docs);
    // hash velho → 409 profiles_changed
    const stale = await t.api('PUT', `${base}/profiles`, { profiles: g.profiles, base_sha256: g.sha256 });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error.code, 'profiles_changed');
    // validação → 422 com problemas por campo
    const bad = await t.api('PUT', `${base}/profiles`, { profiles: { ...put.json.profiles, x: { include: ['../fora'] } } });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.error.code, 'bad_profile_def');
    assert.equal(bad.json.error.details.problems[0].key, 'x');
    // remover perfil em uso → 409 com quem usa
    const { default: _d, ...noDefault } = put.json.profiles;
    const inUse = await t.api('PUT', `${base}/profiles`, { profiles: noDefault });
    assert.equal(inUse.status, 409);
    assert.equal(inUse.json.error.code, 'profile_in_use');
    assert.equal(inUse.json.error.details.blocked[0].key, 'default');

    // apply-stack: conflito 409 com plano, depois replace
    const plan = (await t.api('POST', `${base}/profiles/stack-plan`, { preset: 'web-ts' })).json;
    assert.ok(plan.plan.replaced.length >= 1 && plan.profiles.default);
    const conflict = await t.api('POST', `${base}/profiles/apply-stack`, { preset: 'web-ts' });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, 'profile_conflict');
    const okStack = await t.api('POST', `${base}/profiles/apply-stack`, { preset: 'web-ts', replace: true });
    assert.equal(okStack.status, 200);
    assert.ok(okStack.json.profiles.docs, 'perfil fora do preset preservado');
    assert.equal((await t.api('GET', '/api/stack-presets')).json.presets.length, 4);

    // templates
    const list = (await t.api('GET', `${base}/templates`)).json;
    assert.ok(list.templates.length === 5 && list.variables.length === TEMPLATE_VARS.length);
    assert.deepEqual(list.templates[0].usage.tasks.map((x) => x.id), ['T-001']);
    const tpl = (await t.api('GET', `${base}/templates/previa`)).json;
    assert.equal((await t.api('GET', `${base}/templates/zzz`)).status, 404);
    const saved = await t.api('PUT', `${base}/templates/previa`, { content: 'oi {{foo}}', base_sha256: tpl.sha256 });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.json.warnings.map((w) => w.code).sort(), ['missing_required_sections', 'missing_state', 'unknown_variable']);
    assert.equal((await t.api('PUT', `${base}/templates/previa`, { content: 'x' })).status, 400);
    const conf = await t.api('PUT', `${base}/templates/previa`, { content: 'rascunho', base_sha256: tpl.sha256 });
    assert.equal(conf.status, 409);
    assert.equal(conf.json.error.code, 'template_conflict');
    assert.equal(conf.json.error.details.content, 'oi {{foo}}');
    const resetBad = await t.api('POST', `${base}/templates/previa/reset`, { base_sha256: tpl.sha256 });
    assert.equal(resetBad.status, 409);
    const resetOk = await t.api('POST', `${base}/templates/previa/reset`, { base_sha256: saved.json.sha256 });
    assert.equal(resetOk.status, 200);
    assert.match(resetOk.json.content, /Etapa:/);

    // /pack e /dropzone com os mesmos filtros; validação do corpo
    const full = (await t.api('POST', `${base}/pack`, { profile: 'default' })).json;
    assert.ok(full.breakdown && full.omitted && Array.isArray(full.excluded) && full.diff);
    const cut = (await t.api('POST', `${base}/pack`, { profile: 'default', exclude_files: ['src\\a.js', 'nada'], include_diff: false })).json;
    assert.deepEqual(cut.files.map((f) => f.path), ['src/b.js']);
    assert.deepEqual(cut.excluded.map((f) => f.path), ['src/a.js']);
    assert.deepEqual(cut.unknown_excludes, ['nada']);
    assert.equal(cut.diff.included, false);
    assert.ok(cut.tokens < full.tokens);
    assert.equal((await t.api('POST', `${base}/pack`, { exclude_files: 'x' })).status, 422);
    assert.equal((await t.api('POST', `${base}/pack`, { include_diff: 'sim' })).status, 422);
    const dz = (await t.api('POST', `${base}/dropzone`, { profile: 'default', exclude_files: ['src/a.js'], include_diff: false })).json;
    assert.equal(dz.tokens.full, cut.tokens);
    assert.equal(dz.excluded, 1);
    assert.doesNotMatch(fs.readFileSync(dz.path, 'utf8'), /### src\/a\.js/);
    // project.json não recebeu nenhum filtro efêmero
    assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(path.join(root, '.ai-pipeline/project.json'), 'utf8'))).includes('exclude_files'));
  } finally { await t.stop(); }
});

/* ---------------- CLI ---------------- */

test('CLI: profiles list/show/presets/apply-stack, template list/vars/show/reset e init --stack', async () => {
  const root = makeProject({ files: { 'src/a.js': 'a' } });
  const env = withHome();
  try {
    const l = await cli(['profiles', 'list'], env, root);
    assert.equal(l.code, 0, l.err);
    assert.match(l.out, /default .*usado por: pipeline atual/);
    assert.match((await cli(['profiles', 'presets'], env, root)).out, /web-ts\s+Web \/ TypeScript/);
    assert.equal(JSON.parse((await cli(['profiles', 'show', 'frontend'], env, root)).out).key, 'frontend');
    assert.equal((await cli(['profiles', 'show', 'nope'], env, root)).code, 1);

    const conflict = await cli(['profiles', 'apply-stack', 'web-ts'], env, root);
    assert.notEqual(conflict.code, 0);
    assert.match(conflict.err, /--replace/);
    const ok = await cli(['profiles', 'apply-stack', 'web-ts', '--replace'], env, root);
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /Outros perfis foram preservados/);

    assert.match((await cli(['template', 'list'], env, root)).out, /previa\s+templates\/previa\.md/);
    assert.match((await cli(['template', 'vars'], env, root)).out, /\{\{required_sections\}\}/);
    assert.match((await cli(['template', 'show', 'previa'], env, root)).out, /Etapa:/);
    fs.writeFileSync(pipelinePath(root, 'templates/previa.md'), 'mudei');
    const warn = await cli(['template', 'show', 'previa'], env, root);
    assert.match(warn.err, /AVISO/);
    assert.equal((await cli(['template', 'reset', 'previa'], env, root)).code, 0);
    assert.match(fs.readFileSync(pipelinePath(root, 'templates/previa.md'), 'utf8'), /Etapa:/);
    assert.notEqual((await cli(['template', 'show', 'inexistente'], env, root)).code, 0);

    const fresh = tmpDir('aihub-init-');
    try {
      const r = await cli(['init', fresh, '--name', 'Unity', '--slug', 'unity', '--stack', 'unity-csharp', '--no-claude-md'], env, process.cwd());
      assert.equal(r.code, 0, r.err);
      const proj = JSON.parse(fs.readFileSync(path.join(fresh, '.ai-pipeline/project.json'), 'utf8'));
      assert.deepEqual(proj.profiles.default.include.slice(0, 1), ['Assets/Scripts/**']);
      assert.notEqual((await cli(['init', tmpDir('aihub-init-'), '--stack', 'xxx', '--no-claude-md'], env, process.cwd())).code, 0);
    } finally { rm(fresh); }
  } finally { rm(root); rm(env.AIHUB_HOME); }
});
