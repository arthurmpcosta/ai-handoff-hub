import path from 'node:path';
import { globalDir } from './paths.js';
import { exists, readJson, writeJson, validateSchema, AihubError } from './fsutil.js';

const file = (env) => path.join(globalDir(env), 'projects.json');

export function loadRegistry(env = process.env) {
  const f = file(env);
  if (!exists(f)) return { version: 1, projects: [] };
  const reg = readJson(f);
  const errs = validateSchema('registry', reg);
  if (errs.length) throw new AihubError(`projects.json inválido: ${errs.join('; ')}`, 'invalid_registry');
  return reg;
}

export function saveRegistry(reg, env = process.env) {
  writeJson(file(env), reg);
}

/** Cadastra (ou atualiza) um projeto. Slug único: mesmo slug com outro caminho é erro. */
export function registerProject({ slug, name, path: projectPath }, env = process.env) {
  const reg = loadRegistry(env);
  const abs = path.resolve(projectPath);
  const norm = (p) => path.resolve(p).toLowerCase();
  const same = reg.projects.find((p) => p.slug === slug);
  if (same && norm(same.path) !== norm(abs)) {
    throw new AihubError(`Slug "${slug}" já cadastrado para outro caminho (${same.path}).`, 'slug_collision');
  }
  const entry = { slug, name, path: abs, last_access: new Date().toISOString() };
  reg.projects = reg.projects.filter((p) => p.slug !== slug);
  reg.projects.push(entry);
  saveRegistry(reg, env);
  return entry;
}

export function touchProject(slug, env = process.env) {
  const reg = loadRegistry(env);
  const p = reg.projects.find((x) => x.slug === slug);
  if (!p) return null;
  p.last_access = new Date().toISOString();
  saveRegistry(reg, env);
  return p;
}

/** Projetos do mais recente para o mais antigo. */
export function listProjects(env = process.env) {
  return [...loadRegistry(env).projects].sort((a, b) => b.last_access.localeCompare(a.last_access));
}

export function findProject(slug, env = process.env) {
  return loadRegistry(env).projects.find((p) => p.slug === slug) ?? null;
}
