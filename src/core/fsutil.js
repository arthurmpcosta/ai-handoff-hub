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
