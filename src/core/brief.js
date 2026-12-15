import fs from 'node:fs';
import path from 'node:path';
import { exists, readText, AihubError } from './fsutil.js';
import { loadProject } from './project.js';
import { pipelinePath } from './paths.js';
import { getStage } from './pipeline.js';
import { readTask, loadTaskPipeline, listHandoffs, taskDir } from './task.js';
import { readDecisions } from './state-writer.js';
import { estimateTokens } from './tokens.js';
import { normalizePartName, listCheckpoints, readCheckpoint } from './run.js';

/* ------------------------- Plano de Execução (D-126/D-127/D-133) ------------------------- */

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const PLAN_HEADING = /^##\s+plano de execucao\s*$/;
const PART_HEADING = /^###\s+parte\b\s*(?:\d+\s*)?[:\-–—]?\s*(.*?)\s*$/i;

/** Marca, linha a linha, o que está dentro de bloco de código (títulos ali dentro não contam). */
function fenceMask(lines) {
  let fence = null;
  return lines.map((l) => {
    const m = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
    if (m) {
      if (!fence) { fence = m[1][0]; return true; }
      if (m[1][0] === fence) { fence = null; return true; }
    }
    return fence !== null;
  });
}

/**
 * Parser ÚNICO do Plano de Execução (brief, checkpoint e API usam o mesmo). Retorna null sem plano.
 * `parts[i] = { id, name, start, end }` (linhas, [start,end) do `### Parte`); ids repetidos entram em `ambiguous`.
 */
export function parsePlan(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const fenced = fenceMask(lines);
  const start = lines.findIndex((l, i) => !fenced[i] && PLAN_HEADING.test(norm(l)));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (!fenced[i] && /^##\s/.test(lines[i])) { end = i; break; }
  }
  const heads = [];
  for (let i = start + 1; i < end; i++) {
    if (fenced[i]) continue;
    const m = PART_HEADING.exec(lines[i]);
    if (m) heads.push({ line: i, name: m[1] });
  }
  const parts = heads
    .map((h, k) => ({ id: normalizePartName(h.name), name: h.name, start: h.line, end: heads[k + 1]?.line ?? end }))
    .filter((p) => p.id);
  const seen = new Map();
  for (const p of parts) seen.set(p.id, (seen.get(p.id) ?? 0) + 1);
  return { start, end, parts, ambiguous: [...seen].filter(([, n]) => n > 1).map(([id]) => id), lines };
}

/** Resolve o nome pedido contra o plano. Sem plano: aceita o id normalizado. Ambíguo/desconhecido: erro explícito. */
export function resolvePart(plan, raw) {
  const id = normalizePartName(raw);
  if (!id) throw new AihubError('Nome de parte inválido ou vazio.', 'bad_args');
  if (!plan || !plan.parts.length) return { id, known: false };
  if (plan.ambiguous.includes(id)) throw new AihubError(`A parte "${id}" é ambígua no Plano de Execução (títulos repetidos após normalização). Renomeie as partes no handoff.`, 'ambiguous_part');
  const part = plan.parts.find((p) => p.id === id);
  if (!part) throw new AihubError(`Parte "${raw}" não existe no Plano de Execução. Partes: ${plan.parts.map((p) => p.id).join(', ')}.`, 'unknown_part');
  return { id, known: true, part };
}

/* ------------------------------- plano da tarefa ------------------------------- */

/** Handoff mais recente da tarefa que contém Plano de Execução (o mais recente prevalece, D-131). */
export function planSource(root, taskId) {
  const dir = path.join(taskDir(root, taskId), 'handoffs');
  for (const file of listHandoffs(root, taskId).reverse()) {
    const text = readText(path.join(dir, file));
    const plan = parsePlan(text);
    if (plan?.parts.length) return { file, text, plan };
  }
  return null;
}

