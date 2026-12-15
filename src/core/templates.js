import path from 'node:path';
import crypto from 'node:crypto';
import { pipelinePath, TOOL_ROOT } from './paths.js';
import { AihubError, exists, readText, writeFileAtomic } from './fsutil.js';
import { loadPipeline } from './pipeline.js';
import { openTaskSnapshots } from './context-usage.js';

/** D-057/D-067: o template de uma etapa vive em .ai-pipeline/templates/<id>.md e em nenhum outro lugar. */
export const TEMPLATE_RE = /^templates\/[a-z0-9][a-z0-9-]*\.md$/;

/**
 * Caminho absoluto de um template, validado: precisa casar com TEMPLATE_RE e o caminho resolvido
 * precisa ficar estritamente dentro de .ai-pipeline/templates/ (bloqueia `..`, absolutos e unidades).
 */
export function resolveTemplatePath(root, rel) {
  if (typeof rel !== 'string' || !TEMPLATE_RE.test(rel)) {
    throw new AihubError(`Caminho de template inválido: "${rel}" (esperado templates/<id>.md).`, 'bad_template');
  }
  const base = path.resolve(pipelinePath(root, 'templates'));
  const abs = path.resolve(pipelinePath(root, rel));
  const inside = path.relative(base, abs);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || inside.includes(path.sep)) {
    throw new AihubError(`Template fora de .ai-pipeline/templates/: "${rel}".`, 'bad_template');
  }
  return abs;
}

/* ------------------------------------------------------------------------------------------------
 * Editor de templates (D-063, D-068, D-069, D-073): leitura/gravação sempre dentro de
 * .ai-pipeline/templates/, com proteção otimista por base_sha256.
 * ---------------------------------------------------------------------------------------------- */

/** Variáveis que o packer realmente substitui (D-069). Qualquer outra `{{x}}` fica literal no pacote. */
export const TEMPLATE_VARS = [
  { name: 'project', description: 'Slug do projeto.' },
  { name: 'project_name', description: 'Nome do projeto.' },
  { name: 'task', description: 'ID da tarefa em foco (ex.: T-003).' },
  { name: 'task_title', description: 'Título da tarefa.' },
  { name: 'stage', description: 'ID da etapa atual.' },
  { name: 'stage_label', description: 'Nome da etapa atual.' },
  { name: 'tool', description: 'Ferramenta da etapa (gemini, chatgpt, claude-web, claude-code, outro).' },
  { name: 'role', description: 'Papel da etapa, como definido na pipeline.' },
  { name: 'pipeline_version', description: 'Versão da pipeline com que a tarefa começou.' },
  { name: 'state', description: 'Conteúdo do STATE.md.' },
  { name: 'decisions', description: 'Lista de decisões de DECISIONS.md.' },
  { name: 'last_handoff', description: 'Último handoff da tarefa, na íntegra.' },
  { name: 'diff', description: 'Alterações Git não commitadas (sem .ai-pipeline/).' },
  { name: 'files', description: 'Arquivos do perfil de contexto.' },
  { name: 'required_sections', description: 'Seções obrigatórias do handoff desta etapa.' },
];
const VAR_NAMES = new Set(TEMPLATE_VARS.map((v) => v.name));
export const MAX_TEMPLATE_BYTES = 200_000;

export const sha256 = (text) => crypto.createHash('sha256').update(text ?? '', 'utf8').digest('hex');

