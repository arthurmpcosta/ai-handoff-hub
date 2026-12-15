import fs from 'node:fs';
import path from 'node:path';
import { globalDir } from './paths.js';
import { exists, readJson, writeJson } from './fsutil.js';
import { findProjectRoot, loadProject } from './project.js';

export const DEFAULT_PORT = 4317;
const infoFile = (env) => path.join(globalDir(env), 'server.json');

export function writeServerInfo(env, info) {
  writeJson(infoFile(env), info);
}

export function clearServerInfo(env, pid = process.pid) {
  try {
    if (exists(infoFile(env)) && readJson(infoFile(env)).pid === pid) fs.rmSync(infoFile(env), { force: true });
  } catch { /* nada a limpar */ }
}

/** Servidor do Hub em execução (confirmado por /api/health), ou null. */
export async function runningHub(env = process.env) {
  if (!exists(infoFile(env))) return null;
  let info;
  try {
    info = readJson(infoFile(env));
    const r = await fetch(`http://127.0.0.1:${info.port}/api/health`, { signal: AbortSignal.timeout(500) });
    const body = await r.json();
    return body.ok && body.service === 'ai-handoff-hub' ? info : null;
  } catch {
    return null;
  }
}

/**
 * Avisa o Hub (se estiver rodando) qual projeto o terminal está usando, para o alerta de
 * divergência (002 §5.2). Falha em silêncio: a CLI nunca depende do Hub (D-003).
 */
export async function notifyTerminal(env, cwd) {
  try {
    const root = findProjectRoot(cwd);
    if (!root || !exists(infoFile(env))) return;
    const info = await runningHub(env);
    if (!info) return;
    await fetch(`http://127.0.0.1:${info.port}/api/terminal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: loadProject(root).slug, path: root }),
      signal: AbortSignal.timeout(500),
    });
  } catch { /* silencioso */ }
}
