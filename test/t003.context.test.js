import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeProject, rm } from './helpers.js';
import { main } from '../src/cli/index.js';
import { buildPack, collectFiles, staticBase, normalizeRel, HEAVY_DIRS } from '../src/core/packer.js';
import { saveToDropzone } from '../src/core/dropzone.js';
import { workingDiff } from '../src/core/git.js';
import { resolveTemplatePath } from '../src/core/templates.js';
import { scaffoldProject } from '../src/core/scaffold.js';
import { loadPreset, checkPipeline } from '../src/core/pipeline.js';
import { pipelinePath } from '../src/core/paths.js';
import { tmpDir } from './helpers.js';

const git = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', windowsHide: true });
async function cli(argv, env, cwd) {
  const out = []; const err = [];
  const code = await main(argv, { cwd, env, out: (s) => void out.push(s), err: (s) => void err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const withHome = () => ({ ...process.env, AIHUB_HOME: tmpDir('aihub-home-'), AIHUB_CLIPBOARD_FILE: path.join(tmpDir('aihub-clip-'), 'clip.txt') });

/* ---------------- Bloco 1: segurança do template, diff e poda do walk ---------------- */

test('D-057/D-067: caminho de template é validado (traversal, absoluto, extensão, subpasta)', () => {
  const root = makeProject();
  try {
    assert.ok(resolveTemplatePath(root, 'templates/uiux.md').endsWith(path.join('templates', 'uiux.md')));
    for (const bad of ['../secret.md', 'templates/../../project.json', '/etc/passwd', 'C:\\x.md', 'templates/a/b.md', 'templates/x.txt', 'templates/.md', 'project.json', '', null, 'templates/UP.md']) {
      assert.throws(() => resolveTemplatePath(root, bad), { code: 'bad_template' }, String(bad));
    }
  } finally { rm(root); }
});

test('D-067: o packer não lê template fora de templates/ (nem passa pelo filtro de segredos)', () => {
  const root = makeProject({ files: { 'src/a.js': 'x' } });
  try {
    fs.writeFileSync(path.join(root, '.env'), 'SEGREDO=1');
    // Simula pipeline.json adulterada à mão: o packer recusa em vez de ler o arquivo.
    const task = fs.readdirSync(pipelinePath(root, 'tasks')).find((n) => n.startsWith('T-001'));
    const snap = path.join(pipelinePath(root, 'tasks', task), 'pipeline.snapshot.json');
    const p = JSON.parse(fs.readFileSync(snap, 'utf8'));
    p.stages[0].template = '../../.env';
    fs.writeFileSync(snap, JSON.stringify(p));
    // O snapshot também é validado pelo schema (D-067): recusa antes mesmo de o packer resolver o caminho.
    assert.throws(() => buildPack(root), (e) => ['invalid_pipeline', 'bad_template'].includes(e.code));
  } finally { rm(root); }
});

test('D-067: o schema da pipeline restringe `template` e o scaffold nunca grava fora de templates/', () => {
  const pl = loadPreset('padrao-5-etapas');
  assert.deepEqual(checkPipeline(pl), []);
  for (const bad of ['../x.md', '/templates/x.md', 'templates/x.txt', 'templates/a/b.md']) {
    const copy = structuredClone(pl);
    copy.stages[0].template = bad;
    assert.ok(checkPipeline(copy).length > 0, bad);
  }
  const root = tmpDir();
  try {
    const bad = structuredClone(pl);
    bad.stages[0].template = '../fora.md';
    assert.throws(() => scaffoldProject(root, { name: 'X', pipeline: bad }), { code: 'invalid_pipeline' });
    assert.equal(fs.existsSync(path.join(path.dirname(root), 'fora.md')), false);
  } finally { rm(root); }
});

test('D-064: o diff exclui .ai-pipeline/ e continua sem segredos', () => {
  const root = makeProject({ files: { 'src/a.js': 'um\n', '.gitignore': '' } });
  try {
    git(root, 'init', '-q'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'base');
    fs.writeFileSync(path.join(root, 'src/a.js'), 'dois\n');
    fs.appendFileSync(path.join(root, '.ai-pipeline/STATE.md'), '\nmudou\n');
    fs.writeFileSync(path.join(root, '.ai-pipeline/DECISIONS.md'), 'trocado\n');
    const d = workingDiff(root);
    assert.match(d, /src\/a\.js/);
    assert.doesNotMatch(d, /\.ai-pipeline|mudou|trocado/);
  } finally { rm(root); }
});

test('D-064: sem HEAD (repositório novo) o diff também ignora .ai-pipeline/', () => {
  const root = makeProject({ files: { 'src/a.js': 'um\n' } });
  try {
    git(root, 'init', '-q'); git(root, 'add', '-A');
    const d = workingDiff(root);
    assert.match(d, /src\/a\.js/);
    assert.doesNotMatch(d, /\.ai-pipeline/);
  } finally { rm(root); }
});

test('D-058: bases estáticas dos include (picomatch.scan) e normalização de caminhos (D-072)', () => {
  assert.equal(staticBase('web/**'), 'web');
  assert.equal(staticBase('./web/src/**'), 'web/src');
  assert.equal(staticBase('web\\src\\**'), 'web/src');
  assert.equal(staticBase('README.md'), 'README.md');
  assert.equal(staticBase('**'), '');
  assert.equal(staticBase('**/*.tsx'), '');
  assert.equal(staticBase('{src,app}/**'), ''); // chaves: sem base, percorre tudo (revisão Gemini)
  assert.equal(staticBase('!src/**'), '');
  assert.equal(normalizeRel('.\\a\\b.js'), 'a/b.js');
  assert.equal(normalizeRel('./././a.js'), 'a.js');
});

test('D-058: o walk só desce onde algum include pode casar (não lê pastas fora das bases)', () => {
  const root = makeProject({ files: { 'src/a.js': 'a', 'docs/guia.md': 'g', 'other/deep/x.js': 'x', 'README.md': 'r' } });
  try {
    const seen = [];
    const orig = fs.readdirSync;
    // Espia quais pastas do projeto o walk abriu.
    fs.readdirSync = (p, ...rest) => { seen.push(String(p)); return orig(p, ...rest); };
    try { collectFiles(root, { include: ['src/**', 'README.md'] }); } finally { fs.readdirSync = orig; }
    const opened = seen.filter((p) => p.startsWith(root)).map((p) => path.relative(root, p).replace(/\\/g, '/'));
    assert.ok(opened.includes('src'));
    assert.ok(!opened.includes('docs') && !opened.includes('other') && !opened.includes('other/deep'), `abriu: ${opened}`);
  } finally { rm(root); }
});

test('D-058: include sem base (`**`) percorre a árvore toda, sujeito às demais podas', () => {
  const root = makeProject({ files: { 'a/b/c.js': 'c', 'x.js': 'x', 'dist/out.js': 'o' } });
  try {
    const names = collectFiles(root, { include: ['**'] }).files.map((f) => f.path);
    assert.deepEqual(names, ['a/b/c.js', 'x.js']); // dist podado (D-059)
  } finally { rm(root); }
});

test('D-059: pastas pesadas são podadas sem diferenciar maiúsculas; include explícito para dentro vence', () => {
  assert.ok(['dist', 'build', 'builds', 'out', '.next', '.nuxt', 'coverage', 'target', 'library', 'temp', 'obj', 'logs', '.venv', '__pycache__', '.gradle', '.vs'].every((d) => HEAVY_DIRS.map((x) => x.toLowerCase()).includes(d)));
  const root = makeProject({
    files: {
      'web/src/a.ts': 'a', 'web/dist/b.js': 'b', 'web/Build/c.js': 'c', 'Library/x.cs': 'x', 'Assets/Builds/y.cs': 'y',
      'Assets/Scripts/Library/z.cs': 'z', 'web/node_modules/m.js': 'm',
    },
  });
  try {
    assert.deepEqual(collectFiles(root, { include: ['web/**'] }).files.map((f) => f.path), ['web/src/a.ts']);
    // Base apontando para dentro da pasta pesada: percorre.
    assert.deepEqual(collectFiles(root, { include: ['web/dist/**'] }).files.map((f) => f.path), ['web/dist/b.js']);
    assert.deepEqual(collectFiles(root, { include: ['web/Build/**'] }).files.map((f) => f.path), ['web/Build/c.js']);
    // `**` sozinho não "aponta" para a pasta: poda.
    assert.deepEqual(collectFiles(root, { include: ['**'] }).files.map((f) => f.path), ['web/src/a.ts']);
  } finally { rm(root); }
});

test('D-059/D-055: segredos continuam fora mesmo com include explícito de pasta pesada', () => {
  const root = makeProject({ files: { 'dist/.env': 'S=1', 'dist/ok.js': 'ok', 'dist/server.key': 'k', 'dist/credentials.json': '{}' } });
  try {
    const r = collectFiles(root, { include: ['dist/**'] });
    assert.deepEqual(r.files.map((f) => f.path), ['dist/ok.js']);
    assert.ok(!r.omitted.some((o) => /\.env|key|credentials/.test(o.path)), 'segredos não aparecem nem como omitidos');
  } finally { rm(root); }
});

test('D-060: exclude terminado em /** poda a pasta; outros padrões filtram arquivo a arquivo', () => {
  const root = makeProject({ files: { 'src/a.js': 'a', 'src/gen/g.js': 'g', 'src/gen/deep/h.js': 'h', 'src/b.test.js': 't' } });
  try {
    const seen = [];
    const orig = fs.readdirSync;
    fs.readdirSync = (p, ...rest) => { seen.push(String(p)); return orig(p, ...rest); };
    let names;
    try { names = collectFiles(root, { include: ['src/**'], exclude: ['src/gen/**', '**/*.test.js'] }).files.map((f) => f.path); } finally { fs.readdirSync = orig; }
    assert.deepEqual(names, ['src/a.js']);
    const opened = seen.map((p) => path.relative(root, p).replace(/\\/g, '/'));
    assert.ok(!opened.includes('src/gen'), 'src/gen não deveria ser aberta');
  } finally { rm(root); }
});

/* ---------------- Bloco 2: breakdown, omitidos, filtros pontuais ---------------- */

test('D-065/D-072: breakdown em tokens com os seis campos; template nunca negativo', () => {
  const root = makeProject({ files: { 'src/a.js': 'x'.repeat(400), 'README.md': 'r' } });
  try {
    const p = buildPack(root);
    assert.deepEqual(Object.keys(p.breakdown).sort(), ['decisions', 'diff', 'files', 'last_handoff', 'state', 'template']);
    for (const v of Object.values(p.breakdown)) assert.ok(Number.isInteger(v) && v >= 0);
    assert.ok(p.breakdown.files >= 100);
    assert.equal(p.diff.profile, true);
  } finally { rm(root); }
});

test('D-065: omitidos trazem motivo size/binary; secretos nunca aparecem', () => {
  const root = makeProject({ files: { 'src/ok.js': 'ok', 'src/big.js': 'x'.repeat(250_000), 'src/bin.dat': 'a\u0000b', 'src/.env': 'S=1' } });
  try {
    const p = buildPack(root, { profile: 'default' });
    assert.deepEqual(p.files.map((f) => f.path), ['src/ok.js']);
    assert.deepEqual(p.omitted, [{ path: 'src/big.js', reason: 'size' }, { path: 'src/bin.dat', reason: 'binary' }]);
  } finally { rm(root); }
});

test('D-056/D-066/D-072: exclude_files efêmero, com separadores normalizados e aviso de desconhecidos', () => {
  const root = makeProject({ files: { 'src/a.js': 'a'.repeat(400), 'src/sub/b.js': 'b'.repeat(800), 'README.md': 'r' } });
  const before = fs.readFileSync(pipelinePath(root, 'project.json'), 'utf8');
  try {
    const full = buildPack(root);
    const p = buildPack(root, { excludeFiles: ['.\\src\\sub\\b.js', './src/a.js', 'nao/existe.js'] });
    assert.deepEqual(p.files.map((f) => f.path), ['README.md']);
    assert.deepEqual(p.excluded.map((f) => f.path).sort(), ['src/a.js', 'src/sub/b.js']);
    assert.ok(p.excluded.every((f) => f.tokens > 0));
    assert.deepEqual(p.unknownExcludes, ['nao/existe.js']);
    assert.ok(p.tokens < full.tokens);
    assert.doesNotMatch(p.text, /### src\/a\.js/);
    assert.equal(fs.readFileSync(pipelinePath(root, 'project.json'), 'utf8'), before, 'project.json intacto');
  } finally { rm(root); }
});

test('D-066: includeDiff=false omite o diff; true não liga o que o perfil desliga', () => {
  const root = makeProject({ files: { 'src/a.js': 'um\n' } });
  try {
    git(root, 'init', '-q'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'b');
    fs.writeFileSync(path.join(root, 'src/a.js'), 'dois\n');
    const on = buildPack(root);
    assert.match(on.text, /## Diff/);
    assert.equal(on.diff.included, true);
    const off = buildPack(root, { includeDiff: false });
    assert.doesNotMatch(off.text, /## Diff/);
    assert.deepEqual(off.diff, { profile: true, included: false });
    assert.equal(off.breakdown.diff, 0);
    // Perfil sem diff: includeDiff:true não força.
    const proj = JSON.parse(fs.readFileSync(pipelinePath(root, 'project.json'), 'utf8'));
    proj.profiles.default.diff = false;
    fs.writeFileSync(pipelinePath(root, 'project.json'), JSON.stringify(proj));
    const forced = buildPack(root, { includeDiff: true });
    assert.equal(forced.diff.included, false);
    assert.doesNotMatch(forced.text, /não é um repositório/);
  } finally { rm(root); }
});

test('D-070: a nota de anexo fica no topo do prompt, mesmo com template sem {{state}}', () => {
  const root = makeProject({ files: { 'src/a.js': 'a' } });
  try {
    fs.writeFileSync(pipelinePath(root, 'templates/previa.md'), '# Só instruções\n\n{{required_sections}}\n');
    const p = buildPack(root, { attachment: 'demo.md' });
    assert.match(p.text, /^> O contexto completo/);
    assert.match(p.text, /demo\.md/);
    assert.match(p.text, /Só instruções/);
    assert.doesNotMatch(p.text, /## STATE/);
  } finally { rm(root); }
});

test('D-066/D-076: Dropzone usa os mesmos filtros do pacote; metadados só fora do repositório (D-092)', () => {
  const root = makeProject({ files: { 'src/a.js': 'a'.repeat(400), 'src/b.js': 'b'.repeat(400) } });
  const env = withHome();
  try {
    const r = saveToDropzone(root, { excludeFiles: ['src/a.js'] }, env);
    const content = fs.readFileSync(r.path, 'utf8');
    assert.doesNotMatch(content, /### src\/a\.js/);
    assert.match(content, /### src\/b\.js/);
    assert.equal(r.files, 1);
    assert.equal(r.excluded, 1);
    assert.match(r.prompt, /^> O contexto completo/);
    assert.deepEqual(fs.readdirSync(path.dirname(r.path)).sort(), ['demo.md', 'demo.meta.json'], 'D-092: .md + .meta.json globais');
    assert.equal(r.meta.excluded_count, 1);
    assert.deepEqual(fs.readdirSync(root).filter((n) => /meta|dropzone/i.test(n)), [], 'nada de sidecar dentro do repositório');
    assert.equal(buildPack(root, { excludeFiles: ['src/a.js'] }).tokens, r.tokens.full);
  } finally { rm(root); rm(env.AIHUB_HOME); }
});

test('CLI: --exclude-file (repetível), --no-diff e --xray (sem copiar nem salvar)', async () => {
  const root = makeProject({ files: { 'src/a.js': 'a'.repeat(4000), 'src/b.js': 'b'.repeat(400) } });
  const env = withHome();
  try {
    const x = await cli(['pack', '--xray', '--no-copy'], env, root);
    assert.equal(x.code, 0, x.err);
    assert.match(x.out, /Raio-X/);
    assert.match(x.out, /Estado da tarefa/);
    assert.match(x.out, /src\/a\.js/);
    assert.equal(fs.existsSync(env.AIHUB_CLIPBOARD_FILE), false, 'xray não copia');
    const packsDir = path.join(pipelinePath(root, 'tasks'), fs.readdirSync(pipelinePath(root, 'tasks'))[0], 'packs');
    assert.equal(fs.existsSync(path.join(packsDir, 'previa.md')), false, 'xray não salva');

    const j = JSON.parse((await cli(['pack', '--xray', '--json', '--exclude-file', 'src/a.js', '--exclude-file', 'nada.js', '--no-diff'], env, root)).out);
    assert.deepEqual(j.top_files.map((f) => f.path), ['src/b.js']);
    assert.deepEqual(j.excluded.map((f) => f.path), ['src/a.js']);
    assert.deepEqual(j.unknown_excludes, ['nada.js']);
    assert.equal(j.diff.included, false);

    const w = await cli(['pack', '--no-copy', '--exclude-file', 'inexistente.js'], env, root);
    assert.match(w.err, /AVISO: --exclude-file ignorado.*inexistente\.js/);
    assert.equal(w.code, 0);

    const dz = await cli(['pack', '--dropzone', '--no-copy', '--json', '--exclude-file', 'src/a.js'], env, root);
    assert.equal(dz.code, 0, dz.err);
    assert.doesNotMatch(fs.readFileSync(JSON.parse(dz.out).path, 'utf8'), /### src\/a\.js/);
  } finally { rm(root); rm(env.AIHUB_HOME); }
});

test('padrões: `\\` comum vira `/`, mas escape de curinga é preservado (nomes com caracteres especiais)', async () => {
  const { normalizePattern } = await import('../src/core/packer.js');
  const { checkProfiles } = await import('../src/core/profiles.js');
  assert.equal(normalizePattern('web\\src\\**'), 'web/src/**');
  assert.equal(normalizePattern('a\\[1\\].ts'), 'a\\[1\\].ts');
  assert.deepEqual(checkProfiles({ p: { include: ['**'], exclude: ['a\\[1\\].ts', '.\\x\\y.js'] } }).p.exclude, ['a\\[1\\].ts', 'x/y.js']);
  const root = makeProject({ files: { 'src/a[1].ts': 'a', 'src/b.ts': 'b' } });
  try {
    const f = collectFiles(root, { include: ['src/**'], exclude: ['src/a\\[1\\].ts'] }).files.map((x) => x.path);
    assert.deepEqual(f, ['src/b.ts']);
  } finally { rm(root); }
});
