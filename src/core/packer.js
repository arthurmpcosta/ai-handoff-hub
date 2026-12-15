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
import { resolveTemplatePath } from './templates.js';

const MAX_FILE_BYTES = 200_000;

/** D-059: pastas pesadas podadas no walk (sem diferenciar maiúsculas); "Builds" veio da revisão. */
export const HEAVY_DIRS = ['dist', 'build', 'builds', 'out', '.next', '.nuxt', 'coverage', 'target', 'Library', 'Temp', 'Obj', 'Logs', '.venv', '__pycache__', '.gradle', '.vs'];
const HEAVY = new Set(HEAVY_DIRS.map((d) => d.toLowerCase()));

/** D-072: separadores normalizados (\ → /) e sem "./" inicial. */
export const normalizeRel = (p) => String(p ?? '').trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '');

/**
 * Padrões glob: `\` seguido de caractere comum vira `/` (digitado no Windows); `\` seguido de [ ] { } ( ) ! + @ é escape
 * literal e permanece (ex.: `a\[1\].ts`, gerado por "Tornar permanente"). `\*` e `\?` contam como separador: esses
 * caracteres não existem em nomes do Windows e o Hub não gera escape para eles (a UI pede edição manual).
 */
export const normalizePattern = (p) => String(p ?? '').trim().replace(/\\(?![\[\]{}()!+@\\])/g, '/').replace(/^(\.\/)+/, '');

/** D-058: base estática de um padrão (parte antes do primeiro curinga). '' = sem base (percorre tudo). */
export function staticBase(pattern) {
  const p = normalizePattern(pattern);
  if (!p || p.startsWith('!')) return '';
  return picomatch.scan(p).base.replace(/\/+$/, '');
}

/** Planeja a poda de um perfil: bases dos include (D-058) e prefixos de exclude terminados em /** (D-060). */
function pruningPlan(profileDef) {
  const bases = (profileDef.include ?? []).map(staticBase);
  const excDirs = (profileDef.exclude ?? [])
    .map(normalizePattern)
    .filter((e) => e.endsWith('/**') && e.length > 3)
    .map((e) => picomatch(e.slice(0, -3), { dot: true }));
  return { bases, excDirs };
}

function* walk(root, plan, rel = '') {
  for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      if (isExcludedDir(ent.name) || r === PIPELINE_DIR) continue;
      // Só desce onde algum include pode casar: a pasta é ancestral, igual ou interna a uma base.
      if (plan && !plan.bases.some((b) => b === '' || r === b || b.startsWith(`${r}/`) || r.startsWith(`${b}/`))) continue;
      // Pasta pesada só é percorrida se a base de algum include aponta para ela (ou para dentro dela).
      if (plan && HEAVY.has(ent.name.toLowerCase()) && !plan.bases.some((b) => b !== '' && (r === b || b.startsWith(`${r}/`)))) continue;
      if (plan && plan.excDirs.some((m) => m(r))) continue;
      yield* walk(root, plan, r);
    } else if (ent.isFile()) yield r;
  }
}

function fenced(lang, content) {
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((m) => m.length));
  const f = '`'.repeat(longest + 1);
  return `${f}${lang}\n${content}\n${f}`;
}

/**
 * Arquivos do perfil, já sem segredos (D-010/D-055: sempre, mesmo que o perfil os inclua), binários e
 * arquivos enormes. `omitted` lista o que casou com o perfil mas não entrou, com o motivo.
 */
export function collectFiles(root, profileDef) {
  const inc = picomatch(profileDef.include ?? [], { dot: true });
  const exc = picomatch(profileDef.exclude ?? [], { dot: true });
  const out = [];
  const omitted = [];
  let redactions = 0;
  for (const rel of walk(root, pruningPlan(profileDef))) {
    if (!inc(rel) || exc(rel) || isSecretPath(rel)) continue;
    const abs = path.join(root, rel);
    if (fs.statSync(abs).size > MAX_FILE_BYTES) { omitted.push({ path: rel, reason: 'size' }); continue; }
    const buf = fs.readFileSync(abs);
    if (buf.subarray(0, 8000).includes(0)) { omitted.push({ path: rel, reason: 'binary' }); continue; }
    const r = redactSecrets(buf.toString('utf8'));
    redactions += r.redactions;
    out.push({ path: rel, content: r.text, tokens: estimateTokens(r.text) });
  }
  const byPath = (a, b) => a.path.localeCompare(b.path);
  return { files: out.sort(byPath), redactions, omitted: omitted.sort(byPath) };
}

const FALLBACK_TEMPLATE = '# Etapa: {{stage_label}} ({{tool}})\n\n{{state}}\n\n{{decisions}}\n\n{{last_handoff}}\n\n{{diff}}\n\n{{files}}\n\n{{required_sections}}\n';