/** Visão do plano para a API/CLI: partes na ordem do core, com checkpoint por parte e a próxima pendente. */
export function executionPlan(root, taskId) {
  const src = planSource(root, taskId);
  if (!src) return null;
  const cps = listCheckpoints(root, taskId);
  const have = new Set(cps.map((c) => c.part));
  const parts = src.plan.parts.map((p) => ({ id: p.id, name: p.name, checkpoint: have.has(p.id), ambiguous: src.plan.ambiguous.includes(p.id) }));
  const next = parts.find((p) => !p.checkpoint && !p.ambiguous);
  return {
    source: src.file,
    parts,
    ambiguous: src.plan.ambiguous,
    checkpoints: cps,
    checkpoints_in_plan: parts.filter((p) => p.checkpoint).length,
    next_part: next?.id ?? null,
    all_checkpointed: parts.length > 0 && parts.every((p) => p.checkpoint),
  };
}

/* ------------------------------ decisões relevantes ------------------------------ */

const RANGE = /\bD-\d{3,}\s*(?:a|até|-|–|—)\s*D-\d{3,}\b/gi;
const DECISION_ID = /\bD-\d{3,}\b/g;

/** IDs citados individualmente; intervalos ("D-001 a D-054") são removidos antes e nunca puxam suas pontas (D-133). */
export function citedDecisionIds(text) {
  return [...String(text).replace(RANGE, ' ').matchAll(DECISION_ID)].map((m) => m[0].toUpperCase());
}

export function relevantDecisions(root, taskId, handoffTexts) {
  const all = readDecisions(root);
  const want = new Set();
  for (const t of handoffTexts) for (const id of citedDecisionIds(t)) want.add(id);
  const originRe = new RegExp(`(^|[^A-Z0-9-])${taskId}(?![0-9])`);
  return all.filter((d) => want.has(d.id) || originRe.test(d.origin));
}

/* ----------------------------------- brief ----------------------------------- */

function objectiveOf(body) {
  const m = /^##\s+Objetivo\s*\n([\s\S]*?)(?=\n##\s|$)/m.exec(body ?? '');
  const t = m?.[1]?.trim();
  return t && !t.startsWith('(descreva') ? t : null;
}

