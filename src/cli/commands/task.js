import { parse, projectRoot, printJson } from '../args.js';
import { createTask, listTasks, switchTask, closeTask, reopenTask, requireActiveTask } from '../../core/task.js';
import { refreshState } from '../../core/state-writer.js';
import { loadProject } from '../../core/project.js';
import { AihubError } from '../../core/fsutil.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, {
    slug: { type: 'string' }, id: { type: 'string' }, stage: { type: 'string' }, goal: { type: 'string' },
  });
  const root = projectRoot(ctx, values);
  const [sub = 'list', ...rest] = positionals;

  if (sub === 'new') {
    const title = rest.join(' ').trim();
    const t = createTask(root, { title, slug: values.slug, id: values.id, startStage: values.stage, goal: values.goal });
    refreshState(root, { resetNext: true });
    if (values.json) return printJson(ctx, t.data);
    return ctx.out(`Tarefa ${t.id} criada e em foco (etapa ${t.data.current_stage}, pipeline v${t.data.pipeline_version}).`);
  }
  if (sub === 'list') {
    const tasks = listTasks(root);
    if (values.json) return printJson(ctx, tasks);
    if (!tasks.length) return ctx.out('Nenhuma tarefa. Use `aihub task new "<título>"`.');
    for (const t of tasks) ctx.out(`${t.active ? '*' : ' '} ${t.id}  [${t.status}]  ${t.current_stage ?? 'concluída'}  ${t.title}`);
    return;
  }
  if (sub === 'switch') {
    if (!rest[0]) throw new AihubError('Uso: aihub task switch <T-NNN>', 'bad_args');
    switchTask(root, rest[0]);
    refreshState(root, { resetNext: true });
    return ctx.out(`Tarefa ${rest[0]} em foco.`);
  }
  if (sub === 'close') {
    const id = rest[0] ?? requireActiveTask(root).id;
    closeTask(root, id);
    refreshState(root, { resetNext: true });
    return ctx.out(`Tarefa ${id} encerrada. Em foco: ${loadProject(root).active_task ?? '(nenhuma)'}.`);
  }
  if (sub === 'reopen') {
    if (!rest[0]) throw new AihubError('Uso: aihub task reopen <T-NNN>', 'bad_args');
    const r = reopenTask(root, rest[0]);
    refreshState(root, { resetNext: true });
    return ctx.out(`Tarefa ${r.id} reaberta e em foco (etapa ${r.current_stage}).`);
  }
  throw new AihubError('Uso: aihub task new|list|switch|close|reopen', 'bad_args');
}
