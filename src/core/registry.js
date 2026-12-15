import path from 'node:path';
import { globalDir, PIPELINE_DIR } from './paths.js';
import { exists, readJson, writeJson, validateSchema, withLock, withLockAsync, AihubError } from './fsutil.js';

const file = (env) => path.join(globalDir(env), 'projects.json');
/** D-089: toda escrita em projects.json passa por este lock (assíncrono no servidor, síncrono na CLI). */
export const registryLockFile = (env = process.env) => path.join(globalDir(env), '.registry.lock');
const REGISTRY_BUSY = 'Outra operação está atualizando a lista de projetos. Tente novamente em instantes.';

export function loadRegistry(env = process.env) {
  const f = file(env);
  if (!exists(f)) return { version: 1, projects: [] };
  const reg = readJson(f);
  const errs = validateSchema('registry', reg);
  if (errs.length) throw new AihubError(`projects.json inválido: ${errs.join('; ')}`, 'invalid_registry');
  return reg;
}

function saveRegistry(reg, env = process.env) {
  writeJson(file(env), reg);
}

const norm = (p) => path.resolve(p).toLowerCase();

// --- mutações puras (SEM lock): quem chama as executa sob o lock do registro ---------------------------------------
function doRegister({ slug, name, path: projectPath }, env) {
  const reg = loadRegistry(env);
  const abs = path.resolve(projectPath);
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

function doTouch(slug, env) {
  const reg = loadRegistry(env);
  const p = reg.projects.find((x) => x.slug === slug);
  if (!p) return null;
  p.last_access = new Date().toISOString();
  saveRegistry(reg, env);
  return p;
}

/** Remove SÓ a entrada do registro (D-086): nenhum arquivo do projeto, .ai-pipeline/ ou Dropzone é tocado. */
function doUnregister(slug, env) {
  const reg = loadRegistry(env);
  const entry = reg.projects.find((p) => p.slug === slug);
  if (!entry) return null;
  reg.projects = reg.projects.filter((p) => p.slug !== slug);
  saveRegistry(reg, env);
  return entry;
}

/**
 * Candidatos a prune (D-090): entradas cuja pasta NÃO tem .ai-pipeline/project.json. project.json inválido ou ilegível
 * não conta (a pasta existe; o usuário decide). Fonte autoritativa para a CLI e a UI — nunca `available:false` isolado.
 */
export function pruneCandidates(env = process.env) {
  return loadRegistry(env).projects.filter((p) => !exists(path.join(p.path, PIPELINE_DIR, 'project.json')));
}

/**
 * Aplica o prune. `slugs` (o conjunto que o usuário confirmou) impede ampliar a remoção em silêncio (D-109): só sai quem está
 * no conjunto E continua sendo candidato agora. Quem se recuperou entra em `skipped`; novos candidatos ficam de fora.
 */
function doPrune(env, slugs) {
  const reg = loadRegistry(env);
  const candidates = new Set(pruneCandidates(env).map((p) => p.slug));
  const wanted = slugs ? new Set(slugs) : candidates;
  const removed = reg.projects.filter((p) => wanted.has(p.slug) && candidates.has(p.slug));
  const skipped = reg.projects.filter((p) => wanted.has(p.slug) && !candidates.has(p.slug));
  if (removed.length) {
    const gone = new Set(removed.map((p) => p.slug));
    reg.projects = reg.projects.filter((p) => !gone.has(p.slug));
    saveRegistry(reg, env);
  }
  return { removed, skipped };
}

// --- CLI: lock síncrono ----------------------------------------------------------------------------------------------
const sync = (env, fn) => withLock(registryLockFile(env), fn);
/** Cadastra (ou atualiza) um projeto. Slug único: mesmo slug com outro caminho é erro. */
export const registerProject = (args, env = process.env) => sync(env, () => doRegister(args, env));
export const touchProject = (slug, env = process.env) => sync(env, () => doTouch(slug, env));
export const unregisterProject = (slug, env = process.env) => sync(env, () => doUnregister(slug, env));
export const pruneProjects = (env = process.env, slugs) => sync(env, () => doPrune(env, slugs));

// --- Servidor: lock assíncrono (D-088) -------------------------------------------------------------------------------
const lazy = (env, fn) => withLockAsync(registryLockFile(env), fn, { message: REGISTRY_BUSY });
export const registerProjectAsync = (args, env = process.env) => lazy(env, () => doRegister(args, env));
export const touchProjectAsync = (slug, env = process.env) => lazy(env, () => doTouch(slug, env));
export const unregisterProjectAsync = (slug, env = process.env) => lazy(env, () => doUnregister(slug, env));
export const pruneProjectsAsync = (env = process.env, slugs) => lazy(env, () => doPrune(env, slugs));

/** Projetos do mais recente para o mais antigo. */
export function listProjects(env = process.env) {
  return [...loadRegistry(env).projects].sort((a, b) => b.last_access.localeCompare(a.last_access));
}

export function findProject(slug, env = process.env) {
  return loadRegistry(env).projects.find((p) => p.slug === slug) ?? null;
}
