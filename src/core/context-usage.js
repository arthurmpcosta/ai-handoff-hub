import { listTasks, loadTaskPipeline } from './task.js';
import { loadPipeline } from './pipeline.js';

/**
 * Tarefas abertas com a pipeline congelada (snapshot) de cada uma. Perfis e templates são "vivos"
 * (D-063): quem decide o que uma tarefa usa é o snapshot dela, não a pipeline atual. `error` registra
 * tarefa cujo snapshot não pôde ser lido: nunca é tratado como "sem uso".
 */
export function openTaskSnapshots(root) {
  return listTasks(root)
    .filter((t) => t.status === 'open')
    .map((t) => {
      try {
        return { id: t.id, title: t.title, pipeline_version: t.pipeline_version, active: Boolean(t.active), current_stage: t.current_stage ?? null, pipeline: loadTaskPipeline(root, t.id), error: null };
      } catch (e) {
        return { id: t.id, title: t.title, pipeline_version: t.pipeline_version, active: Boolean(t.active), current_stage: t.current_stage ?? null, pipeline: null, error: e.message };
      }
    });
}

/**
 * Referências a algo (perfil ou template) na pipeline atual e nos snapshots das tarefas abertas.
 * `pick(stage)` devolve o valor referenciado pela etapa; `match` é o valor procurado.
 */
export function findReferences(root, pick, match) {
  const current = loadPipeline(root);
  const pipelineRefs = current.stages.filter((s) => pick(s) === match).map((s) => ({ id: s.id, label: s.label }));
  const unreadable = [];
  const tasks = [];
  for (const t of openTaskSnapshots(root)) {
    if (!t.pipeline) { unreadable.push({ id: t.id, title: t.title, error: t.error }); continue; }
    const stages = t.pipeline.stages.filter((s) => pick(s) === match).map((s) => ({ id: s.id, label: s.label, current: s.id === t.current_stage }));
    if (stages.length) tasks.push({ id: t.id, title: t.title, pipeline_version: t.pipeline_version, active: t.active, stages });
  }
  return { pipeline: pipelineRefs, tasks, unreadable };
}
