import fs from 'node:fs';
import path from 'node:path';
import { parse, baseDir, projectRoot, printJson } from '../args.js';
import { withLock } from '../../core/fsutil.js';
import { pipelinePath } from '../../core/paths.js';
import { planSource, resolvePart } from '../../core/brief.js';
import { requireActiveTask, loadTaskPipeline } from '../../core/task.js';
import { setTaskStage } from '../../core/state-writer.js';
import { getStage, nextStageId, previousStageId } from '../../core/pipeline.js';
import { markRunning, saveCheckpoint } from '../../core/run.js';
import { AihubError } from '../../core/fsutil.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, { part: { type: 'string' }, file: { type: 'string' } });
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
  if (sub === 'start') {
    // Chamado pelo /hub-run: é o único sinal de "executando" que o Hub mostra (004: nada fictício).
    const s = cur ? getStage(pipeline, cur) : null;
    if (!s || s.tool !== 'claude-code') throw new AihubError('A etapa atual não é do Claude Code.', 'bad_stage');
    let part = null;
    if (values.part != null) part = resolvePart(planSource(root, task.id)?.plan ?? null, values.part).id;
    markRunning(root, { task: task.id, stage: s.id, part });
    return ctx.out(`Execução marcada: ${task.id} / ${s.id}${part ? ` / parte ${part}` : ''}`);
  }
  if (sub === 'checkpoint') {
    // D-128: progresso efêmero por parte (para /clear entre partes). Não avança etapa nem ingere nada.
    const s = cur ? getStage(pipeline, cur) : null;
    if (!s || s.tool !== 'claude-code') throw new AihubError('A etapa atual não é do Claude Code.', 'bad_stage');
    if (!values.part) throw new AihubError('Uso: aihub stage checkpoint --part <nome> (--file <arq> | -)', 'bad_args');
    if (!values.file && arg !== '-') throw new AihubError('Informe o conteúdo: --file <arq> ou "-" (stdin).', 'bad_args');
    const content = values.file ? fs.readFileSync(path.resolve(baseDir(ctx, values), values.file), 'utf8') : await ctx.stdin();
    const id = resolvePart(planSource(root, task.id)?.plan ?? null, values.part).id;
    const r = withLock(pipelinePath(root, '.lock'), () => saveCheckpoint(root, task.id, id, content));
    if (values.json) return printJson(ctx, r);
    return ctx.out(`Checkpoint ${r.replaced ? 'atualizado' : 'gravado'}: ${r.file} (${r.bytes} bytes)`);
  }
  throw new AihubError('Uso: aihub stage status|next|back|set <id>|start [--part <nome>]|checkpoint --part <nome> (--file <arq> | -)', 'bad_args');
}
