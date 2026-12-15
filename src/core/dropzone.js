import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { globalDir } from './paths.js';
import { writeFileAtomic, AihubError, readJson } from './fsutil.js';
import { readTask } from './task.js';
import { buildPack } from './packer.js';
import { loadProject } from './project.js';
import { estimateTokens } from './tokens.js';

export const dropzonePath = (slug, env = process.env) => path.join(globalDir(env), 'dropzone', `${slug}.md`);
/** D-092: um arquivo de metadados por projeto, FORA do repositório (revisa a D-053), gravado depois do .md. */
export const dropzoneMetaPath = (slug, env = process.env) => path.join(globalDir(env), 'dropzone', `${slug}.meta.json`);

const META_FIELDS = { project_path: 'string', task: 'string', stage: 'string', profile: 'string', excluded_count: 'number', include_diff: 'boolean', saved_at: 'string', bytes: 'number', sha256: 'string' };
const validMeta = (m) => Boolean(m) && typeof m === 'object' && Object.entries(META_FIELDS).every(([k, t]) => typeof m[k] === t);
const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/**
 * Estado real da Dropzone do projeto (D-093/D-103), cruzando meta e disco. O sha256 é calculado SÓ aqui, sob demanda
 * (nunca em buildWorkspace):
 *  - sem .md → exists:false;
 *  - .md sem meta válida (anterior à T-004 ou sidecar perdido) → exists:true, meta:null, modified_externally:false, stale:false;
 *  - sha256 diferente → modified_externally:true, SEM tarefa/etapa (a origem não é confirmável);
 *  - tarefa/etapa/caminho diferentes dos atuais → stale:true.
 * `stale:false` confirma só a origem registrada; não prova que o conteúdo seja o pacote que seria montado agora.
 */
export function dropzoneStatus(root, env = process.env) {
  const project = loadProject(root);
  const file = dropzonePath(project.slug, env);
  const base = { path: file, meta_path: dropzoneMetaPath(project.slug, env), exists: false, bytes: null, meta: null, modified_externally: false, stale: false, current: null };
  let current = null;
  try {
    const t = project.active_task ? readTask(root, project.active_task) : null;
    current = { task: t?.data.id ?? null, stage: t?.data.current_stage ?? null };
  } catch { /* sem tarefa legível: current fica null e nada é afirmado */ }
  if (!fs.existsSync(file)) return { ...base, current };
  const st = fs.statSync(file);
  const out = { ...base, exists: true, bytes: st.size, current };
  let meta = null;
  try {
    const raw = readJson(out.meta_path);
    if (validMeta(raw)) meta = raw;
  } catch { /* ausente ou ilegível = legado */ }
  if (!meta) return out;
  if (sha256File(file) !== meta.sha256) return { ...out, modified_externally: true };
  const stale = !current || current.task !== meta.task || current.stage !== meta.stage || !sameDir(meta.project_path, root);
  return { ...out, meta, stale };
}

/**
 * Dropzone (D-009, 004 §3): grava o pacote completo em ~/.ai-hub/dropzone/<slug>.md e devolve
 * só o prompt da etapa, que aponta para o arquivo anexo. Nada é copiado aqui: a cópia do prompt
 * é um gesto separado do usuário (D-028).
 */
export function saveToDropzone(root, { profile, excludeFiles, includeDiff } = {}, env = process.env) {
  const slug = loadProject(root).slug;
  const file = dropzonePath(slug, env);
  // Paridade com /pack (D-066/D-076): o arquivo e o prompt usam exatamente os mesmos filtros efêmeros.
  const full = buildPack(root, { profile, excludeFiles, includeDiff });
  const prompt = buildPack(root, { profile, excludeFiles, includeDiff, attachment: path.basename(file) });
  try {
    writeFileAtomic(file, full.text);
  } catch (e) {
    throw new AihubError(`Falha ao gravar na Dropzone (${file}): ${e.code ?? e.message}`, 'dropzone_failed');
  }
  const bytes = Buffer.byteLength(full.text, 'utf8');
  // Metadados DEPOIS do .md. Se falhar, remove o sidecar antigo (senão descreveria o arquivo anterior): fica como "legado".
  const meta = {
    project_path: path.resolve(root), task: full.taskId, stage: full.stage, profile: full.profile, excluded_count: full.excluded.length,
    include_diff: full.diff.included, saved_at: new Date().toISOString(), bytes, sha256: crypto.createHash('sha256').update(full.text, 'utf8').digest('hex'),
  };
  let metaError = null;
  try {
    writeFileAtomic(dropzoneMetaPath(slug, env), JSON.stringify(meta, null, 2) + '\n');
  } catch (e) {
    metaError = e.code ?? e.message;
    try { fs.rmSync(dropzoneMetaPath(slug, env), { force: true }); } catch { /* melhor esforço */ }
  }
  return {
    path: file,
    name: path.basename(file),
    bytes,
    meta: metaError ? null : meta,
    metaError,
    prompt: prompt.text,
    tokens: { full: full.tokens, prompt: estimateTokens(prompt.text) },
    stage: full.stage,
    tool: full.tool,
    profile: full.profile,
    taskId: full.taskId,
    files: full.files.length,
    excluded: full.excluded.length,
    unknownExcludes: full.unknownExcludes,
    diff: full.diff,
  };
}
