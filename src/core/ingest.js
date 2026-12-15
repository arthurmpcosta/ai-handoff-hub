import fs from 'node:fs';
import path from 'node:path';
import { pipelinePath } from './paths.js';
import { withLock, writeFileAtomic, AihubError } from './fsutil.js';
import { loadProject } from './project.js';
import { getStage, nextStageId } from './pipeline.js';
import { readTask, writeTask, loadTaskPipeline, listHandoffs } from './task.js';
import { parseHandoff } from './handoff-parser.js';
import { validateHandoff, buildReformatRequest } from './validator.js';
import { appendDecisions, refreshState } from './state-writer.js';
import { clearRun, clearTaskRun } from './run.js';

const DECISION_TOKEN = /\bD-(?:NEW|\d{3,})\b/i;

/** Troca o ID das decisões no texto original pelos IDs atribuídos (o handoff salvo fica consistente). */
function rewriteDecisionIds(raw, decisions, assigned) {
  const lines = raw.split('\n');
  let k = 0;
  for (let i = 0; i < lines.length && k < decisions.length; i++) {
    const d = decisions[k];
    if (DECISION_TOKEN.exec(lines[i])?.[0].toUpperCase() === d.id && lines[i].includes(d.text.slice(0, 20))) {
      lines[i] = lines[i].replace(DECISION_TOKEN, assigned[k].id);
      k++;
    }
  }
  return lines.join('\n');
}

/**
 * Valida e grava um handoff (SEM lock: quem chama já o detém; D-094) para a tarefa em foco (D-002/D-021). Idempotência natural:
 * depois de gravado, a etapa avança e um segundo ingest do mesmo texto falha em `wrong_stage`.
 * @returns {{ok:true, ...}|{ok:false, errors, warnings, reformatRequest}}
 */
export function ingestCore(root, text, { dryRun = false, date } = {}) {
  const project = loadProject(root);
  if (!project.active_task) throw new AihubError('Nenhuma tarefa em foco.', 'no_active_task');
  const task = readTask(root, project.active_task);
  if (task.data.status !== 'open' || !task.data.current_stage) {
    throw new AihubError(`${task.data.id} está ${task.data.status === 'open' ? 'sem etapa' : 'encerrada'}.`, 'task_closed');
  }
  const pipeline = loadTaskPipeline(root, task.data.id);
  const stageId = task.data.current_stage;
  const parsed = parseHandoff(text);
  const result = validateHandoff(parsed, { project: project.slug, taskId: task.data.id, expectedStage: stageId, pipeline });
  if (!result.ok) {
    return {
      ok: false,
      errors: result.errors,
      warnings: result.warnings,
      reformatRequest: buildReformatRequest({ project: project.slug, taskId: task.data.id, stage: stageId, errors: result.errors }),
    };
  }
  const stage = getStage(pipeline, stageId);
  const to = nextStageId(pipeline, stageId, parsed.meta.next ?? null);
  if (dryRun) return { ok: true, dryRun: true, warnings: result.warnings, stage: stageId, to, decisions: parsed.decisions.map((d) => ({ id: d.id, original: d.id, text: d.text, renumbered: false })) };

  const seq = Math.max(0, ...listHandoffs(root, task.data.id).map((f) => Number(f.slice(0, 3)))) + 1;
  const file = `${String(seq).padStart(3, '0')}-${stageId}-${parsed.meta.from}.md`;
  const origin = `${task.data.id} · ${stage.label} (${parsed.meta.from})`; // D-122
  const assigned = appendDecisions(root, parsed.decisions, { origin, date });
  const content = rewriteDecisionIds(parsed.raw, parsed.decisions, assigned);
  writeFileAtomic(path.join(task.dir, 'handoffs', file), content + '\n');
  writeTask(root, task.data.id, { ...task.data, current_stage: to, status: to ? 'open' : 'done' }, task.body);
  clearRun(root);
  clearTaskRun(root, task.data.id); // D-128: checkpoints efêmeros só somem depois da ingestão aceita
  refreshState(root, { resetNext: true });
  return { ok: true, file, seq, stage: stageId, to, decisions: assigned, warnings: result.warnings };
}

/** Ingestão da CLI: lock síncrono e o core sem lock (D-094). O servidor usa ingestCore sob withLockAsync. */
export function ingestHandoff(root, text, opts = {}) {
  return opts.dryRun ? ingestCore(root, text, opts) : withLock(pipelinePath(root, '.lock'), () => ingestCore(root, text, opts));
}

/** Processa inbox/*.md em ordem; move os aceitos para inbox/processed/. Para no primeiro rejeitado. */
export function ingestInbox(root) {
  const inbox = pipelinePath(root, 'inbox');
  if (!fs.existsSync(inbox)) return [];
  const results = [];
  for (const f of fs.readdirSync(inbox).filter((n) => n.endsWith('.md')).sort()) {
    const full = path.join(inbox, f);
    const r = ingestHandoff(root, fs.readFileSync(full, 'utf8'));
    results.push({ file: f, ...r });
    if (!r.ok) break;
    fs.mkdirSync(path.join(inbox, 'processed'), { recursive: true });
    fs.renameSync(full, path.join(inbox, 'processed', f));
  }
  return results;
}
