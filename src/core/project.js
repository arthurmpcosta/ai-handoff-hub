import path from 'node:path';
import { PIPELINE_DIR, pipelinePath } from './paths.js';
import { exists, readJson, writeJson, validateSchema, AihubError } from './fsutil.js';

/** Sobe a partir de `cwd` até achar .ai-pipeline/project.json. */
export function findProjectRoot(cwd = process.cwd()) {
  let dir = path.resolve(cwd);
  for (;;) {
    if (exists(path.join(dir, PIPELINE_DIR, 'project.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function requireProjectRoot(cwd) {
  const root = findProjectRoot(cwd);
  if (!root) throw new AihubError('Nenhum projeto encontrado aqui (sem .ai-pipeline/project.json). Rode `aihub init`.', 'no_project');
  return root;
}

export function loadProject(root) {
  const data = readJson(pipelinePath(root, 'project.json'));
  const errs = validateSchema('project', data);
  if (errs.length) throw new AihubError(`project.json inválido: ${errs.join('; ')}`, 'invalid_project');
  return data;
}

export function saveProject(root, project) {
  const errs = validateSchema('project', project);
  if (errs.length) throw new AihubError(`project.json inválido: ${errs.join('; ')}`, 'invalid_project');
  writeJson(pipelinePath(root, 'project.json'), project);
}

export function slugify(text) {
  return String(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
