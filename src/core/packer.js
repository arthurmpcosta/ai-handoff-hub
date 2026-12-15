import fs from 'node:fs';
import path from 'node:path';
import picomatch from 'picomatch';
import { PIPELINE_DIR, pipelinePath } from './paths.js';
import { exists, readText, writeFileAtomic, AihubError } from './fsutil.js';
import { loadProject } from './project.js';
import { getStage } from './pipeline.js';
import { requireActiveTask, loadTaskPipeline, listHandoffs } from './task.js';
import { isExcludedDir, isSecretPath, redactSecrets } from './secrets-filter.js';
import { estimateTokens, tokenLevel } from './tokens.js';
import { workingDiff } from './git.js';

const MAX_FILE_BYTES = 200_000;

function* walk(root, rel = '') {
  for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      if (isExcludedDir(ent.name) || r === PIPELINE_DIR) continue;
      yield* walk(root, r);
    } else if (ent.isFile()) yield r;
  }
}

function fenced(lang, content) {
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((m) => m.length));
  const f = '`'.repeat(longest + 1);
  return `${f}${lang}\n${content}\n${f}`;
}

/** Arquivos do perfil, já sem segredos, binários e arquivos enormes. */
export function collectFiles(root, profileDef) {
  const inc = picomatch(profileDef.include ?? [], { dot: true });
  const exc = picomatch(profileDef.exclude ?? [], { dot: true });
  const out = [];
  let redactions = 0;
  for (const rel of walk(root)) {
    if (!inc(rel) || exc(rel) || isSecretPath(rel)) continue;
    const abs = path.join(root, rel);
    if (fs.statSync(abs).size > MAX_FILE_BYTES) continue;
    const buf = fs.readFileSync(abs);
    if (buf.subarray(0, 8000).includes(0)) continue;
    const r = redactSecrets(buf.toString('utf8'));
    redactions += r.redactions;
    out.push({ path: rel, content: r.text, tokens: estimateTokens(r.text) });
  }
  return { files: out.sort((a, b) => a.path.localeCompare(b.path)), redactions };
}

const FALLBACK_TEMPLATE = '# Etapa: {{stage_label}} ({{tool}})\n\n{{state}}\n\n{{decisions}}\n\n{{last_handoff}}\n\n{{diff}}\n\n{{files}}\n\n{{required_sections}}\n';

/**
 * Monta o pacote da etapa atual da tarefa em foco: STATE + DECISIONS + último handoff + diff
 * + arquivos do perfil, renderizados no template da etapa (002 §6.4).
 */
export function buildPack(root, { profile, attachment } = {}) {
  const project = loadProject(root);
  const task = requireActiveTask(root);
  if (task.data.status !== 'open' || !task.data.current_stage) throw new AihubError(`${task.data.id} está encerrada.`, 'task_closed');
  const pipeline = loadTaskPipeline(root, task.id);
  const stage = getStage(pipeline, task.data.current_stage);
  const profileName = profile ?? stage.context_profile;
  const profileDef = project.profiles[profileName];
  if (!profileDef) throw new AihubError(`Perfil "${profileName}" não existe (disponíveis: ${Object.keys(project.profiles).join(', ')}).`, 'bad_profile');

  const { files, redactions } = collectFiles(root, profileDef);
  const diff = profileDef.diff ? workingDiff(root) : null;
  const handoffs = listHandoffs(root, task.id);
  const last = handoffs.at(-1);
  const read = (rel) => (exists(pipelinePath(root, rel)) ? readText(pipelinePath(root, rel)).trim() : '');
  const tpl = exists(pipelinePath(root, stage.template)) ? readText(pipelinePath(root, stage.template)) : FALLBACK_TEMPLATE;

  const vars = {
    project: project.slug,
    project_name: project.name,
    task: task.data.id,
    task_title: task.data.title,
    stage: stage.id,
    stage_label: stage.label,
    tool: stage.tool,
    role: stage.role,
    pipeline_version: String(pipeline.version),
    state: `## STATE.md\n\n${read('STATE.md').replace(/^# STATE\s*/, '')}`,
    decisions: `## DECISIONS.md\n\n${read('DECISIONS.md').split('\n').filter((l) => l.startsWith('- D-')).join('\n') || '(nenhuma)'}`,
    last_handoff: last
      ? `## Último handoff (${last})\n\n${fenced('markdown', readText(path.join(task.dir, 'handoffs', last)).trim())}`
      : '## Último handoff\n\n(nenhum)',
    diff: diff == null ? '## Diff\n\n(não é um repositório git)' : `## Diff (alterações não commitadas)\n\n${diff.trim() ? fenced('diff', diff.trim()) : '(sem alterações)'}`,
    files: files.length ? `## Arquivos (perfil \`${profileName}\`)\n\n${files.map((f) => `### ${f.path}\n\n${fenced('', f.content)}`).join('\n\n')}` : `## Arquivos (perfil \`${profileName}\`)\n\n(nenhum arquivo casou com o perfil)`,
    required_sections: stage.required_sections.map((s) => `- ${s}`).join('\n'),
  };
  if (attachment) {
    // Modo "só o prompt" (Dropzone): o contexto pesado vai no arquivo anexo.
    for (const k of ['decisions', 'last_handoff', 'diff', 'files']) vars[k] = '';
    vars.state = `> O contexto completo (STATE, DECISIONS, último handoff, diff e arquivos do perfil \`${profileName}\`) está no arquivo anexo **${attachment}**. Leia-o inteiro antes de responder.`;
  }
  const text = tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/\n{3,}/g, '\n\n');
  const tokens = estimateTokens(text);
  return {
    text,
    tokens,
    limit: stage.token_limit,
    level: tokenLevel(tokens, stage.token_limit),
    stage: stage.id,
    stageLabel: stage.label,
    tool: stage.tool,
    profile: profileName,
    taskId: task.id,
    files: files.map(({ path: p, tokens: t }) => ({ path: p, tokens: t })),
    redactions,
  };
}

/** Grava o pacote em tasks/T-NNN/packs/ (gitignored). */
export function savePack(root, pack) {
  const task = requireActiveTask(root);
  const file = path.join(task.dir, 'packs', `${pack.stage}.md`);
  writeFileAtomic(file, pack.text);
  return file;
}
