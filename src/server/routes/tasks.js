import fs from 'node:fs';
import path from 'node:path';
import { createTask, listTasks, switchTask, closeTask, reopenTask, readTask, loadTaskPipeline, taskDir, listHandoffs } from '../../core/task.js';
import { readDecisions, refreshState } from '../../core/state-writer.js';
import { loadProject } from '../../core/project.js';
import { pipelinePath } from '../../core/paths.js';
import { exists, readText } from '../../core/fsutil.js';
import { HttpError } from '../http.js';
import { historyOf, buildWorkspace } from '../workspace.js';

const TASK_ID = /^T-\d{3,}$/;
const checkId = (id) => {
  if (!TASK_ID.test(id)) throw new HttpError(400, 'bad_args', 'ID de tarefa inválido.');
  return id;
};

export function register(router, app) {
  const ws = (root) => buildWorkspace(root, { terminal: app.terminal, env: app.env });

  router.add('GET', '/api/projects/:slug/tasks', ({ root }) => ({ tasks: listTasks(root) }));

  router.add('POST', '/api/projects/:slug/tasks', async ({ root, body }) => {
    const t = await app.locked(root, () => {
      const created = createTask(root, { title: String(body.title ?? '').trim(), slug: body.slug, goal: body.goal });
      refreshState(root, { resetNext: true });
      return created;
    });
    return { status: 201, body: { task: t.data, workspace: ws(root) } };
  });

  router.add('GET', '/api/projects/:slug/tasks/:id', ({ root, params }) => {
    const id = checkId(params.id);
    const t = readTask(root, id);
    return { task: t.data, body: t.body, pipeline: loadTaskPipeline(root, id), history: historyOf(root, id), active: loadProject(root).active_task === id };
  });

  // Histórico da tarefa (mais recente primeiro) e leitura do handoff original, sem reformatar.
  router.add('GET', '/api/projects/:slug/tasks/:id/handoffs', ({ root, params }) => ({ task: checkId(params.id), handoffs: historyOf(root, params.id) }));
  router.add('GET', '/api/projects/:slug/tasks/:id/handoffs/:file', ({ root, params }) => {
    const id = checkId(params.id);
    if (!listHandoffs(root, id).includes(params.file)) throw new HttpError(404, 'no_handoff', 'Handoff não encontrado.');
    const content = readText(path.join(taskDir(root, id), 'handoffs', params.file));
    return { task: id, file: params.file, content };
  });

  // Troca de foco (D-023): 1 tarefa em foco por vez.
  router.add('POST', '/api/projects/:slug/tasks/:id/focus', async ({ root, params }) => {
    const id = checkId(params.id);
    await app.locked(root, () => {
      switchTask(root, id);
      refreshState(root, { resetNext: true });
    });
    return ws(root);
  });
  router.add('POST', '/api/projects/:slug/tasks/:id/close', async ({ root, params }) => {
    const id = checkId(params.id);
    await app.locked(root, () => {
      closeTask(root, id);
      refreshState(root, { resetNext: true });
    });
    return ws(root);
  });

  router.add('POST', '/api/projects/:slug/tasks/:id/reopen', async ({ root, params }) => {
    const id = checkId(params.id);
    await app.locked(root, () => {
      reopenTask(root, id);
      refreshState(root, { resetNext: true });
    });
    return ws(root);
  });

  // Leitura somente (D-032): a UI nunca escreve em STATE.md/DECISIONS.md.
  router.add('GET', '/api/projects/:slug/decisions', ({ root }) => ({ decisions: readDecisions(root) }));
  router.add('GET', '/api/projects/:slug/state', ({ root }) => {
    const f = pipelinePath(root, 'STATE.md');
    return { text: exists(f) ? fs.readFileSync(f, 'utf8') : '' };
  });
  router.add('GET', '/api/projects/:slug/last-handoff', ({ root }) => {
    const { active_task } = loadProject(root);
    if (!active_task) return { task: null, handoff: null };
    const last = historyOf(root, active_task)[0];
    if (!last) return { task: active_task, handoff: null };
    return { task: active_task, handoff: { ...last, content: readText(path.join(taskDir(root, active_task), 'handoffs', last.file)) } };
  });
}
