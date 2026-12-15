import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PIPELINE_DIR, pipelinePath } from '../../core/paths.js';
import { exists } from '../../core/fsutil.js';
import { listProjects, registerProject, touchProject, findProject, loadRegistry } from '../../core/registry.js';
import { loadProject, slugify } from '../../core/project.js';
import { scaffoldProject, DEFAULT_PROFILES } from '../../core/scaffold.js';
import { loadPipeline, loadPreset } from '../../core/pipeline.js';
import { listTasks } from '../../core/task.js';
import { HttpError } from '../http.js';
import { buildWorkspace } from '../workspace.js';

const hasProject = (dir) => exists(path.join(dir, PIPELINE_DIR, 'project.json'));

function absDir(input) {
  if (typeof input !== 'string' || !input.trim()) throw new HttpError(400, 'bad_args', 'Informe o caminho da pasta.');
  const p = path.resolve(input.trim());
  if (!path.isAbsolute(input.trim())) throw new HttpError(400, 'bad_args', 'O caminho precisa ser absoluto.');
  return p;
}

/** Validações do passo 1 do Wizard: existência, permissão, colisão de slug, projeto já inicializado. */
export function validateProjectPath(input, slug, env) {
  const errors = [];
  let p;
  try {
    p = absDir(input);
  } catch (e) {
    return { ok: false, errors: [{ field: 'path', code: e.code, message: e.message }], suggested: null };
  }
  let isDir = false;
  try {
    isDir = fs.statSync(p).isDirectory();
  } catch { /* inexistente */ }
  if (!isDir) errors.push({ field: 'path', code: 'not_a_directory', message: 'A pasta não existe ou não é um diretório.' });
  else {
    try {
      fs.accessSync(p, fs.constants.R_OK | fs.constants.W_OK);
    } catch {
      errors.push({ field: 'path', code: 'no_permission', message: 'Sem permissão de leitura/escrita nesta pasta.' });
    }
  }
  const already = isDir && hasProject(p);
  if (already) errors.push({ field: 'path', code: 'already_initialized', message: 'A pasta já tem .ai-pipeline/. Use "Abrir projeto".' });
  const suggestedSlug = slugify(path.basename(p));
  const finalSlug = slug ?? suggestedSlug;
  if (slug != null && !/^[a-z0-9][a-z0-9-]*$/.test(slug)) errors.push({ field: 'slug', code: 'bad_slug', message: 'Slug inválido (use a-z, 0-9 e hífen).' });
  const clash = loadRegistry(env).projects.find((x) => x.slug === finalSlug && path.resolve(x.path).toLowerCase() !== p.toLowerCase());
  if (clash) errors.push({ field: 'slug', code: 'slug_collision', message: `O slug "${finalSlug}" já está em uso por ${clash.path}.` });
  return { ok: errors.length === 0, errors, already_initialized: Boolean(already), suggested: { name: path.basename(p), slug: suggestedSlug } };
}

function listDrives() {
  if (process.platform !== 'win32') return ['/'];
  const out = [];
  for (let c = 65; c <= 90; c++) {
    const d = `${String.fromCharCode(c)}:\\`;
    if (fs.existsSync(d)) out.push(d);
  }
  return out;
}

