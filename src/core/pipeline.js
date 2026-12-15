import path from 'node:path';
import { pipelinePath, TOOL_ROOT, globalDir } from './paths.js';
import { exists, readJson, writeJson, validateSchema, AihubError } from './fsutil.js';
import { ensureTemplates } from './templates.js';

export function loadPipeline(root) {
  const p = readJson(pipelinePath(root, 'pipeline.json'));
  const errs = checkPipeline(p);
  if (errs.length) throw new AihubError(`pipeline.json inválido: ${errs.join('; ')}`, 'invalid_pipeline');
  return p;
}

/** Schema + regras que o schema não cobre (ids únicos, perfis existentes). */
export function checkPipeline(p, project = null) {
  const errs = validateSchema('pipeline', p);
  if (errs.length) return errs;
  const seen = new Set();
  for (const s of p.stages) {
    if (seen.has(s.id)) errs.push(`id de etapa duplicado: ${s.id}`);
    seen.add(s.id);
    if (project && !project.profiles[s.context_profile]) errs.push(`etapa ${s.id}: perfil inexistente "${s.context_profile}"`);
  }
  return errs;
}

const strip = (p) => JSON.stringify(p.stages);

/** Salva a pipeline; se as etapas mudaram, incrementa `version` (D-011). */
export function savePipeline(root, next, project = null) {
  const errs = checkPipeline(next, project);
  if (errs.length) throw new AihubError(`pipeline inválida: ${errs.join('; ')}`, 'invalid_pipeline', errs);
  const current = exists(pipelinePath(root, 'pipeline.json')) ? readJson(pipelinePath(root, 'pipeline.json')) : null;
  const out = { ...next };
  if (current) out.version = strip(current) === strip(next) ? current.version : current.version + 1;
  writeJson(pipelinePath(root, 'pipeline.json'), out);
  ensureTemplates(root, out); // D-068: cria os templates ausentes, sem sobrescrever os existentes
  return out;
}

export const getStage = (pipeline, id) => pipeline.stages.find((s) => s.id === id) ?? null;

/** Próxima etapa: `override` (campo `next` do handoff) ou a seguinte na ordem; null = fim. */
export function nextStageId(pipeline, currentId, override = null) {
  if (override) {
    if (!getStage(pipeline, override)) throw new AihubError(`next "${override}" não existe na pipeline.`, 'bad_next');
    return override;
  }
  const i = pipeline.stages.findIndex((s) => s.id === currentId);
  if (i < 0) throw new AihubError(`Etapa "${currentId}" não existe na pipeline.`, 'bad_stage');
  return pipeline.stages[i + 1]?.id ?? null;
}

export function previousStageId(pipeline, currentId) {
  const i = pipeline.stages.findIndex((s) => s.id === currentId);
  return i > 0 ? pipeline.stages[i - 1].id : null;
}

const presetsDir = (env) => path.join(globalDir(env), 'presets', 'pipelines');
const BUILTIN = path.join(TOOL_ROOT, 'templates', 'pipelines');

/** Preset por nome (global ou embutido) ou caminho de arquivo. */
export function loadPreset(nameOrPath, env = process.env) {
  const candidates = [
    nameOrPath,
    path.join(presetsDir(env), `${nameOrPath}.json`),
    path.join(BUILTIN, `${nameOrPath}.json`),
  ];
  const file = candidates.find((c) => c.endsWith('.json') && exists(c)) ?? candidates.slice(1).find(exists);
  if (!file) throw new AihubError(`Preset "${nameOrPath}" não encontrado.`, 'no_preset');
  const p = readJson(file);
  const errs = checkPipeline(p);
  if (errs.length) throw new AihubError(`Preset inválido: ${errs.join('; ')}`, 'invalid_pipeline');
  return p;
}

export function savePreset(name, pipeline, env = process.env) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new AihubError('Nome de preset inválido (use a-z, 0-9 e hífen).', 'bad_name');
  const file = path.join(presetsDir(env), `${name}.json`);
  writeJson(file, pipeline);
  return file;
}