/** Handoff sem as linhas de partes que não são a pedida (mantém tudo fora do plano). */
function sliceForPart(text, plan, part) {
  const lines = plan.lines;
  const keep = [];
  for (let i = 0; i < lines.length; i++) {
    const inPlanBody = i >= plan.start && i < plan.end;
    if (!inPlanBody) { keep.push(lines[i]); continue; }
    if (i === plan.start) { keep.push(lines[i], ''); continue; }
    if (i >= part.start && i < part.end) keep.push(lines[i]);
  }
  return keep.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** Estimativa do caminho antigo (STATE + DECISIONS inteiro + último handoff), para comparar o ganho. */
export function legacyContextTokens(root, taskId) {
  const hs = listHandoffs(root, taskId);
  const parts = [pipelinePath(root, 'STATE.md'), pipelinePath(root, 'DECISIONS.md')]
    .map((f) => (exists(f) ? readText(f) : ''));
  if (hs.length) parts.push(readText(path.join(taskDir(root, taskId), 'handoffs', hs.at(-1))));
  return estimateTokens(parts.join('\n'));
}

/**
 * Briefing enxuto para o Claude Code (D-117/D-124): só lê do disco, nunca grava.
 * @returns {{task, stage, objective, part, decisions, decisions_total, handoff, checkpoints, warnings, text, tokens, legacy_tokens}}
 */
export function buildBrief(root, { part: rawPart = null, fullDecisions = false } = {}) {
  const project = loadProject(root);
  if (!project.active_task) throw new AihubError('Nenhuma tarefa em foco. Use `aihub task new "<título>"`.', 'no_active_task');
  const task = readTask(root, project.active_task);
  const taskId = task.data.id;
  const pipeline = loadTaskPipeline(root, taskId);
  const stage = task.data.current_stage ? getStage(pipeline, task.data.current_stage) : null;
  const warnings = [];

  const dir = path.join(task.dir, 'handoffs');
  const files = listHandoffs(root, taskId);
  const texts = files.map((f) => readText(path.join(dir, f)));
  const lastFile = files.at(-1) ?? null;
  const lastText = texts.at(-1) ?? null;

  // Handoff (ou só a parte pedida, D-127).
  let handoffText = lastText;
  let handoffFile = lastFile;
  let partId = null;
  if (rawPart && String(rawPart).trim()) {
    const src = planSource(root, taskId);
    const id = normalizePartName(rawPart);
    const found = src?.plan.parts.find((p) => p.id === id);
    if (!src) {
      warnings.push(`Nenhum Plano de Execução nos handoffs; parte "${rawPart}" ignorada e handoff inteiro incluído.`);
    } else if (!id || !found) {
      warnings.push(`Parte "${rawPart}" não existe no Plano de Execução (${src.plan.parts.map((p) => p.id).join(', ')}); handoff inteiro incluído.`);
    } else if (src.plan.ambiguous.includes(id)) {
      warnings.push(`Parte "${id}" é ambígua no Plano de Execução; handoff inteiro incluído.`);
    } else {
      handoffText = sliceForPart(src.text, src.plan, found);
      handoffFile = src.file;
      partId = id;
    }
  }

  const decisionsAll = readDecisions(root);
  const decisions = fullDecisions ? decisionsAll : relevantDecisions(root, taskId, texts);
  const cps = stage ? listCheckpoints(root, taskId) : [];
  const checkpoints = cps.map((c) => ({ ...c, text: readCheckpoint(root, taskId, c.file).trim() }));

  const out = [];
  out.push(`# Briefing — ${taskId} — ${task.data.title}`);
  out.push('');
  out.push(`- Projeto: ${project.name} (\`${project.slug}\`)`);
  out.push(`- Etapa: ${stage ? `${stage.label} (\`${stage.id}\`) → ${stage.tool}` : '(concluída)'}`);
  if (partId) out.push(`- Parte: ${partId}`);
  const objective = objectiveOf(task.body);
  if (objective) out.push(`- Objetivo: ${objective.replace(/\s*\n\s*/g, ' ')}`);
  for (const w of warnings) out.push(`- AVISO: ${w}`);
  out.push('');
  out.push(fullDecisions ? `## Decisões (todas, ${decisions.length})` : `## Decisões relevantes (${decisions.length})`);
  out.push(decisions.length ? decisions.map((d) => `- ${d.id} — ${d.date} — ${d.origin} — ${d.text}`).join('\n') : '- (nenhuma)');
  out.push('');
  out.push(handoffFile ? `## Handoff: ${handoffFile}${partId ? ` (parte ${partId})` : ''}` : '## Handoff');
  out.push(handoffText ? handoffText.trim() : '(nenhum handoff nesta tarefa ainda)');
  if (checkpoints.length) {
    out.push('');
    out.push('## Checkpoints desta etapa');
    for (const c of checkpoints) out.push('', `### ${c.file}`, c.text);
  }
  out.push('');
  out.push(`${decisionsAll.length} decisões no total em .ai-pipeline/DECISIONS.md — procure com grep pelo módulo.`);
  const body = out.join('\n') + '\n';
  const tokens = estimateTokens(body);
  const text = body.replace('\n\n## Decisões', `\n- Tokens estimados do briefing: ~${tokens}\n\n## Decisões`);

  return {
    task: { id: taskId, title: task.data.title, status: task.data.status },
    stage: stage ? { id: stage.id, label: stage.label, tool: stage.tool } : null,
    objective,
    part: partId,
    decisions,
    decisions_total: decisionsAll.length,
    handoff: handoffFile ? { file: handoffFile, text: handoffText } : null,
    checkpoints,
    warnings,
    tokens,
    legacy_tokens: legacyContextTokens(root, taskId),
    text,
  };
}