export function register(router, app) {
  const { env } = app;

  router.add('GET', '/api/projects', () => {
    const projects = listProjects(env).map((p) => {
      const base = { slug: p.slug, name: p.name, path: p.path, last_access: p.last_access };
      if (!hasProject(p.path)) return { ...base, available: false, active_task: null };
      try {
        const proj = loadProject(p.path);
        const t = listTasks(p.path).find((x) => x.active);
        return { ...base, available: true, active_task: t ? { id: t.id, title: t.title } : null, name: proj.name };
      } catch {
        return { ...base, available: false, active_task: null };
      }
    });
    return { projects, last: projects.find((p) => p.available)?.slug ?? null };
  });

  router.add('GET', '/api/projects/:slug', ({ root }) => buildWorkspace(root, { terminal: app.terminal }));
  router.add('GET', '/api/projects/:slug/workspace', ({ root }) => buildWorkspace(root, { terminal: app.terminal }));

  // Abrir = marcar como recente (e devolver o retrato do Workspace).
  router.add('POST', '/api/projects/:slug/open', ({ params, root }) => {
    touchProject(params.slug, env);
    return buildWorkspace(root, { terminal: app.terminal });
  });

  // Abrir pasta existente: só registra se já houver .ai-pipeline/ (002 §5.2); senão, o Wizard.
  router.add('POST', '/api/projects/register', ({ body }) => {
    const p = absDir(body.path);
    if (!hasProject(p)) {
      throw new HttpError(409, 'needs_wizard', 'A pasta não tem .ai-pipeline/. Crie o projeto pelo assistente.', { suggested: { name: path.basename(p), slug: slugify(path.basename(p)) } });
    }
    const proj = loadProject(p);
    const entry = registerProject({ slug: proj.slug, name: proj.name, path: p }, env);
    app.sse.broadcast('*', 'projects', { slug: proj.slug });
    return { project: entry };
  });

  router.add('POST', '/api/projects/validate', ({ body }) => validateProjectPath(body.path, body.slug, env));

  // Wizard, passo 4: cria .ai-pipeline/ e registra. Pipeline: objeto, preset ou duplicada de outro projeto.
  router.add('POST', '/api/projects', ({ body }) => {
    const check = validateProjectPath(body.path, body.slug, env);
    if (!check.ok) throw new HttpError(422, 'invalid_project', 'Dados do projeto inválidos.', { errors: check.errors });
    const root = absDir(body.path);
    let pipeline;
    if (body.pipeline) pipeline = body.pipeline;
    else if (body.preset) pipeline = loadPreset(body.preset, env);
    else if (body.duplicate_from) {
      const src = findProject(body.duplicate_from, env);
      if (!src) throw new HttpError(404, 'unknown_project', `Projeto "${body.duplicate_from}" não encontrado.`);
      pipeline = { ...loadPipeline(src.path), version: 1 };
    }
    const r = scaffoldProject(root, {
      name: body.name || undefined,
      slug: body.slug || undefined,
      pipeline,
      profiles: body.profiles ?? DEFAULT_PROFILES,
      claudeMd: body.claude_md === true, // D-024: só com autorização explícita
    });
    const entry = registerProject({ slug: r.slug, name: r.name, path: root }, env);
    app.sse.broadcast('*', 'projects', { slug: r.slug });
    return { status: 201, body: { project: entry, created: r.created, skipped: r.skipped, claude_md: r.claudeMd, contract: fs.readFileSync(pipelinePath(root, 'CONTRACT.md'), 'utf8') } };
  });

  // Navegador de pastas do servidor (Wizard, passo 1). Só diretórios; nenhum conteúdo de arquivo.
  router.add('GET', '/api/fs/browse', ({ query }) => {
    const roots = listDrives();
    const home = os.homedir();
    const raw = query.get('path');
    if (raw === '') return { path: '', parent: null, entries: roots.map((r) => ({ name: r, path: r, is_project: false })), roots, home };
    const dir = raw ? absDir(raw) : home;
    let ents;
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      throw new HttpError(e.code === 'ENOENT' ? 404 : 403, 'cannot_read_dir', `Não foi possível ler a pasta: ${e.code ?? 'erro'}.`);
    }
    const parent = path.dirname(dir) === dir ? (process.platform === 'win32' ? '' : null) : path.dirname(dir);
    const entries = ents
      .filter((e) => e.isDirectory())
      .map((e) => ({ name: e.name, path: path.join(dir, e.name), hidden: e.name.startsWith('.') }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 500)
      .map((e) => ({ ...e, is_project: hasProject(e.path) }));
    return { path: dir, parent, entries, roots, home, is_project: hasProject(dir) };
  });

  // Contexto do terminal (enviado pela CLI): base do alerta de divergência.
  router.add('POST', '/api/terminal', ({ body }) => {
    if (typeof body.slug !== 'string' || typeof body.path !== 'string') throw new HttpError(400, 'bad_args', 'slug e path obrigatórios.');
    app.terminal = { slug: body.slug, path: body.path, at: new Date().toISOString() };
    app.sse.broadcast('*', 'terminal', { terminal: { ...app.terminal } });
    return { ok: true };
  });
  router.add('GET', '/api/terminal', () => ({ terminal: app.terminal }));
}
