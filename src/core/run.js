import fs from 'node:fs';
import { pipelinePath } from './paths.js';
import { exists, readJson, writeJson } from './fsutil.js';

/**
 * Marcador de execução do Claude Code (`aihub stage start`). É a única fonte do status
 * "executando" na UI: sem marcador, o Hub nunca afirma que algo está rodando.
 */
const runFile = (root) => pipelinePath(root, 'run.json');

export function markRunning(root, { task, stage }) {
  const data = { task, stage, started_at: new Date().toISOString() };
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
