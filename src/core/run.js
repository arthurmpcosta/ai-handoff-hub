import fs from 'node:fs';
import path from 'node:path';
import { pipelinePath } from './paths.js';
import { exists, readJson, writeJson, writeFileAtomic, AihubError } from './fsutil.js';
import { slugify } from './project.js';
import { taskDir } from './task.js';

/**
 * Marcador de execução do Claude Code (`aihub stage start`). É a única fonte do status
 * "executando" na UI: sem marcador, o Hub nunca afirma que algo está rodando.
 * `part` (D-129) é o id normalizado da parte do Plano de Execução em andamento.
 */
const runFile = (root) => pipelinePath(root, 'run.json');

export function markRunning(root, { task, stage, part = null }) {
  const data = { task, stage, ...(part ? { part } : {}), started_at: new Date().toISOString() };
  writeJson(runFile(root), data);
  return data;
}

export function readRun(root) {
  try {
    return exists(runFile(root)) ? readJson(runFile(root)) : null;
  } catch {
    return null;
  }
}

export function clearRun(root) {
  fs.rmSync(runFile(root), { force: true });
}

/* ------------------------- checkpoints por parte (D-128/D-134) ------------------------- */

export const CHECKPOINT_MAX_BYTES = 4096;
const CHECKPOINT_FILE = /^checkpoint-(\d{2,})-(.+)\.md$/;

/** Nome de parte → id normalizado (mesma regra do parser do plano): sem prefixo "Parte"/numeração, sem acento, slug. */
export function normalizePartName(raw) {
  const stripped = String(raw ?? '')
    .trim()
    .replace(/^parte(?:\s*:\s*|\s+(?=\d))/i, '')
    .replace(/^\d+\s*(?:[:.\-–—)]\s*|\s+)/, '')
    .replace(/^[:\-–—]\s*/, '')
    .replace(/^\d+\s*(?:[:.\-–—)]\s*|\s+)/, '');
  return slugify(stripped) || slugify(String(raw ?? ''));
}

/** Pasta efêmera da tarefa (isolada por taskId; ignorada pelo git). */
export const taskRunDir = (root, taskId) => path.join(taskDir(root, taskId), 'run');

export function listCheckpoints(root, taskId) {
  let dir;
  try {
    dir = taskRunDir(root, taskId);
  } catch {
    return [];
  }
  if (!exists(dir)) return [];
  return fs.readdirSync(dir)
    .map((file) => ({ file, m: CHECKPOINT_FILE.exec(file) }))
    .filter((x) => x.m)
    .map(({ file, m }) => ({ file, seq: Number(m[1]), part: m[2], bytes: fs.statSync(path.join(dir, file)).size }))
    .sort((a, b) => a.seq - b.seq);
}

/** Grava (ou substitui) o checkpoint de uma parte. Limite de 4 KB; nome vazio/inseguro é rejeitado. */
export function saveCheckpoint(root, taskId, part, content) {
  const id = normalizePartName(part);
  if (!id) throw new AihubError('Nome de parte inválido ou vazio.', 'bad_args');
  const text = String(content ?? '').replace(/\r\n/g, '\n');
  if (!text.trim()) throw new AihubError('Checkpoint vazio.', 'bad_args');
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > CHECKPOINT_MAX_BYTES) {
    throw new AihubError(`Checkpoint com ${bytes} bytes; o limite é ${CHECKPOINT_MAX_BYTES} (4 KB). Resuma: objetivo, arquivos alterados, contratos novos, testes e pendências.`, 'checkpoint_too_large');
  }
  const existing = listCheckpoints(root, taskId);
  const same = existing.find((c) => c.part === id);
  const seq = same?.seq ?? Math.max(0, ...existing.map((c) => c.seq)) + 1;
  const file = same?.file ?? `checkpoint-${String(seq).padStart(2, '0')}-${id}.md`;
  const full = path.join(taskRunDir(root, taskId), file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  writeFileAtomic(full, text.endsWith('\n') ? text : text + '\n');
  return { file, seq, part: id, bytes, replaced: Boolean(same) };
}

export function readCheckpoint(root, taskId, file) {
  return fs.readFileSync(path.join(taskRunDir(root, taskId), file), 'utf8');
}

/** Apaga só `tasks/<dir>/run/` da tarefa indicada; outras tarefas ficam intactas. */
export function clearTaskRun(root, taskId) {
  let dir;
  try {
    dir = taskRunDir(root, taskId);
  } catch {
    return;
  }
  fs.rmSync(dir, { recursive: true, force: true });
}
