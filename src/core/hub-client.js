import fs from 'node:fs';
import path from 'node:path';
import { globalDir } from './paths.js';
import { exists, readJson, AihubError } from './fsutil.js';
import { findProjectRoot, loadProject } from './project.js';

export const DEFAULT_PORT = 4317;
export const HUB_SERVICE = 'ai-handoff-hub';
export const SERVER_LOCK_STALE_MS = 30_000; // D-045: expiração de lock órfão
const infoFile = (env) => path.join(globalDir(env), 'server.json');
export const serverLogFile = (env) => path.join(globalDir(env), 'server.log');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** server.json guarda porta, PID e o token de encerramento; permissão 0o600 em POSIX (D-046). */
export function writeServerInfo(env, info) {
  const f = infoFile(env);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(info, null, 2) + '\n', { mode: 0o600 });
  if (process.platform !== 'win32') fs.chmodSync(f, 0o600);
}

export function clearServerInfo(env, pid = process.pid) {
  try {
    if (exists(infoFile(env)) && readJson(infoFile(env)).pid === pid) fs.rmSync(infoFile(env), { force: true });
  } catch { /* nada a limpar */ }
}

async function fetchHealth(port, timeoutMs = 500) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await r.json();
    return body?.ok && body.service === HUB_SERVICE ? body : null;
  } catch {
    return null;
  }
}

/** Servidor do Hub em execução (confirmado por /api/health), ou null. Inclui `health` (versão, pid). */
export async function runningHub(env = process.env) {
  if (!exists(infoFile(env))) return null;
  try {
    const info = readJson(infoFile(env));
    const health = await fetchHealth(info.port);
    return health ? { ...info, health } : null;
  } catch {
    return null;
  }
}

/**
 * Lock global da sequência checar → subir → esperar (D-036/D-045): arquivo exclusivo com expiração de 30 s
 * e liberação garantida em `finally`, inclusive quando o health estoura o timeout.
 */
export async function withServerLock(env, fn, { waitMs = 8000 } = {}) {
  const file = path.join(globalDir(env), '.server.lock');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const started = Date.now();
  for (;;) {
    try {
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now() }), { flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let stale = false;
      try { stale = Date.now() - fs.statSync(file).mtimeMs > SERVER_LOCK_STALE_MS; } catch { continue; }
      if (stale) { fs.rmSync(file, { force: true }); continue; }
      if (Date.now() - started > waitMs) throw new AihubError('Outro `aihub open` está subindo o Hub. Tente de novo em instantes.', 'locked');
      await sleep(100);
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(file, { force: true });
  }
}

/** Espera o /api/health do servidor registrado (ou de uma porta). Devolve o health ou null no timeout. */
export async function waitForHealth(env, { timeoutMs = 5000, alive = () => true } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const hub = await runningHub(env);
    if (hub) return hub;
    if (!alive()) return null;
    await sleep(100);
  }
  return null;
}

/**
 * Encerra o Hub registrado (D-034/D-037): só age depois de /api/health confirmar serviço E PID de server.json.
 * Ordem: POST /api/shutdown com token → espera ~3 s → kill do PID confirmado. server.json órfão é limpo.
 */
export async function stopHub(env = process.env, { graceMs = 3000 } = {}) {
  const f = infoFile(env);
  if (!exists(f)) return { status: 'not_running' };
  let info;
  try {
    info = readJson(f);
  } catch {
    fs.rmSync(f, { force: true });
    return { status: 'orphan_cleaned', reason: 'server.json ilegível' };
  }
  const health = await fetchHealth(info.port, 1000);
  if (!health || health.pid !== info.pid) {
    fs.rmSync(f, { force: true }); // nunca mata um PID cuja identidade não foi confirmada
    return { status: 'orphan_cleaned', reason: health ? 'a porta pertence a outro processo' : 'servidor não responde' };
  }
  let via = 'shutdown';
  if (info.token) {
    try {
      await fetch(`http://127.0.0.1:${info.port}/api/shutdown`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: info.token }), signal: AbortSignal.timeout(2000),
      });
    } catch { /* o kill abaixo cobre */ }
  }
  const until = Date.now() + graceMs;
  while (Date.now() < until && (await fetchHealth(info.port, 300))) await sleep(100);
  if (await fetchHealth(info.port, 300)) {
    via = 'kill';
    try { process.kill(info.pid); } catch { /* já saiu */ }
    for (let i = 0; i < 20 && (await fetchHealth(info.port, 200)); i++) await sleep(100);
  }
  clearServerInfo(env, info.pid);
  if (exists(f) && (() => { try { return readJson(f).pid === info.pid; } catch { return true; } })()) fs.rmSync(f, { force: true });
  return { status: 'stopped', via, pid: info.pid, port: info.port };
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
