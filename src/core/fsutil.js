import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import { TOOL_ROOT } from './paths.js';

export function readText(file) {
  return fs.readFileSync(file, 'utf8');
}

/** Escrita atômica: grava em arquivo temporário e renomeia. */
export function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

export function readJson(file) {
  return JSON.parse(readText(file));
}

export function writeJson(file, data) {
  writeFileAtomic(file, JSON.stringify(data, null, 2) + '\n');
}

export function exists(p) {
  return fs.existsSync(p);
}

const ajv = new Ajv({ allErrors: true });
const compiled = new Map();

/** Valida `data` contra schemas/<name>.schema.json. Retorna lista de mensagens (vazia = ok). */
export function validateSchema(name, data) {
  let fn = compiled.get(name);
  if (!fn) {
    fn = ajv.compile(readJson(path.join(TOOL_ROOT, 'schemas', `${name}.schema.json`)));
    compiled.set(name, fn);
  }
  if (fn(data)) return [];
  return fn.errors.map((e) => `${e.instancePath || '(raiz)'} ${e.message}`);
}

export class AihubError extends Error {
  constructor(message, code = 'error', details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

/** Exclusão mútua simples entre processos (CLI e servidor) sobre .ai-pipeline/. */
export function withLock(lockFile, fn, { timeoutMs = Number(process.env.AIHUB_LOCK_TIMEOUT_MS) || 5000 } = {}) {
  const start = Date.now();
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  for (;;) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      fs.closeSync(fd);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        // Lock órfão (processo morto): expira após 30 s.
        if (Date.now() - fs.statSync(lockFile).mtimeMs > 30000) fs.rmSync(lockFile, { force: true });
      } catch { /* outro processo liberou */ }
      if (Date.now() - start > timeoutMs) throw new AihubError('Não foi possível obter o lock de .ai-pipeline/ (outro processo escrevendo?).', 'locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const queues = new Map(); // caminho normalizado do lock -> fim da fila (D-095)
const queueKey = (lockFile) => {
  const p = path.resolve(lockFile);
  return process.platform === 'win32' ? p.toLowerCase() : p;
};

/**
 * Versão assíncrona do lock (D-088/D-095): NUNCA usa Atomics.wait, então o event loop do servidor segue livre (SSE, /api/health,
 * outros projetos) enquanto espera. Primeiro uma fila em memória por caminho de lock (serializa as requisições do próprio
 * processo, na ordem de chegada), depois o arquivo .lock (coordena com a CLI e outros processos), com expiração de órfão em 30 s.
 * O prazo (~5 s, contado desde a chamada) esgotado vira AihubError 'locked' (409). A liberação é sempre em finally.
 * Reutilizável para .ai-pipeline/.lock e ~/.ai-hub/.registry.lock. `fn` pode ser síncrona ou assíncrona.
 */
export async function withLockAsync(lockFile, fn, { timeoutMs = Number(process.env.AIHUB_LOCK_TIMEOUT_MS) || 5000, message } = {}) {
  const deadline = Date.now() + timeoutMs;
  const key = queueKey(lockFile);
  const prev = queues.get(key) ?? Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  queues.set(key, mine);
  const done = () => { release(); if (queues.get(key) === mine) queues.delete(key); };
  const busy = () => new AihubError(message ?? 'Outra operação está utilizando este projeto. Tente novamente quando ela terminar.', 'locked');
  let held = false;
  try {
    // 1) fila em memória, com o mesmo prazo
    let timer;
    const timedOut = await Promise.race([
      prev.then(() => false),
      new Promise((r) => { timer = setTimeout(() => r(true), Math.max(0, deadline - Date.now())); }),
    ]);
    clearTimeout(timer);
    if (timedOut) throw busy();
    // 2) arquivo .lock (outros processos)
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    for (;;) {
      try {
        fs.closeSync(fs.openSync(lockFile, 'wx'));
        held = true;
        break;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try {
          if (Date.now() - fs.statSync(lockFile).mtimeMs > 30000) { fs.rmSync(lockFile, { force: true }); continue; }
        } catch { /* outro processo liberou */ }
        if (Date.now() >= deadline) throw busy();
        await sleep(25);
      }
    }
    return await fn();
  } finally {
    if (held) fs.rmSync(lockFile, { force: true });
    done();
  }
}