/**
 * Monta o pacote da etapa atual da tarefa em foco: STATE + DECISIONS + último handoff + diff
 * + arquivos do perfil, renderizados no template da etapa (002 §6.4).
 *
 * Exclusões pontuais (D-056/D-066, efêmeras: nunca tocam project.json): `excludeFiles` tira arquivos do
 * pacote desta montagem; `includeDiff === false` omite o diff. `includeDiff: true`/ausente = padrão do perfil
 * (o perfil que desliga o diff não pode ser forçado a ligá-lo).
 */
export function buildPack(root, { profile, attachment, excludeFiles = [], includeDiff } = {}) {
  const project = loadProject(root);
  const task = requireActiveTask(root);
  if (task.data.status !== 'open' || !task.data.current_stage) throw new AihubError(`${task.data.id} está encerrada.`, 'task_closed');
  const pipeline = loadTaskPipeline(root, task.id);
  const stage = getStage(pipeline, task.data.current_stage);
  const profileName = profile ?? stage.context_profile;
  const profileDef = project.profiles[profileName];
  if (!profileDef) throw new AihubError(`Perfil "${profileName}" não existe (disponíveis: ${Object.keys(project.profiles).join(', ')}).`, 'bad_profile');

  const collected = collectFiles(root, profileDef);
  const { redactions, omitted } = collected;
  const wanted = new Set((excludeFiles ?? []).map(normalizeRel).filter(Boolean));
  const known = new Set(collected.files.map((f) => f.path));
  const files = collected.files.filter((f) => !wanted.has(f.path));
  const excluded = collected.files.filter((f) => wanted.has(f.path)).map(({ path: p, tokens: t }) => ({ path: p, tokens: t }));
  const unknownExcludes = [...wanted].filter((w) => !known.has(w)).sort();
  const profileDiff = profileDef.diff === true;
  const diffOn = profileDiff && includeDiff !== false;
  const diff = diffOn ? workingDiff(root) : null;
  const handoffs = listHandoffs(root, task.id);
  const last = handoffs.at(-1);
  const read = (rel) => (exists(pipelinePath(root, rel)) ? readText(pipelinePath(root, rel)).trim() : '');
  const tplFile = resolveTemplatePath(root, stage.template); // D-067: nunca lê fora de templates/
  const tpl = exists(tplFile) ? readText(tplFile) : FALLBACK_TEMPLATE;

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
    diff: !diffOn ? '' : diff == null ? '## Diff\n\n(não é um repositório git)' : `## Diff (alterações não commitadas)\n\n${diff.trim() ? fenced('diff', diff.trim()) : '(sem alterações)'}`,
    files: files.length ? `## Arquivos (perfil \`${profileName}\`)\n\n${files.map((f) => `### ${f.path}\n\n${fenced('', f.content)}`).join('\n\n')}` : `## Arquivos (perfil \`${profileName}\`)\n\n(nenhum arquivo casou com o perfil)`,
    required_sections: stage.required_sections.map((s) => `- ${s}`).join('\n'),
  };
  // Composição aproximada (D-065): tokens de cada bloco; o restante é template e estrutura (piso zero, D-072).
  const blockTokens = {
    state: estimateTokens(vars.state),
    decisions: estimateTokens(vars.decisions),
    last_handoff: estimateTokens(vars.last_handoff),
    diff: estimateTokens(vars.diff),
    files: estimateTokens(vars.files),
  };
  let note = '';
  if (attachment) {
    // Modo "só o prompt" (Dropzone): o contexto pesado vai no arquivo anexo.
    for (const k of ['state', 'decisions', 'last_handoff', 'diff', 'files']) vars[k] = '';
    // D-070: a nota de anexo é do packer, no topo do prompt, e não depende de o template ter {{state}}.
    note = `> O contexto completo (STATE, DECISIONS, último handoff, diff e arquivos do perfil \`${profileName}\`) está no arquivo anexo **${attachment}**. Leia-o inteiro antes de responder.\n\n`;
  }
  const rendered = tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/\n{3,}/g, '\n\n');
  const text = note + rendered;
  const tokens = estimateTokens(text);
  const breakdown = { ...blockTokens, template: Math.max(0, tokens - Object.values(blockTokens).reduce((a, b) => a + b, 0)) };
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
    breakdown,
    omitted,
    excluded,
    unknownExcludes,
    diff: { profile: profileDiff, included: diffOn },
  };
}

/** Grava o pacote em tasks/T-NNN/packs/ (gitignored). */
export function savePack(root, pack) {
  const task = requireActiveTask(root);
  const file = path.join(task.dir, 'packs', `${pack.stage}.md`);
  writeFileAtomic(file, pack.text);
  return file;
}
