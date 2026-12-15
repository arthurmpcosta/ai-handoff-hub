import fs from 'node:fs';
import path from 'node:path';
import { pipelinePath } from './paths.js';
import { exists, readText, writeFileAtomic, AihubError } from './fsutil.js';
import { loadProject } from './project.js';
import { getStage } from './pipeline.js';
import { readTask, writeTask, loadTaskPipeline } from './task.js';
import { clearRun, clearTaskRun } from './run.js';

/**
 * ÚNICO escritor de STATE.md e DECISIONS.md (D-003/D-005). Servidor e CLI chamam estas funções;
 * a UI nunca escreve nesses arquivos (D-029/D-032).
 */
export const MAX_STATE_LINES = 150;
const STATE_HEADINGS = ['Projeto', 'Tarefa ativa', 'Etapa atual → próxima', 'Próximo passo', 'Bloqueios'];
const MANUAL = ['Próximo passo', 'Bloqueios'];

const statePath = (root) => pipelinePath(root, 'STATE.md');
const decisionsPath = (root) => pipelinePath(root, 'DECISIONS.md');

/* ---------------------------------- DECISIONS ---------------------------------- */

export const DECISIONS_HEADER = `# DECISIONS

> Registro permanente de decisões do projeto. Só cresce: não edite entradas antigas.
> Formato: \`- D-NNN — data — origem — decisão\`. Novas decisões chegam nos handoffs como \`D-NEW\`
> e o \`aihub\` atribui o próximo número (D-021).

`;

const ENTRY = /^- (D-\d{3,}) — (\S+) — (.+?) — (.*)$/;

export function readDecisions(root) {
  if (!exists(decisionsPath(root))) return [];
  return readText(decisionsPath(root))
    .split(/\r?\n/)
    .map((l) => ENTRY.exec(l))
    .filter(Boolean)
    .map((m) => ({ id: m[1], date: m[2], origin: m[3], text: m[4] }));
}

const idNum = (id) => Number(id.slice(2));
const fmtId = (n) => `D-${String(n).padStart(3, '0')}`;

/**
 * Anexa decisões. `D-NEW` recebe o próximo número; `D-NNN` explícito só vale se for exatamente
 * o próximo (qualquer outro valor, inclusive duplicado, é renumerado — nunca vira erro, D-021).
 * Retorna [{ id, original, text, renumbered }].
 */
export function appendDecisions(root, items, { origin, date = new Date().toISOString().slice(0, 10) }) {
  const existing = readDecisions(root);
  let next = Math.max(0, ...existing.map((d) => idNum(d.id))) + 1;
  const assigned = items.map((it) => {
    const original = it.id.toUpperCase();
    const keep = original !== 'D-NEW' && idNum(original) === next;
    const id = fmtId(next++);
    return { id, original, text: it.text.replace(/\s+/g, ' ').trim(), renumbered: original !== 'D-NEW' && !keep };
  });
  if (!assigned.length) return assigned;
  let body = exists(decisionsPath(root)) ? readText(decisionsPath(root)) : DECISIONS_HEADER;
  if (!body.endsWith('\n')) body += '\n';
  body += assigned.map((d) => `- ${d.id} — ${date} — ${origin} — ${d.text}`).join('\n') + '\n';
  writeFileAtomic(decisionsPath(root), body);
  return assigned;
}

/* ------------------------------------ STATE ------------------------------------ */

/** Seções do STATE.md existente: { nome: texto }. */
export function parseStateSections(text) {
  const out = {};
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      cur = h[1];
      out[cur] = [];
    } else if (cur) out[cur].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n').trim()]));
}

export function defaultNextStep(task, stage) {
  if (!task) return 'Criar uma tarefa: `aihub task new "<título>"`.';
  if (task.data.status !== 'open') return 'Tarefa encerrada. Abrir outra com `aihub task new` ou `aihub task switch`.';
  if (!stage) return 'Definir a etapa com `aihub stage set <id>`.';
  return stage.tool === 'claude-code'
    ? 'Executar `/hub-run` no Claude Code (lê este STATE e o último handoff).'
    : `Rodar \`aihub pack\` e colar o pacote em ${stage.tool}; depois colar o HANDOFF de volta no Hub.`;
}

