import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const PIPELINE_DIR = '.ai-pipeline';

/** Raiz do repositório da ferramenta (templates/, schemas/). */
export const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Pasta global (~/.ai-hub); AIHUB_HOME permite sobrescrever (testes). */
export function globalDir(env = process.env) {
  return env.AIHUB_HOME ? path.resolve(env.AIHUB_HOME) : path.join(os.homedir(), '.ai-hub');
}

export const pipelinePath = (root, ...parts) => path.join(root, PIPELINE_DIR, ...parts);
