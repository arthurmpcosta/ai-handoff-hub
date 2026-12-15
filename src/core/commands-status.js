import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOOL_ROOT } from './paths.js';

/** Pasta dos slash commands: --dir, AIHUB_CLAUDE_COMMANDS_DIR ou ~/.claude/commands. */
export function commandsTarget(values = {}, env = process.env) {
  return values.dir ? path.resolve(values.dir) : env.AIHUB_CLAUDE_COMMANDS_DIR ? path.resolve(env.AIHUB_CLAUDE_COMMANDS_DIR) : path.join(os.homedir(), '.claude', 'commands');
}

/**
 * Compara os `hub-*.md` que acompanham a ferramenta com os instalados (D-132/D-135).
 * `installed` = há ao menos um hub-*.md no destino. Só avisa (`needs_update`) se algum diverge ou, havendo
 * instalação parcial, algum falta; instalação ausente nunca é falso positivo.
 */
export function commandsStatus(env = process.env, { dir } = {}) {
  const src = path.join(TOOL_ROOT, 'claude-commands');
  const dest = commandsTarget({ dir }, env);
  const files = fs.existsSync(src) ? fs.readdirSync(src).filter((f) => /^hub-.+\.md$/.test(f)).sort() : [];
  const outdated = [];
  const missing = [];
  let present = 0;
  for (const f of files) {
    const target = path.join(dest, f);
    let have;
    try {
      have = fs.readFileSync(target);
    } catch {
      missing.push(f);
      continue;
    }
    present++;
    if (!have.equals(fs.readFileSync(path.join(src, f)))) outdated.push(f);
  }
  const installed = present > 0;
  return { dir: dest, installed, outdated, missing: installed ? missing : [], needs_update: installed && (outdated.length > 0 || missing.length > 0) };
}