/** Monta o STATE.md. Seções manuais ("Próximo passo", "Bloqueios") são preservadas salvo `resetNext`. */
export function renderState(root, { resetNext = false } = {}) {
  const project = loadProject(root);
  let task = null;
  let pipeline = null;
  let stage = null;
  let nextStage = null;
  let lastHandoff = null;
  if (project.active_task) {
    task = readTask(root, project.active_task);
    pipeline = loadTaskPipeline(root, project.active_task);
    stage = task.data.current_stage ? getStage(pipeline, task.data.current_stage) : null;
    const i = stage ? pipeline.stages.findIndex((s) => s.id === stage.id) : -1;
    nextStage = i >= 0 ? pipeline.stages[i + 1] ?? null : null;
    const hf = path.join(task.dir, 'handoffs');
    lastHandoff = exists(hf) ? fs.readdirSync(hf).filter((f) => /^\d{3}-.+\.md$/.test(f)).sort().at(-1) ?? null : null;
  }
  const old = exists(statePath(root)) ? parseStateSections(readText(statePath(root))) : {};
  const nextStep = !resetNext && old['Próximo passo'] ? old['Próximo passo'] : `- ${defaultNextStep(task, stage)}`;
  const blockers = old['Bloqueios'] || '- (nenhum)';

  const taskLines = task
    ? [`- ${task.data.id} — ${task.data.title} (${task.data.status})`, `- Pipeline: v${task.data.pipeline_version}`, `- Último handoff: ${lastHandoff ?? '(nenhum)'}`]
    : ['- (nenhuma tarefa em foco)'];
  const stageLines = task
    ? [
        `- Atual: ${stage ? `${stage.label} (\`${stage.id}\`) → ${stage.tool}` : '(concluída)'}`,
        `- Próxima: ${nextStage ? `${nextStage.label} (\`${nextStage.id}\`) → ${nextStage.tool}` : '—'}`,
      ]
    : ['- —'];

  return [
    '# STATE',
    '',
    '> Gerado por `aihub` — não edite à mão. "Próximo passo" e "Bloqueios" mudam via `aihub state edit`.',
    '',
    '## Projeto',
    `- ${project.name} (\`${project.slug}\`)`,
    '',
    '## Tarefa ativa',
    ...taskLines,
    '',
    '## Etapa atual → próxima',
    ...stageLines,
    '',
    '## Próximo passo',
    nextStep.trim(),
    '',
    '## Bloqueios',
    blockers.trim(),
    '',
  ].join('\n');
}

export function validateState(text) {
  const errs = [];
  const sections = parseStateSections(text);
  for (const h of STATE_HEADINGS) if (!(h in sections)) errs.push(`seção ausente: "${h}"`);
  const lines = text.split(/\r?\n/).length;
  if (lines > MAX_STATE_LINES) errs.push(`STATE.md tem ${lines} linhas (máx. ${MAX_STATE_LINES}); rode \`aihub state compact\`.`);
  return errs;
}

export function refreshState(root, opts) {
  const text = renderState(root, opts);
  writeFileAtomic(statePath(root), text);
  return text;
}

/** Remove bloqueios resolvidos (`- [x]`) e linhas em branco repetidas. */
export function compactState(root) {
  const text = exists(statePath(root)) ? readText(statePath(root)) : renderState(root);
  const compacted = text
    .split(/\r?\n/)
    .filter((l) => !/^\s*-\s*\[[xX]\]/.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  writeFileAtomic(statePath(root), compacted.endsWith('\n') ? compacted : compacted + '\n');
  return validateState(compacted);
}

/**
 * Aplica o texto editado à mão: só as seções manuais são aceitas; o resto é regenerado.
 * Retorna lista de erros (vazia = aplicado).
 */
export function applyManualState(root, editedText) {
  const errs = validateState(editedText);
  if (errs.length) return errs;
  const sec = parseStateSections(editedText);
  const current = renderState(root);
  const patched = MANUAL.reduce((acc, h) => {
    const re = new RegExp(`(## ${h}\\n)[\\s\\S]*?(?=\\n## |$)`);
    return acc.replace(re, (_, head) => `${head}${sec[h] || '- (nenhum)'}\n`);
  }, current);
  writeFileAtomic(statePath(root), patched.replace(/\n{3,}/g, '\n\n'));
  return [];
}

/* ------------------------------ estágio da tarefa ------------------------------ */

/** Muda a etapa atual de uma tarefa (sem handoff). null = concluída. */
export function setTaskStage(root, taskId, stageId) {
  const t = readTask(root, taskId);
  const pipeline = loadTaskPipeline(root, taskId);
  if (stageId && !getStage(pipeline, stageId)) throw new AihubError(`Etapa "${stageId}" não existe na pipeline v${pipeline.version}.`, 'bad_stage');
  writeTask(root, taskId, { ...t.data, current_stage: stageId, status: stageId ? 'open' : 'done' }, t.body);
  clearRun(root);
  clearTaskRun(root, taskId);
  if (loadProject(root).active_task === taskId) refreshState(root, { resetNext: true });
}
