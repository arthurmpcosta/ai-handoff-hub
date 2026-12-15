import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHub, openEvents } from './server-helpers.js';
import { makeProject, tmpDir, rm, handoff } from './helpers.js';
import { main } from '../src/cli/index.js';
import { withLockAsync } from '../src/core/fsutil.js';
import { pipelinePath } from '../src/core/paths.js';
import { registerProject, registerProjectAsync, pruneCandidates, pruneProjects, listProjects, registryLockFile } from '../src/core/registry.js';
import { parseBranchHeader, parsePorcelainZ, gitStatus } from '../src/core/git.js';
import { saveToDropzone, dropzoneStatus, dropzoneMetaPath, dropzonePath } from '../src/core/dropzone.js';
import { createTask } from '../src/core/task.js';
import { openIn, resolveEditor, readEditorSetting, settingsPath, launchDetached } from '../src/core/open-in.js';
import { ingestCore } from '../src/core/ingest.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withHome = () => ({ ...process.env, AIHUB_HOME: tmpDir('aihub-home-') });
async function cli(argv, env, cwd = process.cwd()) {
  const out = []; const err = [];
  const code = await main(argv, { cwd, env, out: (s) => void out.push(s), err: (s) => void err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
function gitRepo(files = {}) {
  const root = tmpDir('aihub-git-');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@t.t'); git(root, 'config', 'user.name', 't');
  for (const [rel, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), c); }
  return root;
}

/* ---------------- Bloco 1: withLockAsync (D-088/D-095) ---------------- */

test('D-088/D-095: withLockAsync espera sem bloquear o event loop e entra quando o lock é liberado', async () => {
  const dir = tmpDir(); const lock = path.join(dir, '.lock');
  try {
    fs.writeFileSync(lock, '');
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    setTimeout(() => fs.rmSync(lock), 300);
    const r = await withLockAsync(lock, () => 'ok', { timeoutMs: 2000 });
    clearInterval(timer);
    assert.equal(r, 'ok');
    assert.ok(ticks >= 10, `o event loop precisa continuar girando durante a espera (ticks=${ticks})`);
    assert.equal(fs.existsSync(lock), false, 'lock liberado');
  } finally { rm(dir); }
});

test('D-095: prazo esgotado → locked; fila respeita a ordem; erro na função libera o lock (finally)', async () => {
  const dir = tmpDir(); const lock = path.join(dir, '.lock');
  try {
    fs.writeFileSync(lock, '');
    await assert.rejects(withLockAsync(lock, () => 1, { timeoutMs: 150 }), { code: 'locked' });
    assert.equal(fs.existsSync(lock), true, 'lock de outro processo não é removido por quem desistiu');
    fs.rmSync(lock);
    const order = [];
    await Promise.all([1, 2, 3, 4].map((n) => withLockAsync(lock, async () => { order.push(`in${n}`); await sleep(15); order.push(`out${n}`); })));
    assert.deepEqual(order, ['in1', 'out1', 'in2', 'out2', 'in3', 'out3', 'in4', 'out4']);
    await assert.rejects(withLockAsync(lock, () => { throw new Error('boom'); }), /boom/);
    assert.equal(fs.existsSync(lock), false);
    assert.equal(await withLockAsync(lock, () => 'de novo'), 'de novo');
  } finally { rm(dir); }
});

test('D-095: lock órfão (>30 s) expira; a chave da fila é o caminho normalizado', async () => {
  const dir = tmpDir(); const lock = path.join(dir, '.lock');
  try {
    fs.writeFileSync(lock, '');
    const old = new Date(Date.now() - 31000);
    fs.utimesSync(lock, old, old);
    assert.equal(await withLockAsync(lock, () => 'entrou', { timeoutMs: 500 }), 'entrou');
    const order = [];
    const alt = path.join(dir, '.', '.lock');
    await Promise.all([withLockAsync(lock, async () => { order.push('a'); await sleep(40); order.push('a2'); }), withLockAsync(alt, async () => { order.push('b'); })]);
    assert.deepEqual(order, ['a', 'a2', 'b']);
  } finally { rm(dir); }
});

test('D-088: nenhum Atomics.wait nem withLock síncrono nas rotas e no index do servidor', () => {
  const read = (p) => fs.readFileSync(p, 'utf8');
  for (const f of fs.readdirSync('src/server/routes')) assert.doesNotMatch(read(path.join('src/server/routes', f)), /Atomics\.wait|\bwithLock\(/, f);
  assert.doesNotMatch(read('src/server/index.js'), /Atomics\.wait|\bwithLock\(/);
});

test('D-094: ingestCore grava sem criar lock (quem chama o detém)', () => {
  const root = makeProject();
  try {
    const r = ingestCore(root, handoff({ decisions: ['D-NEW: x'] }), { date: '2026-01-01' });
    assert.equal(r.ok, true);
    assert.equal(fs.existsSync(pipelinePath(root, '.lock')), false);
  } finally { rm(root); }
});

test('D-094/D-095: ingestão no servidor não congela o Hub com a CLI segurando o lock; 409 busy imediato; 409 locked no prazo', async () => {
  const prev = process.env.AIHUB_LOCK_TIMEOUT_MS;
  process.env.AIHUB_LOCK_TIMEOUT_MS = '700';
  const t = await startHub();
  try {
    const root = t.project();
    const lock = pipelinePath(root, '.lock');
    fs.writeFileSync(lock, ''); // a CLI está escrevendo
    const body = { text: handoff() };
    const first = t.api('POST', '/api/projects/demo/ingest', body);
    await sleep(60);
    const t0 = Date.now();
    const h = await t.api('GET', '/api/health');
    assert.equal(h.status, 200);
    assert.ok(Date.now() - t0 < 300, 'health responde enquanto a ingestão espera o lock');
    const second = await t.api('POST', '/api/projects/demo/ingest', body);
    assert.equal(second.status, 409);
    assert.equal(second.json.error.code, 'busy');
    const r1 = await first;
    assert.equal(r1.status, 409);
    assert.equal(r1.json.error.code, 'locked');
    assert.match(r1.json.error.message, /Outra operação/);
    fs.rmSync(lock);
    const ok = await t.api('POST', '/api/projects/demo/ingest', body);
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.ok, true);
  } finally {
    if (prev === undefined) delete process.env.AIHUB_LOCK_TIMEOUT_MS; else process.env.AIHUB_LOCK_TIMEOUT_MS = prev;
    await t.stop();
  }
});

test('D-089: toda escrita do registro usa .registry.lock (CLI síncrona e servidor assíncrono)', async () => {
  const env = withHome();
  const root = makeProject();
  try {
    registerProject({ slug: 'demo', name: 'Demo', path: root }, env);
    const lock = registryLockFile(env);
    fs.writeFileSync(lock, '');
    process.env.AIHUB_LOCK_TIMEOUT_MS = '200';
    assert.throws(() => registerProject({ slug: 'x', name: 'X', path: root }, env), { code: 'locked' });
    await assert.rejects(registerProjectAsync({ slug: 'x', name: 'X', path: root }, env), { code: 'locked', message: /lista de projetos/ });
    delete process.env.AIHUB_LOCK_TIMEOUT_MS;
    fs.rmSync(lock);
    const roots = Array.from({ length: 12 }, (_, i) => path.join(root, `p${i}`));
    await Promise.all(roots.map((p, i) => registerProjectAsync({ slug: `p${i}`, name: `P${i}`, path: p }, env)));
    assert.equal(listProjects(env).length, 13, 'nenhuma escrita concorrente se perde');
    assert.equal(fs.existsSync(lock), false);
  } finally { delete process.env.AIHUB_LOCK_TIMEOUT_MS; rm(root); rm(env.AIHUB_HOME); }
});

/* ---------------- Bloco 2: git (D-096/D-097/D-104) ---------------- */

test('D-096: parse do cabeçalho -b (ahead/behind, gone, sem upstream, destacado, sem commits)', () => {
  assert.deepEqual(parseBranchHeader('## main...origin/main [ahead 2, behind 1]'), { branch: 'main', upstream: 'origin/main', ahead: 2, behind: 1, detached: false });
  assert.deepEqual(parseBranchHeader('## main...origin/main'), { branch: 'main', upstream: 'origin/main', ahead: 0, behind: 0, detached: false });
  assert.deepEqual(parseBranchHeader('## main...origin/main [gone]'), { branch: 'main', upstream: 'origin/main', ahead: null, behind: null, detached: false });
  assert.equal(parseBranchHeader('## main').upstream, null);
  assert.equal(parseBranchHeader('## HEAD (no branch)').detached, true);
  assert.equal(parseBranchHeader('## No commits yet on dev').branch, 'dev');
});

test('D-096: parse -z preserva espaços, acentos, XY completo e rename com origem', () => {
  const out = '## main\0 M src/arquivo com espaço.js\0?? pasta/ação ü.txt\0R  novo.js\0antigo.js\0UU conflito.js\0';
  const { header, items } = parsePorcelainZ(out);
  assert.equal(header, '## main');
  assert.deepEqual(items, [
    { code: ' M', path: 'src/arquivo com espaço.js', orig_path: null },
    { code: '??', path: 'pasta/ação ü.txt', orig_path: null },
    { code: 'R ', path: 'novo.js', orig_path: 'antigo.js' },
    { code: 'UU', path: 'conflito.js', orig_path: null },
  ]);
});

test('D-096/D-097: gitStatus real — total acima de 100, truncamento, secret_like visível, upstream e ahead/behind', async () => {
  const bare = tmpDir('aihub-bare-');
  git(bare, 'init', '-q', '--bare', '-b', 'main');
  const root = gitRepo({ 'a.txt': 'a', 'antigo nome.txt': 'r' });
  try {
    git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'init');
    const none = await gitStatus(root);
    assert.equal(none.upstream, null);
    assert.equal(none.ahead, null, 'sem upstream: null, nunca zero');
    git(root, 'remote', 'add', 'origin', bare); git(root, 'push', '-q', '-u', 'origin', 'main');
    fs.writeFileSync(path.join(root, 'b.txt'), 'b'); git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'local');
    git(root, 'mv', 'antigo nome.txt', 'novo nome ü.txt');
    for (let i = 0; i < 120; i++) fs.writeFileSync(path.join(root, `u${String(i).padStart(3, '0')}.txt`), 'x');
    fs.writeFileSync(path.join(root, '.env.local'), 'SEGREDO=1');
    const s = await gitStatus(root);
    assert.equal(s.available, true);
    assert.equal(s.branch, 'main'); assert.equal(s.upstream, 'origin/main');
    assert.equal(s.ahead, 1); assert.equal(s.behind, 0);
    assert.equal(s.total, 122, '1 rename + 120 não rastreados + .env.local');
    assert.equal(s.changes.length, 100); assert.equal(s.truncated, true);
    const rn = s.changes.find((c) => c.orig_path);
    assert.deepEqual([rn.code, rn.path, rn.orig_path], ['R ', 'novo nome ü.txt', 'antigo nome.txt']);
    assert.equal(s.changes.find((c) => c.path === '.env.local')?.secret_like, true, 'visível e sinalizado (D-097)');
    assert.equal(s.changes.find((c) => c.path === 'u000.txt')?.secret_like, false);
  } finally { rm(root); rm(bare); }
});

test('D-096: gitStatus fora de repositório → available:false, sem inventar valores', async () => {
  const dir = tmpDir();
  try {
    const s = await gitStatus(dir);
    assert.equal(s.available, false); assert.equal(s.total, null); assert.deepEqual(s.changes, []);
    assert.equal(s.error, 'not_a_repository');
  } finally { rm(dir); }
});

test('D-096: GET /git e changed_files do Workspace usam o total real (não cortado em 100)', async () => {
  const t = await startHub();
  try {
    const root = t.project();
    git(root, 'init', '-q', '-b', 'main');
    for (let i = 0; i < 130; i++) fs.writeFileSync(path.join(root, `f${i}.txt`), 'x');
    const g = await t.api('GET', '/api/projects/demo/git');
    assert.equal(g.status, 200);
    assert.equal(g.json.truncated, true);
    assert.ok(g.json.total >= 130 && g.json.changes.length === 100);
    const ws = await t.api('GET', '/api/projects/demo/workspace');
    assert.equal(ws.json.git.changed_files, g.json.total);
  } finally { await t.stop(); }
});

/* ---------------- Bloco 3: Dropzone persistente (D-092/D-093/D-103) ---------------- */

test('D-092: grava .md e depois .meta.json completo, fora do repositório', () => {
  const root = makeProject({ files: { 'src/a.js': 'a'.repeat(200) } });
  const env = withHome();
  try {
    const r = saveToDropzone(root, { excludeFiles: ['src/a.js'], includeDiff: false }, env);
    const meta = JSON.parse(fs.readFileSync(dropzoneMetaPath('demo', env), 'utf8'));
    assert.deepEqual(Object.keys(meta).sort(), ['bytes', 'excluded_count', 'include_diff', 'profile', 'project_path', 'saved_at', 'sha256', 'stage', 'task']);
    assert.equal(meta.task, 'T-001'); assert.equal(meta.excluded_count, 1); assert.equal(meta.include_diff, false);
    assert.equal(meta.bytes, fs.statSync(r.path).size);
    assert.deepEqual(fs.readdirSync(root).filter((n) => /meta/i.test(n)), []);
  } finally { rm(root); rm(env.AIHUB_HOME); }
});

test('D-093/D-103: estados — válido, defasado (tarefa/caminho), modificado externamente, legado e ausente', () => {
  const root = makeProject({ files: { 'src/a.js': 'a' } });
  const env = withHome();
  try {
    assert.equal(dropzoneStatus(root, env).exists, false);
    const r = saveToDropzone(root, {}, env);
    let s = dropzoneStatus(root, env);
    assert.deepEqual([s.exists, s.stale, s.modified_externally], [true, false, false]);
    assert.equal(s.meta.stage, 'previa'); assert.equal(s.meta.task, 'T-001');
    createTask(root, { title: 'Outra' });
    s = dropzoneStatus(root, env);
    assert.equal(s.stale, true); assert.equal(s.meta.task, 'T-001'); assert.equal(s.modified_externally, false);
    const meta = JSON.parse(fs.readFileSync(dropzoneMetaPath('demo', env), 'utf8'));
    const mk = (patch) => fs.writeFileSync(dropzoneMetaPath('demo', env), JSON.stringify({ ...meta, ...patch }));
    mk({ task: 'T-002' });
    assert.equal(dropzoneStatus(root, env).stale, false, 'tarefa/etapa iguais às atuais');
    mk({ task: 'T-002', project_path: path.join(root, 'outro-lugar') });
    assert.equal(dropzoneStatus(root, env).stale, true, 'mesmo slug, outra pasta');
    mk({ task: 'T-002' });
    fs.appendFileSync(r.path, '\nedição manual');
    s = dropzoneStatus(root, env);
    assert.deepEqual([s.modified_externally, s.meta, s.stale], [true, null, false]);
    fs.rmSync(dropzoneMetaPath('demo', env));
    s = dropzoneStatus(root, env);
    assert.deepEqual([s.exists, s.meta, s.modified_externally, s.stale], [true, null, false, false]);
    fs.writeFileSync(dropzoneMetaPath('demo', env), '{ quebrado');
    assert.equal(dropzoneStatus(root, env).meta, null);
    fs.rmSync(r.path);
    assert.equal(dropzoneStatus(root, env).exists, false);
  } finally { rm(root); rm(env.AIHUB_HOME); }
});

test('D-092: falha ao gravar o sidecar não perde o .md e deixa o estado como legado', () => {
  const root = makeProject({ files: { 'src/a.js': 'a' } });
  const env = withHome();
  try {
    saveToDropzone(root, {}, env);
    fs.rmSync(dropzoneMetaPath('demo', env));
    fs.mkdirSync(dropzoneMetaPath('demo', env)); // a gravação falha: o caminho do meta é uma pasta
    const r = saveToDropzone(root, {}, env);
    assert.ok(r.metaError); assert.equal(r.meta, null);
    assert.equal(fs.existsSync(r.path), true);
    assert.equal(dropzoneStatus(root, env).meta, null);
  } finally { rm(root); rm(env.AIHUB_HOME); }
});

test('D-093/D-103: GET /dropzone, evento SSE com sha256/saved_at e Workspace sem o hash', async () => {
  const t = await startHub();
  try {
    t.project({ files: { 'src/a.js': 'a' } });
    const ev = await openEvents(t.base, 'demo');
    assert.equal((await t.api('GET', '/api/projects/demo/dropzone')).json.exists, false);
    const post = await t.api('POST', '/api/projects/demo/dropzone', {});
    assert.equal(post.status, 201);
    const e = await ev.waitFor((x) => x.event === 'dropzone');
    assert.ok(e.data.sha256 && e.data.saved_at);
    const g = (await t.api('GET', '/api/projects/demo/dropzone')).json;
    assert.equal(g.meta.sha256, e.data.sha256); assert.equal(g.stale, false);
    const ws = (await t.api('GET', '/api/projects/demo/workspace')).text;
    assert.ok(!ws.includes(e.data.sha256), 'buildWorkspace não calcula nem expõe o hash');
    await ev.close();
  } finally { await t.stop(); }
});

/* ---------------- Bloco 4: registro (D-086/D-090/D-091/D-102) ---------------- */

test('D-090/D-109: prune só considera pasta sem project.json; inválido não conta; conjunto confirmado não se amplia', () => {
  const env = withHome();
  const ok = makeProject(); const gone = tmpDir('aihub-gone-'); const bad = makeProject(); const later = tmpDir('aihub-later-');
  try {
    registerProject({ slug: 'ok', name: 'Ok', path: ok }, env);
    registerProject({ slug: 'gone', name: 'Gone', path: gone }, env);
    registerProject({ slug: 'bad', name: 'Bad', path: bad }, env);
    fs.writeFileSync(pipelinePath(bad, 'project.json'), '{ inválido');
    assert.deepEqual(pruneCandidates(env).map((p) => p.slug), ['gone']);
    registerProject({ slug: 'later', name: 'Later', path: later }, env); // novo candidato depois da prévia
    const r = pruneProjects(env, ['gone']);
    assert.deepEqual(r.removed.map((p) => p.slug), ['gone']);
    assert.deepEqual(listProjects(env).map((p) => p.slug).sort(), ['bad', 'later', 'ok']);
    fs.mkdirSync(path.join(later, '.ai-pipeline')); fs.writeFileSync(path.join(later, '.ai-pipeline', 'project.json'), '{}');
    const r2 = pruneProjects(env, ['later']); // candidato que se recuperou
    assert.deepEqual([r2.removed.length, r2.skipped.map((p) => p.slug)], [0, ['later']]);
  } finally { rm(ok); rm(gone); rm(bad); rm(later); rm(env.AIHUB_HOME); }
});

test('D-086/D-091/D-102: DELETE remove só do registro (projeto, .ai-pipeline e Dropzone intactos), aceita entrada indisponível e emite SSE', async () => {
  const t = await startHub();
  try {
    const root = t.project({ files: { 'src/a.js': 'a' } });
    saveToDropzone(root, {}, t.env);
    const ev = await openEvents(t.base, 'demo');
    const glob = await openEvents(t.base, '*');
    const del = await t.api('DELETE', '/api/projects/demo', {});
    assert.equal(del.status, 200); assert.equal(del.json.files_preserved, true);
    await glob.waitFor((e) => e.event === 'projects' && e.data.removed?.includes('demo'));
    await ev.waitFor((e) => e.event === 'removed');
    assert.equal((await t.api('GET', '/api/projects')).json.projects.length, 0);
    assert.equal(fs.existsSync(pipelinePath(root, 'project.json')), true);
    assert.equal(fs.existsSync(path.join(root, 'src/a.js')), true);
    assert.equal(fs.existsSync(dropzonePath('demo', t.env)) && fs.existsSync(dropzoneMetaPath('demo', t.env)), true, 'Dropzone preservada');
    assert.equal((await t.api('DELETE', '/api/projects/demo', {})).status, 404);
    assert.equal((await t.api('GET', '/api/projects/demo/workspace')).json.error.code, 'unknown_project');
    const ghost = tmpDir('aihub-ghost-');
    registerProject({ slug: 'ghost', name: 'Ghost', path: ghost }, t.env);
    rm(ghost);
    const listed = (await t.api('GET', '/api/projects')).json.projects.find((p) => p.slug === 'ghost');
    assert.deepEqual([listed.available, listed.unavailable_reason, listed.prune_candidate], [false, 'missing', true]);
    assert.equal((await t.api('DELETE', '/api/projects/ghost', {})).status, 200, 'D-102: não exige project.json no disco');
    await ev.close(); await glob.close();
  } finally { await t.stop(); }
});

test('D-090/D-109: POST /projects/prune — prévia autoritativa; aplica só o conjunto confirmado', async () => {
  const t = await startHub();
  try {
    const a = tmpDir('aihub-a-'); const b = tmpDir('aihub-b-');
    registerProject({ slug: 'a', name: 'A', path: a }, t.env); registerProject({ slug: 'b', name: 'B', path: b }, t.env);
    const prev = await t.api('POST', '/api/projects/prune', { dry_run: true });
    assert.deepEqual(prev.json.candidates.map((c) => c.slug).sort(), ['a', 'b']);
    assert.ok(prev.json.candidates[0].path);
    assert.equal((await t.api('POST', '/api/projects/prune', {})).json.dry_run, true, 'sem slugs nunca aplica');
    assert.equal((await t.api('POST', '/api/projects/prune', { slugs: 'a' })).status, 400);
    const r = await t.api('POST', '/api/projects/prune', { slugs: ['a'] });
    assert.deepEqual(r.json.removed.map((x) => x.slug), ['a']);
    assert.deepEqual(r.json.still_candidates.map((x) => x.slug), ['b']);
    assert.equal(fs.existsSync(b), true, 'nada apagado no disco');
    rm(a); rm(b);
  } finally { await t.stop(); }
});

test('D-101: CLI projects list/remove/prune (só lista sem --yes) e ajuda com reopen', async () => {
  const env = withHome();
  const ok = makeProject(); const gone = tmpDir('aihub-gone-');
  try {
    registerProject({ slug: 'ok', name: 'Ok', path: ok }, env); registerProject({ slug: 'gone', name: 'Gone', path: gone }, env);
    assert.match((await cli(['projects', 'list'], env)).out, /!.*gone/);
    const dry = await cli(['projects', 'prune'], env);
    assert.match(dry.out, /Nada foi alterado/);
    assert.equal(listProjects(env).length, 2);
    const yes = await cli(['projects', 'prune', '--yes'], env);
    assert.match(yes.out, /1 entrada/);
    assert.deepEqual(listProjects(env).map((p) => p.slug), ['ok']);
    assert.equal(fs.existsSync(gone), true);
    assert.equal((await cli(['projects', 'remove', 'nada'], env)).code, 1);
    assert.equal((await cli(['projects', 'remove', 'ok'], env)).code, 0);
    assert.equal(fs.existsSync(pipelinePath(ok, 'project.json')), true);
    const help = await cli(['--help'], env);
    assert.match(help.out, /task new\|list\|switch\|close\|reopen/);
    assert.match(help.out, /projects list\|remove <slug>\|prune \[--yes\]/);
  } finally { rm(ok); rm(gone); rm(env.AIHUB_HOME); }
});

/* ---------------- Bloco 5: open-in (D-087/D-098/D-099/D-104) ---------------- */

const recorder = () => { const calls = []; return { calls, launch: async (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { pid: 1 }; } }; };

test('D-098: explorer da pasta e /select, com aspas manuais + windowsVerbatimArguments; macOS/Linux', async () => {
  const env = withHome(); const dz = path.join(env.AIHUB_HOME, 'dropzone'); fs.mkdirSync(dz);
  fs.writeFileSync(path.join(dz, 'demo.md'), 'x');
  try {
    const r = recorder();
    await openIn({ target: 'folder', projectDir: 'C:\\Users\\Ação\\Web Projects\\app', slug: 'demo', env, platform: 'win32', launch: r.launch });
    assert.deepEqual(r.calls[0], { cmd: 'explorer.exe', args: ['C:\\Users\\Ação\\Web Projects\\app'], opts: { windowsHide: false } });
    await openIn({ target: 'dropzone', projectDir: 'x', slug: 'demo', env, platform: 'win32', launch: r.launch });
    assert.equal(r.calls[1].cmd, 'explorer.exe');
    assert.equal(r.calls[1].args[0], `/select,"${path.join(dz, 'demo.md')}"`);
    assert.equal(r.calls[1].opts.windowsVerbatimArguments, true);
    await openIn({ target: 'dropzone', projectDir: 'x', slug: 'demo', env, platform: 'darwin', launch: r.launch });
    assert.equal(r.calls[2].args[0], '-R');
    await openIn({ target: 'folder', projectDir: '/p', slug: 'demo', env, platform: 'linux', launch: r.launch });
    assert.equal(r.calls[3].cmd, 'xdg-open');
  } finally { rm(env.AIHUB_HOME); }
});

test('D-098: dropzone sem arquivo abre a pasta; sem arquivo e sem pasta → dropzone_not_found e nada é criado', async () => {
  const env = withHome(); const dz = path.join(env.AIHUB_HOME, 'dropzone');
  try {
    const r = recorder();
    await assert.rejects(openIn({ target: 'dropzone', projectDir: 'x', slug: 'demo', env, platform: 'win32', launch: r.launch }), { code: 'dropzone_not_found' });
    assert.equal(fs.existsSync(dz), false, 'não cria pasta em silêncio');
    fs.mkdirSync(dz);
    await openIn({ target: 'dropzone', projectDir: 'x', slug: 'demo', env, platform: 'win32', launch: r.launch });
    assert.deepEqual(r.calls[0].args, [dz]);
  } finally { rm(env.AIHUB_HOME); }
});

test('D-099/D-104: editor — settings.json (argv, nunca shell) → caminhos fixos → where code → tool_unavailable', async () => {
  const env = withHome(); env.LOCALAPPDATA = path.join(env.AIHUB_HOME, 'la'); env.ProgramFiles = path.join(env.AIHUB_HOME, 'pf');
  try {
    const fixed = path.join(env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe');
    fs.mkdirSync(path.dirname(fixed), { recursive: true }); fs.writeFileSync(fixed, '');
    assert.deepEqual(await resolveEditor('D:\\proj', { env, platform: 'win32' }), { cmd: fixed, args: ['D:\\proj'], via: 'fixed' });
    fs.rmSync(fixed);
    const base = path.join(env.AIHUB_HOME, 'custom', 'Microsoft VS Code');
    fs.mkdirSync(path.join(base, 'bin'), { recursive: true }); fs.writeFileSync(path.join(base, 'Code.exe'), ''); fs.writeFileSync(path.join(base, 'bin', 'code.cmd'), '');
    const w = await resolveEditor('D:\\proj', { env, platform: 'win32', whereFn: async () => [path.join(base, 'bin', 'code.cmd')] });
    assert.deepEqual([w.cmd, w.via], [path.join(base, 'Code.exe'), 'where']);
    await assert.rejects(resolveEditor('D:\\proj', { env, platform: 'win32', whereFn: async () => [] }), (e) => e.code === 'tool_unavailable' && e.details.settings_path === settingsPath(env) && /settings\.json/.test(e.message));
    fs.writeFileSync(settingsPath(env), JSON.stringify({ editor: ['C:\\Tools\\Code.exe', '--reuse-window'] }));
    assert.deepEqual(await resolveEditor('D:\\proj', { env, platform: 'win32' }), { cmd: 'C:\\Tools\\Code.exe', args: ['--reuse-window', 'D:\\proj'], via: 'settings' });
    for (const bad of [{ editor: 'code' }, { editor: [] }, { editor: [1] }, { editor: ['  '] }]) {
      fs.writeFileSync(settingsPath(env), JSON.stringify(bad));
      assert.throws(() => readEditorSetting(env), { code: 'bad_editor_config' }, JSON.stringify(bad));
    }
    fs.writeFileSync(settingsPath(env), '{ quebrado');
    assert.throws(() => readEditorSetting(env), { code: 'bad_editor_config' });
    fs.writeFileSync(settingsPath(env), JSON.stringify({ editor: ['C:\\x\\code.cmd'] }));
    await assert.rejects(resolveEditor('p', { env, platform: 'win32' }), { code: 'bad_editor_config', message: /sem shell/ });
    fs.rmSync(settingsPath(env));
    assert.deepEqual((await resolveEditor('/p', { env, platform: 'darwin' })).args, ['-a', 'Visual Studio Code', '/p']);
    assert.equal((await resolveEditor('/p', { env, platform: 'linux' })).cmd, 'code');
  } finally { rm(env.AIHUB_HOME); }
});

test('D-087/D-104: API open-in — só alvos enumerados, caminho do servidor, sem shell e erros acionáveis', async () => {
  const rec = recorder();
  const t = await startHub({ launch: rec.launch });
  const failing = await startHub({ launch: async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } });
  try {
    const root = t.project();
    const url = '/api/projects/demo/open-in';
    for (const body of [{}, { target: 'explorer' }, { target: 'C:\\Windows' }, { target: ['folder'] }]) assert.equal((await t.api('POST', url, body)).status, 400, JSON.stringify(body));
    assert.equal(rec.calls.length, 0);
    const f = await t.api('POST', url, { target: 'folder', path: 'C:\\Windows', cmd: 'calc.exe' });
    assert.equal(f.status, 200);
    assert.equal(rec.calls.length, 1);
    assert.ok(rec.calls[0].args.includes(root), 'usa o caminho do projeto registrado e ignora o enviado pelo cliente');
    assert.ok(!JSON.stringify(rec.calls[0]).includes('calc.exe'));
    assert.equal((await t.api('POST', url, { target: 'dropzone' })).json.error.code, 'dropzone_not_found');
    fs.writeFileSync(settingsPath(t.env), JSON.stringify({ editor: 'code' }));
    const bad = await t.api('POST', url, { target: 'vscode' });
    assert.equal(bad.status, 422); assert.equal(bad.json.error.code, 'bad_editor_config');
    failing.project();
    fs.writeFileSync(settingsPath(failing.env), JSON.stringify({ editor: ['nao-existe'] }));
    const na = await failing.api('POST', url, { target: 'vscode' });
    assert.equal(na.status, 422); assert.equal(na.json.error.code, 'tool_unavailable');
    assert.match(na.json.error.message, /settings\.json/);
    assert.ok(na.json.error.details.settings_path);
  } finally { await failing.stop(); await t.stop(); }
});

test('D-104: launchDetached real — executável inexistente rejeita (ENOENT), sem shell; existente devolve o pid', async () => {
  await assert.rejects(launchDetached('aihub-executavel-inexistente-xyz', []), { code: 'ENOENT' });
  const r = await launchDetached(process.execPath, ['-e', '0']);
  assert.ok(r.pid > 0);
});