/** Avisos não bloqueantes (D-069): variável desconhecida e ausência de {{state}} / {{required_sections}}. */
export function templateWarnings(content) {
  const found = [...String(content).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
  const warnings = [];
  for (const v of [...new Set(found)].filter((n) => !VAR_NAMES.has(n))) {
    warnings.push({ code: 'unknown_variable', variable: v, message: `Variável desconhecida {{${v}}}: ela ficará literal no pacote.` });
  }
  if (!found.includes('state')) warnings.push({ code: 'missing_state', variable: 'state', message: 'O template não usa {{state}}: o STATE.md não entrará no pacote completo.' });
  if (!found.includes('required_sections')) warnings.push({ code: 'missing_required_sections', variable: 'required_sections', message: 'O template não usa {{required_sections}}: a IA não verá as seções obrigatórias do handoff.' });
  return warnings;
}

/** Conteúdo padrão embutido: templates/stages/<id>.md ou generico.md (D-068). */
export function defaultTemplate(stageId) {
  const own = path.join(TOOL_ROOT, 'templates', 'stages', `${stageId}.md`);
  return readText(exists(own) ? own : path.join(TOOL_ROOT, 'templates', 'stages', 'generico.md'));
}

/** Cria os templates ausentes (nunca sobrescreve). Chamar sob lock ao salvar a pipeline (D-068). */
export function ensureTemplates(root, pipeline) {
  const created = [];
  for (const s of pipeline.stages) {
    const file = resolveTemplatePath(root, s.template);
    if (exists(file)) continue;
    writeFileAtomic(file, defaultTemplate(s.id));
    created.push(s.template);
  }
  return created;
}

/**
 * Catálogo autorizado de templates: etapas da pipeline atual + etapas dos snapshots de tarefas abertas
 * (um template de etapa removida continua afetando essas tarefas e não pode sumir dos avisos).
 */
export function listTemplates(root) {
  const current = loadPipeline(root);
  const byPath = new Map();
  const add = (stage, inPipeline) => {
    const cur = byPath.get(stage.template);
    if (cur) { if (inPipeline) cur.in_pipeline = true; return cur; }
    const entry = { stage_id: stage.id, label: stage.label, tool: stage.tool, template: stage.template, in_pipeline: inPipeline };
    byPath.set(stage.template, entry);
    return entry;
  };
  current.stages.forEach((s) => add(s, true));
  const snapshots = openTaskSnapshots(root);
  for (const t of snapshots) t.pipeline?.stages.forEach((s) => add(s, false));
  const unreadable = snapshots.filter((t) => !t.pipeline).map((t) => ({ id: t.id, title: t.title, error: t.error }));
  const templates = [...byPath.values()].map((e) => {
    const tasks = [];
    for (const t of snapshots) {
      const stages = t.pipeline?.stages.filter((s) => s.template === e.template).map((s) => ({ id: s.id, label: s.label, current: s.id === t.current_stage })) ?? [];
      if (stages.length) tasks.push({ id: t.id, title: t.title, pipeline_version: t.pipeline_version, active: t.active, stages });
    }
    let exists_ = false;
    try { exists_ = exists(resolveTemplatePath(root, e.template)); } catch { /* caminho inválido: não existe */ }
    return { ...e, exists: exists_, usage: { tasks, unreadable } };
  });
  return { templates };
}

function findTemplate(root, stageId) {
  const entry = listTemplates(root).templates.find((t) => t.stage_id === stageId);
  if (!entry) throw new AihubError(`Etapa "${stageId}" não tem template autorizado (não está na pipeline atual nem em tarefa aberta).`, 'unknown_stage');
  return entry;
}

const diskState = (file) => {
  const has = exists(file);
  const content = has ? readText(file) : '';
  return { exists: has, content, sha256: sha256(content) };
};

/** Lê o template de uma etapa. Arquivo ausente: devolve o padrão para edição e `exists: false`. */
export function readTemplate(root, stageId) {
  const entry = findTemplate(root, stageId);
  const file = resolveTemplatePath(root, entry.template);
  const disk = diskState(file);
  const content = disk.exists ? disk.content : defaultTemplate(stageId);
  return { ...entry, content, sha256: disk.sha256, exists: disk.exists, warnings: templateWarnings(content), variables: TEMPLATE_VARS };
}

function checkBase(disk, baseSha256, what) {
  if (baseSha256 !== disk.sha256) {
    throw new AihubError(`${what}: o template mudou no disco desde a leitura.`, 'template_conflict', { content: disk.content, sha256: disk.sha256, exists: disk.exists });
  }
}

/** Grava o template (sob lock). `baseSha256` obrigatório (D-069); divergência → template_conflict com o conteúdo atual. */
export function saveTemplate(root, stageId, content, baseSha256) {
  if (typeof content !== 'string') throw new AihubError('O conteúdo do template precisa ser texto.', 'bad_args');
  if (typeof baseSha256 !== 'string' || !baseSha256) throw new AihubError('base_sha256 é obrigatório.', 'bad_args');
  if (Buffer.byteLength(content, 'utf8') > MAX_TEMPLATE_BYTES) throw new AihubError('Template grande demais (limite 200 KB).', 'bad_args');
  const entry = findTemplate(root, stageId);
  const file = resolveTemplatePath(root, entry.template);
  checkBase(diskState(file), baseSha256, 'Salvar');
  writeFileAtomic(file, content);
  return { ...entry, content, sha256: sha256(content), exists: true, warnings: templateWarnings(content), variables: TEMPLATE_VARS, saved: true };
}

/** Restaura o padrão embutido (D-073: também protegido por base_sha256). */
export function resetTemplate(root, stageId, baseSha256) {
  if (typeof baseSha256 !== 'string' || !baseSha256) throw new AihubError('base_sha256 é obrigatório.', 'bad_args');
  const entry = findTemplate(root, stageId);
  const file = resolveTemplatePath(root, entry.template);
  checkBase(diskState(file), baseSha256, 'Restaurar padrão');
  const content = defaultTemplate(stageId);
  writeFileAtomic(file, content);
  return { ...entry, content, sha256: sha256(content), exists: true, warnings: templateWarnings(content), variables: TEMPLATE_VARS, reset: true };
}
