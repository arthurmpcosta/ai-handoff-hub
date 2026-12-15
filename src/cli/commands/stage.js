import { parse, projectRoot, printJson } from '../args.js';
import { requireActiveTask, loadTaskPipeline } from '../../core/task.js';
import { setTaskStage } from '../../core/state-writer.js';
import { getStage, nextStageId, previousStageId } from '../../core/pipeline.js';
import { AihubError } from '../../core/fsutil.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv);
  const root = projectRoot(ctx, values);
  const [sub = 'status', arg] = positionals;
  const task = requireActiveTask(root);
  const pipeline = loadTaskPipeline(root, task.id);
  const cur = task.data.current_stage;

  if (sub === 'status') {
    const s = cur ? getStage(pipeline, cur) : null;
    const next = cur ? nextStageId(pipeline, cur) : null;
    if (values.json) return printJson(ctx, { task: task.id, stage: cur, tool: s?.tool ?? null, next, status: task.data.status });
    ctx.out(`${task.id} — ${task.data.title}`);
    ctx.out(`etapa atual: ${s ? `${s.label} (${s.id}) → ${s.tool}` : 'concluída'}   próxima: ${next ?? '—'}`);
    return;
  }
  if (sub === 'next') {
    if (!cur) throw new AihubError('Tarefa já concluída.', 'bad_stage');
    const to = nextStageId(pipeline, cur);
    setTaskStage(root, task.id, to);
    return ctx.out(`Etapa: ${to ?? 'concluída'}`);
  }
  if (sub === 'back') {
    const to = cur ? previousStageId(pipeline, cur) : pipeline.stages.at(-1).id;
    if (!to) throw new AihubError('Já está na primeira etapa.', 'bad_stage');
    setTaskStage(root, task.id, to);
    return ctx.out(`Etapa: ${to}`);
  }
  if (sub === 'set') {
    if (!arg) throw new AihubError('Uso: aihub stage set <id>', 'bad_args');
    setTaskStage(root, task.id, arg);
    return ctx.out(`Etapa: ${arg}`);
  }
  throw new AihubError('Uso: aihub stage status|next|back|set <id>', 'bad_args');
}
