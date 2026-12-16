import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { startHub } from './server-helpers.js';
import { tmpDir, rm, handoff } from './helpers.js';
import { markRunning } from '../src/core/run.js';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });

/* ---------------------------------- segurança ---------------------------------- */

test('segurança: Host fora de localhost, Origin alheia e corpo não-JSON são recusados', async () => {
  const t = await startHub();
  try {
    assert.equal((await t.api('GET', '/api/health')).json.service, 'ai-handoff-hub');

    const evilHost = await new Promise((resolve) => {
      http.get({ host: '127.0.0.1', port: t.hub.port, path: '/api/health', headers: { Host: 'evil.example:80' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
    });
    assert.equal(evilHost, 403);

    const evilOrigin = await t.api('POST', '/api/terminal', { slug: 'a', path: '/x' }, { origin: 'http://evil.example' });
    assert.equal(evilOrigin.status, 403);
    assert.equal(evilOrigin.json.error.code, 'bad_origin');
    const sameOrigin = await t.api('POST', '/api/terminal', { slug: 'a', path: '/x' }, { origin: t.base });
    assert.equal(sameOrigin.status, 200);

    const res = await fetch(`${t.base}/api/terminal`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' });
    assert.equal(res.status, 415);
    const bad = await fetch(`${t.base}/api/terminal`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
    assert.equal(bad.status, 400);
    assert.equal((await t.api('GET', '/api/nada')).status, 404);
    assert.equal((await t.api('DELETE', '/api/projects')).status, 405);
    assert.equal(t.hub.server.address().address, '127.0.0.1');
  } finally {
    await t.stop();
  }
});

/* ---------------------------------- projetos ---------------------------------- */

test('projetos: registrar sem .ai-pipeline pede o Wizard; validar caminho; criar; listar; abrir', async () => {
  const t = await startHub();
  const dir = tmpDir('aihub-new-');
  const extra = [];
  try {
    assert.deepEqual((await t.api('GET', '/api/projects')).json, { projects: [], last: null });

    const needs = await t.api('POST', '/api/projects/register', { path: dir });
    assert.equal(needs.status, 409);
    assert.equal(needs.json.error.code, 'needs_wizard');
    assert.ok(needs.json.error.details.suggested.slug);

    const rel = await t.api('POST', '/api/projects/validate', { path: 'relativo/x' });
    assert.equal(rel.json.ok, false);
    const missing = await t.api('POST', '/api/projects/validate', { path: path.join(dir, 'nao-existe') });
    assert.equal(missing.json.errors[0].code, 'not_a_directory');
    const good = await t.api('POST', '/api/projects/validate', { path: dir, slug: 'novo' });
    assert.equal(good.json.ok, true);

    const created = await t.api('POST', '/api/projects', { path: dir, name: 'Novo', slug: 'novo', preset: 'padrao-5-etapas', claude_md: false });
    assert.equal(created.status, 201);
    assert.match(created.json.contract, /CONTRACT — Novo/);
    assert.equal(created.json.claude_md, 'skipped');
    assert.equal(fs.existsSync(path.join(dir, 'CLAUDE.md')), false); // D-024
    assert.ok(fs.existsSync(path.join(dir, '.ai-pipeline/pipeline.json')));

    const again = await t.api('POST', '/api/projects', { path: dir, name: 'Novo', slug: 'novo' });
    assert.equal(again.status, 422);
    assert.equal(again.json.error.details.errors[0].code, 'already_initialized');

    const clash = tmpDir('aihub-new-');
    extra.push(clash);
    const c = await t.api('POST', '/api/projects/validate', { path: clash, slug: 'novo' });
    assert.equal(c.json.errors[0].code, 'slug_collision');

    const list = await t.api('GET', '/api/projects');
    assert.equal(list.json.projects[0].slug, 'novo');
    assert.equal(list.json.projects[0].available, true);
    assert.equal(list.json.last, 'novo');

    const opened = await t.api('POST', '/api/projects/novo/open', {});
    assert.equal(opened.json.project.slug, 'novo');
    assert.equal(opened.json.task, null);
    assert.equal((await t.api('GET', '/api/projects/inexistente')).json.error.code, 'unknown_project');

    const dir2 = tmpDir('aihub-new-');
    extra.push(dir2);
    const withMd = await t.api('POST', '/api/projects', { path: dir2, name: 'Dois', slug: 'dois', claude_md: true });
    assert.equal(withMd.json.claude_md, 'added');
    assert.match(fs.readFileSync(path.join(dir2, 'CLAUDE.md'), 'utf8'), /aihub:begin/);

    const dir3 = tmpDir('aihub-new-');
    extra.push(dir3);
    const dup = await t.api('POST', '/api/projects', { path: dir3, slug: 'tres', duplicate_from: 'novo' });
    assert.equal(dup.status, 201);
    const dir4 = tmpDir('aihub-new-');
    extra.push(dir4);
    const bad = await t.api('POST', '/api/projects', { path: dir4, slug: 'quatro', profiles: { outro: { include: ['x'] } } });
    assert.equal(bad.status, 422); // as etapas referenciam perfis que não existem
  } finally {
    [dir, ...extra].forEach(rm);
    await t.stop();
  }
});

test('projetos: pasta registrada que perdeu .ai-pipeline/ aparece indisponível e responde 409', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    fs.rmSync(path.join(root, '.ai-pipeline'), { recursive: true });
    const list = await t.api('GET', '/api/projects');
    assert.equal(list.json.projects[0].available, false);
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.error.code, 'project_missing');
    rm(root);
  } finally {
    await t.stop();
  }
});

test('navegador de pastas: só diretórios, marca projetos, erros claros', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    fs.writeFileSync(path.join(root, 'arquivo.txt'), 'x');
    fs.mkdirSync(path.join(root, 'sub'));
    const r = await t.api('GET', `/api/fs/browse?path=${encodeURIComponent(root)}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.is_project, true);
    assert.deepEqual(r.json.entries.map((e) => e.name).sort(), ['.ai-pipeline', 'sub']);
    assert.equal(r.json.parent, path.dirname(root));
    // Pasta-pai isolada: o tmp compartilhado pode ter >500 entradas (o navegador limita a 500).
    const holder = fs.mkdtempSync(path.join(path.dirname(root), 'aihub-browse-'));
    const inner = path.join(holder, path.basename(root));
    fs.renameSync(root, inner);
    const parent = await t.api('GET', `/api/fs/browse?path=${encodeURIComponent(holder)}`);
    assert.equal(parent.json.entries.find((e) => e.path === inner).is_project, true);
    fs.renameSync(inner, root);
    rm(holder);
    assert.equal((await t.api('GET', `/api/fs/browse?path=${encodeURIComponent(path.join(root, 'nada'))}`)).status, 404);
    assert.equal((await t.api('GET', '/api/fs/browse?path=rel')).status, 400);
    const roots = await t.api('GET', '/api/fs/browse?path=');
    assert.ok(roots.json.roots.length >= 1);
    assert.ok((await t.api('GET', '/api/fs/browse')).json.path); // padrão: home
    rm(root);
  } finally {
    await t.stop();
  }
});

/* ------------------------------ workspace, git, terminal ------------------------------ */

test('workspace: dados reais; sem git os sinais são nulos; terminal divergente só com dado confirmado', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    let w = (await t.api('GET', '/api/projects/demo/workspace')).json;
    assert.equal(w.project.slug, 'demo');
    assert.equal(w.task.id, 'T-001');
    assert.equal(w.stage.id, 'previa');
    assert.equal(w.stage.tool, 'gemini');
    assert.deepEqual(w.pipeline.stages.map((s) => s.state), ['current', 'pending', 'pending', 'pending', 'pending']);
    assert.equal(w.next_stage.id, 'analise');
    assert.equal(w.decisions_count, 0);
    assert.equal(w.last_handoff, null);
    assert.deepEqual(w.git, { available: false, branch: null, ahead: null, upstream: null, changed_files: null });
    assert.equal(w.terminal, null);
    assert.equal(w.contract.outdated, false);
    assert.deepEqual(w.profiles, ['default', 'frontend', 'full']);
    assert.equal(w.claude_code, null);

    await t.api('POST', '/api/terminal', { slug: 'outro-projeto', path: '/x/outro' });
    w = (await t.api('GET', '/api/projects/demo/workspace')).json;
    assert.equal(w.terminal.diverges, true);
    await t.api('POST', '/api/terminal', { slug: 'demo', path: root });
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.terminal.diverges, false);
    assert.equal((await t.api('POST', '/api/terminal', { slug: 1 })).status, 400);
    rm(root);
  } finally {
    await t.stop();
  }
});

test('git: branch, mudanças e commits não enviados vêm do repositório real', async () => {
  const t = await startHub();
  const remote = tmpDir('aihub-remote-');
  try {
    const root = t.project({ files: { 'src/a.js': 'a' } });
    git(remote, 'init', '--bare', '-b', 'main');
    git(root, 'init', '-b', 'main');
    let w = (await t.api('GET', '/api/projects/demo/workspace')).json;
    assert.equal(w.git.available, true);
    assert.equal(w.git.branch, 'main');
    assert.equal(w.git.ahead, null); // sem upstream: não inventa 0
    git(root, 'add', '-A');
    git(root, 'commit', '-m', 'init');
    git(root, 'remote', 'add', 'origin', remote);
    git(root, 'push', '-u', 'origin', 'main');
    w = (await t.api('GET', '/api/projects/demo/workspace')).json;
    assert.equal(w.git.ahead, 0);
    assert.equal(w.git.upstream, 'origin/main');
    fs.writeFileSync(path.join(root, 'src/b.js'), 'b');
    git(root, 'add', '-A');
    git(root, 'commit', '-m', 'local');
    fs.writeFileSync(path.join(root, 'src/c.js'), 'c');
    w = (await t.api('GET', '/api/projects/demo/workspace')).json;
    assert.equal(w.git.ahead, 1);
    assert.equal(w.git.changed_files, 1);
    rm(root);
  } finally {
    rm(remote);
    await t.stop();
  }
});

/* ---------------------------------- pipeline ---------------------------------- */

test('pipeline: ler, validar, salvar (versiona), contrato defasado, regenerar, presets', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const got = (await t.api('GET', '/api/projects/demo/pipeline')).json;
    assert.equal(got.pipeline.version, 1);
    assert.equal(got.contract.outdated, false);

    const invalid = structuredClone(got.pipeline);
    invalid.stages[1].id = invalid.stages[0].id;
    invalid.stages[2].token_limit = -5;
    const v = await t.api('POST', '/api/pipeline/validate', { pipeline: invalid, profiles: got.profiles });
    assert.equal(v.json.ok, false);
    assert.ok(v.json.errors.length >= 1);
    const refused = await t.api('PUT', '/api/projects/demo/pipeline', { pipeline: invalid });
    assert.equal(refused.status, 422);
    assert.equal(refused.json.error.code, 'invalid_pipeline');
    assert.equal((await t.api('GET', '/api/projects/demo/pipeline')).json.pipeline.version, 1);

    const edit = structuredClone(got.pipeline);
    edit.stages[3].required_sections.push('Acessibilidade');
    const saved = await t.api('PUT', '/api/projects/demo/pipeline', { pipeline: edit });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.pipeline.version, 2);
    assert.equal(saved.json.contract.outdated, true);
    assert.deepEqual(saved.json.tasks_on_older_version, [{ id: 'T-001', pipeline_version: 1 }]);
    // a tarefa em andamento continua na v1 (snapshot)
    assert.equal((await t.api('GET', '/api/projects/demo/tasks/T-001')).json.pipeline.version, 1);
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.contract.outdated, true);

    const fresh = await t.api('GET', '/api/projects/demo/contract?fresh=1');
    assert.match(fresh.json.text, /Acessibilidade/);
    assert.equal(fresh.json.outdated, true); // só gerou; nada foi gravado
    assert.doesNotMatch((await t.api('GET', '/api/projects/demo/contract')).json.text, /Acessibilidade/);

    const regen = await t.api('POST', '/api/projects/demo/contract/regenerate', {});
    assert.equal(regen.json.outdated, false);
    assert.match(regen.json.text, /Acessibilidade/);
    assert.equal((await t.api('GET', '/api/projects/demo/contract')).json.outdated, false);

    const preset = await t.api('POST', '/api/projects/demo/pipeline/preset', { name: 'meu-preset' });
    assert.equal(preset.status, 201);
    assert.equal((await t.api('POST', '/api/projects/demo/pipeline/preset', { name: 'Nome Ruim!' })).status, 422);
    const presets = (await t.api('GET', '/api/presets')).json.presets;
    assert.deepEqual(presets.map((p) => [p.name, p.source]).sort(), [['meu-preset', 'global'], ['padrao-5-etapas', 'builtin']]);
    assert.equal((await t.api('GET', '/api/presets/meu-preset')).json.pipeline.version, 2);
    assert.equal((await t.api('GET', '/api/presets/nao-existe')).status, 404);
    rm(root);
  } finally {
    await t.stop();
  }
});

/* ----------------------------------- tarefas ----------------------------------- */

test('tarefas: criar, focar, histórico, leitura somente de handoffs/decisões', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const ing = await t.api('POST', '/api/projects/demo/ingest', { text: handoff({ decisions: ['D-NEW: decisão A'] }) });
    assert.equal(ing.status, 200);

    const created = await t.api('POST', '/api/projects/demo/tasks', { title: 'Segunda tarefa' });
    assert.equal(created.status, 201);
    assert.equal(created.json.workspace.task.id, 'T-002');
    assert.equal((await t.api('POST', '/api/projects/demo/tasks', { title: '' })).status, 400);

    const list = (await t.api('GET', '/api/projects/demo/tasks')).json.tasks;
    assert.deepEqual(list.map((x) => [x.id, x.active]), [['T-001', false], ['T-002', true]]);
    const focus = await t.api('POST', '/api/projects/demo/tasks/T-001/focus', {});
    assert.equal(focus.json.task.id, 'T-001');
    assert.equal(focus.json.task.current_stage, 'analise');
    assert.equal((await t.api('POST', '/api/projects/demo/tasks/T-099/focus', {})).status, 404);
    assert.equal((await t.api('POST', '/api/projects/demo/tasks/xx/focus', {})).status, 400);

    const hist = (await t.api('GET', '/api/projects/demo/tasks/T-001/handoffs')).json.handoffs;
    assert.equal(hist.length, 1);
    assert.deepEqual([hist[0].file, hist[0].stage, hist[0].tool], ['001-previa-gemini.md', 'previa', 'gemini']);
    const one = await t.api('GET', '/api/projects/demo/tasks/T-001/handoffs/001-previa-gemini.md');
    const onDisk = fs.readFileSync(path.join(root, '.ai-pipeline/tasks/T-001-primeira-tarefa/handoffs/001-previa-gemini.md'), 'utf8');
    assert.equal(one.json.content, onDisk);
    assert.equal((await t.api('GET', '/api/projects/demo/tasks/T-001/handoffs/..%2F..%2Ftask.md')).status, 404);
    assert.equal((await t.api('GET', '/api/projects/demo/tasks/T-001/handoffs/999-x-gemini.md')).status, 404);

    const dec = (await t.api('GET', '/api/projects/demo/decisions')).json.decisions;
    assert.deepEqual(dec.map((d) => [d.id, d.text]), [['D-001', 'decisão A']]);
    const last = (await t.api('GET', '/api/projects/demo/last-handoff')).json;
    assert.equal(last.handoff.file, '001-previa-gemini.md');
    assert.equal(last.handoff.content, onDisk);
    assert.match((await t.api('GET', '/api/projects/demo/state')).json.text, /Atual: Análise/);
    // nenhuma rota de escrita para STATE/DECISIONS (D-032)
    assert.equal((await t.api('PUT', '/api/projects/demo/state', { text: 'x' })).status, 405);
    assert.equal((await t.api('POST', '/api/projects/demo/decisions', {})).status, 405);

    const close = await t.api('POST', '/api/projects/demo/tasks/T-001/close', {});
    assert.equal(close.json.task.id, 'T-002');
    rm(root);
  } finally {
    await t.stop();
  }
});

/* ------------------------------ pack e Dropzone ------------------------------ */

test('pack: estimativa, override de perfil, perfil inválido, só estimativa, limite excedido', async () => {
  const t = await startHub();
  try {
    const root = t.project({ files: { 'src/a.js': 'export const a = 1;', 'web/x.tsx': 'export const x = 2;' } });
    const p = (await t.api('POST', '/api/projects/demo/pack', {})).json;
    assert.deepEqual([p.project, p.task, p.stage, p.tool, p.profile], ['demo', 'T-001', 'previa', 'gemini', 'default']);
    assert.ok(p.tokens > 0);
    assert.equal(p.level.level, 'ok');
    assert.equal(p.over_limit, false);
    assert.match(p.text, /export const a = 1/);
    assert.doesNotMatch(p.text, /export const x = 2/);
    assert.equal(p.tokens, Math.ceil(p.text.length / 4));
    assert.equal(p.dropzone_path, path.join(t.home, 'dropzone', 'demo.md'));

    const fe = (await t.api('POST', '/api/projects/demo/pack', { profile: 'frontend' })).json;
    assert.equal(fe.profile, 'frontend');
    assert.deepEqual(fe.files.map((f) => f.path), ['web/x.tsx']);
    assert.equal((await t.api('POST', '/api/projects/demo/pack', { profile: 'nope' })).json.error.code, 'bad_profile');
    const est = (await t.api('POST', '/api/projects/demo/pack', { text: false })).json;
    assert.equal(est.text, undefined);
    assert.equal(est.tokens, p.tokens);

    const pl = (await t.api('GET', '/api/projects/demo/pipeline')).json.pipeline;
    pl.stages[0].token_limit = 10;
    await t.api('PUT', '/api/projects/demo/pipeline', { pipeline: pl });
    // a tarefa existente usa o snapshot (limite antigo); uma tarefa nova usa o limite novo
    assert.equal((await t.api('POST', '/api/projects/demo/pack', {})).json.over_limit, false);
    await t.api('POST', '/api/projects/demo/tasks', { title: 'Nova' });
    const over = (await t.api('POST', '/api/projects/demo/pack', { text: false })).json;
    assert.equal(over.over_limit, true);
    assert.equal(over.level.level, 'over');
    assert.equal(over.limit, 10);
    rm(root);
  } finally {
    await t.stop();
  }
});

test('Dropzone: grava o pacote completo, devolve só o prompt e o caminho real; falha de gravação não finge sucesso', async () => {
  const t = await startHub();
  try {
    const root = t.project({ files: { 'src/grande.js': 'const dado = "' + 'x'.repeat(20000) + '";' } });
    const full = (await t.api('POST', '/api/projects/demo/pack', {})).json;
    const dz = await t.api('POST', '/api/projects/demo/dropzone', {});
    assert.equal(dz.status, 201);
    assert.equal(dz.json.path, path.join(t.home, 'dropzone', 'demo.md'));
    assert.equal(fs.readFileSync(dz.json.path, 'utf8'), full.text); // arquivo = pacote integral
    assert.match(dz.json.prompt, /demo\.md/); // aponta para o anexo
    assert.match(dz.json.prompt, /project: demo/);
    assert.doesNotMatch(dz.json.prompt, /xxxxxxxxxx/); // sem os arquivos
    assert.ok(dz.json.tokens.prompt < dz.json.tokens.full / 2);
    assert.deepEqual([dz.json.task, dz.json.stage], ['T-001', 'previa']);
    assert.equal(dz.json.bytes, Buffer.byteLength(full.text));
    assert.equal((await t.api('GET', '/api/projects/demo/dropzone')).json.exists, true);

    // falha de gravação: um ARQUIVO no lugar da pasta dropzone/
    fs.rmSync(path.join(t.home, 'dropzone'), { recursive: true });
    fs.writeFileSync(path.join(t.home, 'dropzone'), 'bloqueio');
    const fail = await t.api('POST', '/api/projects/demo/dropzone', {});
    assert.equal(fail.status, 500);
    assert.equal(fail.json.error.code, 'dropzone_failed');
    assert.equal(fail.json.prompt, undefined); // sem gravação confirmada não há prompt para copiar
    rm(root);
  } finally {
    await t.stop();
  }
});

/* ----------------------------------- ingest ----------------------------------- */

test('ingest: rejeição estruturada sem efeitos; aceite numera D-NEW, avança e devolve o Workspace', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const bad = await t.api('POST', '/api/projects/demo/ingest', { text: handoff({ project: 'outro', sections: { Objetivo: 'x' } }) });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.ok, false);
    assert.deepEqual(bad.json.errors.map((e) => e.code), ['wrong_project', 'missing_sections']);
    assert.equal(bad.json.errors[0].expected, 'demo');
    assert.equal(bad.json.errors[0].received, 'outro');
    assert.deepEqual(bad.json.errors[1].sections, ['Proposta', 'Dúvidas']);
    assert.match(bad.json.reformatRequest, /Projeto esperado: demo/);
    assert.equal((await t.api('POST', '/api/projects/demo/ingest', { text: 'lixo sem envelope' })).json.errors[0].code, 'no_envelope');
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.stage.id, 'previa');
    assert.equal((await t.api('GET', '/api/projects/demo/decisions')).json.decisions.length, 0);
    assert.equal((await t.api('POST', '/api/projects/demo/ingest', {})).status, 400);

    const dry = await t.api('POST', '/api/projects/demo/ingest', { text: handoff(), dry_run: true });
    assert.equal(dry.json.dryRun, true);
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.stage.id, 'previa');

    const text = handoff({ decisions: ['D-NEW: um', 'D-NEW: dois'] });
    const ok = await t.api('POST', '/api/projects/demo/ingest', { text, expect: { task: 'T-001', stage: 'previa' } });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json.decisions.map((d) => d.id), ['D-001', 'D-002']);
    assert.equal(ok.json.file, '001-previa-gemini.md');
    assert.equal(ok.json.workspace.stage.id, 'analise');
    assert.equal(ok.json.workspace.decisions_count, 2);
    assert.deepEqual(ok.json.workspace.pipeline.stages.map((s) => s.state), ['done', 'current', 'pending', 'pending', 'pending']);
    assert.equal(ok.json.workspace.last_handoff.file, '001-previa-gemini.md');

    // resposta perdida: o cliente reenvia o mesmo texto -> sem escrita duplicada
    const again = await t.api('POST', '/api/projects/demo/ingest', { text, expect: { task: 'T-001', stage: 'previa' } });
    assert.equal(again.status, 200);
    assert.equal(again.json.replayed, true);
    assert.equal((await t.api('POST', '/api/projects/demo/ingest', { text })).json.replayed, true);
    assert.equal(fs.readdirSync(path.join(root, '.ai-pipeline/tasks/T-001-primeira-tarefa/handoffs')).length, 1);
    assert.equal((await t.api('GET', '/api/projects/demo/decisions')).json.decisions.length, 2);

    // UI desatualizada com outro texto: 409 e nada gravado
    const other = handoff({ stage: 'analise', from: 'claude-web', sections: { 'Decisões Travadas': '- D-NEW: x', Fluxograma: 'f', 'Pontos de Atenção': 'p' } });
    const stale = await t.api('POST', '/api/projects/demo/ingest', { text: other, expect: { task: 'T-001', stage: 'previa' } });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error.code, 'stale');
    assert.deepEqual(stale.json.error.details.current, { task: 'T-001', stage: 'analise' });
    assert.equal((await t.api('GET', '/api/projects/demo/decisions')).json.decisions.length, 2);
    rm(root);
  } finally {
    await t.stop();
  }
});

test('ingest: etapa errada e tarefa errada trazem esperado/recebido', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    const wrongStage = await t.api('POST', '/api/projects/demo/ingest', { text: handoff({ stage: 'uiux', from: 'chatgpt' }) });
    assert.equal(wrongStage.json.errors[0].code, 'wrong_stage');
    assert.equal(wrongStage.json.errors[0].expected, 'previa');
    const wrongTask = await t.api('POST', '/api/projects/demo/ingest', { text: handoff({ task: 'T-009' }) });
    assert.equal(wrongTask.json.errors[0].code, 'wrong_task');
    rm(root);
  } finally {
    await t.stop();
  }
});

/* ------------------------------ Claude Code e estáticos ------------------------------ */

test('Claude Code: aguardando → executando (marcador real) → concluída só com handoff', async () => {
  const t = await startHub();
  try {
    const root = t.project({ startStage: 'implementacao' });
    const get = async () => (await t.api('GET', '/api/projects/demo/workspace')).json.claude_code;
    assert.deepEqual(await get(), { command: '/hub-run', status: 'waiting', started_at: null, part: null, next_part: null, plan: null });
    markRunning(root, { task: 'T-001', stage: 'implementacao' });
    const running = await get();
    assert.equal(running.status, 'running');
    assert.ok(running.started_at);
    const text = handoff({ stage: 'implementacao', from: 'claude-code', sections: { 'Arquivos Alvo': 'a', Instruções: 'i', 'Critérios de Validação': 'v' } });
    const r = await t.api('POST', '/api/projects/demo/ingest', { text });
    assert.equal(r.status, 200);
    assert.equal(r.json.to, null);
    assert.equal((await get()).status, 'completed');
    assert.equal(fs.existsSync(path.join(root, '.ai-pipeline/run.json')), false);
    rm(root);
  } finally {
    await t.stop();
  }
});

test('estáticos: placeholder sem build; SPA fallback; asset inexistente 404; sem path traversal', async () => {
  const t0 = await startHub();
  assert.match((await t0.api('GET', '/')).text, /frontend ainda não foi construído/);
  assert.equal((await t0.api('GET', '/qualquer')).status, 404);
  await t0.stop();

  const dist = tmpDir('aihub-dist-');
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>app</title>');
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'assets', 'a.js'), 'console.log(1)');
  fs.writeFileSync(path.join(path.dirname(dist), 'segredo-aihub.txt'), 'conteudo-secreto');
  const t = await startHub({ staticDir: dist });
  try {
    assert.match((await t.api('GET', '/')).text, /<title>app/);
    assert.match((await t.api('GET', '/workspace/x')).text, /<title>app/);
    const js = await fetch(`${t.base}/assets/a.js`);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.equal((await t.api('GET', '/assets/nada.js')).status, 404);
    const trav = await t.api('GET', '/..%2fsegredo-aihub.txt');
    assert.doesNotMatch(trav.text, /conteudo-secreto/);
  } finally {
    await t.stop();
    rm(dist);
    fs.rmSync(path.join(path.dirname(dist), 'segredo-aihub.txt'), { force: true });
  }
});
