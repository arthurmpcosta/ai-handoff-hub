import fs from 'node:fs';
import path from 'node:path';
import { pipelinePath } from './paths.js';
import { exists, readText, writeFileAtomic, readJson, writeJson, validateSchema, AihubError } from './fsutil.js';
import { parseFrontmatter, stringifyFrontmatter } from './frontmatter.js';
import { loadPipeline, getStage, checkPipeline } from './pipeline.js';
import { loadProject, saveProject, slugify } from './project.js';

export const tasksDir = (root) => pipelinePath(root, 'tasks');

function taskDirNames(root) {
  const d = tasksDir(root);
  return exists(d) ? fs.readdirSync(d).filter((n) => /^T-\d{3,}-/.test(n)) : [];
}

export const taskIdOfDir = (name) => /^(T-\d{3,})-/.exec(name)?.[1] ?? null;

export function taskDir(root, id) {
  const name = taskDirNames(root).find((n) => taskIdOfDir(n) === id);
  if (!name) throw new AihubError(`Tarefa ${id} não encontrada.`, 'no_task');
  return path.join(tasksDir(root), name);
}

export function readTask(root, id) {
  const dir = taskDir(root, id);
  const file = path.join(dir, 'task.md');
  if (!exists(file)) throw new AihubError(`${id}: task.md ausente.`, 'no_task_file');
  const { data, body } = parseFrontmatter(readText(file));
  const errs = data ? validateSchema('task', data) : ['frontmatter ausente'];
  if (errs.length) throw new AihubError(`${id}: task.md inválido: ${errs.join('; ')}`, 'invalid_task');
  return { dir, data, body };
}

export function writeTask(root, id, data, body) {
  const dir = taskDir(root, id);
  const errs = validateSchema('task', data);
  if (errs.length) throw new AihubError(`task.md inválido: ${errs.join('; ')}`, 'invalid_task');
  writeFileAtomic(path.join(dir, 'task.md'), stringifyFrontmatter(data, body));
}

export function listTasks(root) {
  const project = loadProject(root);
  return taskDirNames(root)
    .map((n) => taskIdOfDir(n))
    .filter((id) => exists(path.join(taskDir(root, id), 'task.md')))
    .sort()
    .map((id) => ({ ...readTask(root, id).data, active: project.active_task === id }));
}

/** Handoffs da tarefa (NNN-<etapa>-<ferramenta>.md), em ordem. Inclui os legados. */
export function listHandoffs(root, id) {
  const dir = path.join(taskDir(root, id), 'handoffs');
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{3}-.+\.md$/.test(f)).sort();
}

/** Pipeline congelada na criação da tarefa (003, ponto 8). Sem snapshot: usa a atual. */
export function loadTaskPipeline(root, id) {
  const f = path.join(taskDir(root, id), 'pipeline.snapshot.json');
  if (!exists(f)) return loadPipeline(root);
  const p = readJson(f);
  const errs = checkPipeline(p);
  if (errs.length) throw new AihubError(`pipeline.snapshot.json inválido: ${errs.join('; ')}`, 'invalid_pipeline');
  return p;
}

/**
 * Cria a tarefa. `id` explícito permite adotar uma pasta existente sem task.md
 * (ex.: T-001-mvp já com handoffs). Foca a tarefa criada (D-023).
 */
export function createTask(root, { title: rawTitle, slug, id, startStage, goal = '' }) {
  // D-074: tira prefixo redundante de ID ("T-003 — Título"), mas o título continua obrigatório depois da limpeza.
  const title = String(rawTitle ?? '').trim().replace(/^T-\d{3,}\s*[-—:]\s*/, '').trim();
  if (!title) throw new AihubError('Título da tarefa obrigatório.', 'bad_args');
  const project = loadProject(root);
  const pipeline = loadPipeline(root);
  const names = taskDirNames(root);
  const nextNum = Math.max(0, ...names.map((n) => Number(taskIdOfDir(n).slice(2)))) + 1;
  const taskId = id ?? `T-${String(nextNum).padStart(3, '0')}`;
  if (!/^T-\d{3,}$/.test(taskId)) throw new AihubError(`ID de tarefa inválido: ${taskId}`, 'bad_args');
  const existing = names.find((n) => taskIdOfDir(n) === taskId);
  let dirName = existing;
  if (existing) {
    if (exists(path.join(tasksDir(root), existing, 'task.md'))) throw new AihubError(`${taskId} já existe.`, 'task_exists');
  } else {
    dirName = `${taskId}-${slug ? slugify(slug) : slugify(title) || 'tarefa'}`;
  }
  const stageId = startStage ?? pipeline.stages[0].id;
  if (!getStage(pipeline, stageId)) throw new AihubError(`Etapa inicial "${stageId}" não existe.`, 'bad_stage');

  const dir = path.join(tasksDir(root), dirName);
  fs.mkdirSync(path.join(dir, 'handoffs'), { recursive: true });
  const legacy = existing ? listHandoffsIn(dir) : [];
  const data = {
    id: taskId,
    title,
    status: 'open',
    pipeline_version: pipeline.version,
    current_stage: stageId,
    created_at: new Date().toISOString(),
    ...(legacy.length ? { legacy_handoffs: legacy } : {}),
  };
  const errs = validateSchema('task', data);
  if (errs.length) throw new AihubError(`task inválida: ${errs.join('; ')}`, 'invalid_task');
  writeJson(path.join(dir, 'pipeline.snapshot.json'), pipeline);
  writeFileAtomic(path.join(dir, 'task.md'), stringifyFrontmatter(data, `# ${taskId} — ${title}\n\n## Objetivo\n\n${goal || '(descreva o objetivo)'}\n`));
  saveProject(root, { ...project, active_task: taskId });
  return { id: taskId, dir, data };
}

function listHandoffsIn(dir) {
  const d = path.join(dir, 'handoffs');
  return exists(d) ? fs.readdirSync(d).filter((f) => /^\d{3}-.+\.md$/.test(f)).sort() : [];
}

export function switchTask(root, id) {
  readTask(root, id);
  const project = loadProject(root);
  saveProject(root, { ...project, active_task: id });
}

export function closeTask(root, id, status = 'closed') {
  const t = readTask(root, id);
  writeTask(root, id, { ...t.data, status }, t.body);
  const project = loadProject(root);
  if (project.active_task === id) {
    const other = listTasks(root).find((x) => x.status === 'open' && x.id !== id);
    saveProject(root, { ...project, active_task: other?.id ?? null });
  }
}

/**
 * Reabre uma tarefa e a coloca em foco (D-041/D-047). `closed` mantém etapa e snapshot; `done` (current_stage null)
 * volta para a última etapa do snapshot. Não reinicia a pipeline, não cria snapshot, não apaga handoffs.
 */
export function reopenTask(root, id) {
  const t = readTask(root, id);
  let stage = t.data.current_stage;
  if (t.data.status === 'done' || !stage) {
    const pipeline = loadTaskPipeline(root, id);
    stage = pipeline.stages.at(-1).id;
  }
  if (t.data.status !== 'open' || stage !== t.data.current_stage) writeTask(root, id, { ...t.data, status: 'open', current_stage: stage }, t.body);
  saveProject(root, { ...loadProject(root), active_task: id });
  return { id, from: t.data.status, current_stage: stage };
}

/** Tarefa em foco ou erro claro. */
export function requireActiveTask(root) {
  const { active_task } = loadProject(root);
  if (!active_task) throw new AihubError('Nenhuma tarefa em foco. Use `aihub task new "<título>"`.', 'no_active_task');
  return { id: active_task, ...readTask(root, active_task) };
}
