import path from 'node:path';
import { parseArgs } from 'node:util';
import { requireProjectRoot } from '../core/project.js';

/** parseArgs com opções globais (--json, --cwd) e permissivo com posicionais. */
export function parse(argv, options = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { json: { type: 'boolean' }, cwd: { type: 'string' }, ...options },
  });
  return { values, positionals };
}

export const baseDir = (ctx, values) => (values.cwd ? path.resolve(ctx.cwd, values.cwd) : ctx.cwd);
export const projectRoot = (ctx, values) => requireProjectRoot(baseDir(ctx, values));
export const printJson = (ctx, data) => ctx.out(JSON.stringify(data, null, 2));
