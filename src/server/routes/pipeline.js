import fs from 'node:fs';
import path from 'node:path';
import { pipelinePath, globalDir } from '../../core/paths.js';
import { loadPipeline, savePipeline, checkPipeline, loadPreset, savePreset } from '../../core/pipeline.js';
import { loadProject } from '../../core/project.js';
import { generateContract, writeContract, contractOutdated } from '../../core/contract.js';
import { listTasks, readTask } from '../../core/task.js';
import { readText } from '../../core/fsutil.js';
import { TOOL_ROOT } from '../../core/paths.js';
import { HttpError } from '../http.js';

function presetNames(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)) : [];
}

export function register(router, app) {
  const { env } = app;

  // Validação sem salvar (Editor e Wizard). `profiles` opcional: valida referências de perfil.
  router.add('POST', '/api/pipeline/validate', ({ body }) => {
    const profiles = body.profiles ?? null;
    const errors = checkPipeline(body.pipeline ?? {}, profiles ? { profiles } : null);
    return { ok: errors.length === 0, errors };
  });

  router.add('GET', '/api/presets', () => {
    const global = presetNames(path.join(globalDir(env), 'presets', 'pipelines')).map((name) => ({ name, source: 'global' }));
    const builtin = presetNames(path.join(TOOL_ROOT, 'templates', 'pipelines'))
      .filter((n) => !global.some((g) => g.name === n))
      .map((name) => ({ name, source: 'builtin' }));
    return { presets: [...global, ...builtin].map((p) => ({ ...p, stages: loadPreset(p.name, env).stages.length })) };
  });
  router.add('GET', '/api/presets/:name', ({ params }) => ({ name: params.name, pipeline: loadPreset(params.name, env) }));

  router.add('GET', '/api/projects/:slug/pipeline', ({ root }) => {
    const project = loadProject(root);
    const pipeline = loadPipeline(root);
    return { pipeline, profiles: project.profiles, contract: { version: project.contract_version ?? null, outdated: contractOutdated(project, pipeline) } };
  });

  // Salvar é explícito. Tarefas abertas mantêm o snapshot da versão antiga (D-011); informamos quais.
  router.add('PUT', '/api/projects/:slug/pipeline', async ({ params, root, body }) => {
    const project = loadProject(root);
    const errors = checkPipeline(body.pipeline ?? {}, project);
    if (errors.length) throw new HttpError(422, 'invalid_pipeline', 'Pipeline inválida.', { errors });
    const saved = await app.locked(root, () => savePipeline(root, body.pipeline, project));
    const keepOld = listTasks(root)
      .filter((t) => t.status === 'open' && readTask(root, t.id).data.pipeline_version < saved.version)
      .map((t) => ({ id: t.id, pipeline_version: readTask(root, t.id).data.pipeline_version }));
    return { pipeline: saved, tasks_on_older_version: keepOld, contract: { version: project.contract_version ?? null, outdated: contractOutdated(project, saved) } };
  });

  router.add('POST', '/api/projects/:slug/pipeline/preset', ({ root, body }) => {
    const file = savePreset(String(body.name ?? ''), loadPipeline(root), env);
    return { status: 201, body: { name: body.name, path: file } };
  });

  // Contrato: GET só lê; regenerar é ação explícita (grava CONTRACT.md e a versão usada).
  router.add('GET', '/api/projects/:slug/contract', ({ root, query }) => {
    const project = loadProject(root);
    const pipeline = loadPipeline(root);
    const file = pipelinePath(root, 'CONTRACT.md');
    return {
      // fresh=1: contrato gerado agora da pipeline atual, sem gravar (a UI o copia antes de confirmar a regeneração)
      text: query.get('fresh') === '1' || !fs.existsSync(file) ? generateContract(project, pipeline) : readText(file),
      version: project.contract_version ?? null,
      pipeline_version: pipeline.version,
      outdated: contractOutdated(project, pipeline),
    };
  });
  router.add('POST', '/api/projects/:slug/contract/regenerate', async ({ root }) => {
    const pipeline = loadPipeline(root);
    const text = await app.locked(root, () => writeContract(root, pipeline));
    return { text, version: pipeline.version, pipeline_version: pipeline.version, outdated: false };
  });
}
