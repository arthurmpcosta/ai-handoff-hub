import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from '../args.js';
import { TOOL_ROOT } from '../../core/paths.js';
import { AihubError } from '../../core/fsutil.js';

/** Pasta de destino: --dir, AIHUB_CLAUDE_COMMANDS_DIR ou ~/.claude/commands. */
export function commandsTarget(values, env) {
  return values.dir ? path.resolve(values.dir) : env.AIHUB_CLAUDE_COMMANDS_DIR ? path.resolve(env.AIHUB_CLAUDE_COMMANDS_DIR) : path.join(os.homedir(), '.claude', 'commands');
}

/**
 * aihub install-commands: copia claude-commands/*.md para ~/.claude/commands/.
 * Nunca sobrescreve em silêncio: arquivo existente e diferente é pulado, salvo --force.
 */
export async function run(argv, ctx) {
  const { values } = parse(argv, { force: { type: 'boolean' }, dir: { type: 'string' }, 'dry-run': { type: 'boolean' } });
  const src = path.join(TOOL_ROOT, 'claude-commands');
  const files = fs.existsSync(src) ? fs.readdirSync(src).filter((f) => f.endsWith('.md')).sort() : [];
  if (!files.length) throw new AihubError(`Nenhum comando encontrado em ${src}.`, 'no_commands');
  const dest = commandsTarget(values, ctx.env);
  const dry = Boolean(values['dry-run']);
  if (!dry) fs.mkdirSync(dest, { recursive: true });

  const result = { dir: dest, installed: [], unchanged: [], skipped: [], overwritten: [] };
  for (const f of files) {
    const from = path.join(src, f);
    const to = path.join(dest, f);
    const content = fs.readFileSync(from);
    if (fs.existsSync(to)) {
      if (fs.readFileSync(to).equals(content)) { result.unchanged.push(f); continue; }
      if (!values.force) { result.skipped.push(f); continue; }
      if (!dry) fs.writeFileSync(to, content);
      result.overwritten.push(f);
      continue;
    }
    if (!dry) fs.writeFileSync(to, content);
    result.installed.push(f);
  }

  if (values.json) { ctx.out(JSON.stringify(result, null, 2)); } else {
    ctx.out(`${dry ? '[dry-run] ' : ''}Destino: ${dest}`);
    for (const [k, label] of [['installed', 'instalado'], ['overwritten', 'sobrescrito (--force)'], ['unchanged', 'já atualizado'], ['skipped', 'PULADO (já existe e é diferente)']]) {
      for (const f of result[k]) ctx.out(`  ${label}: /${f.replace(/\.md$/, '')}`);
    }
    if (result.skipped.length) ctx.out('Use --force para sobrescrever os arquivos pulados.');
    ctx.out('Para ter `aihub` no terminal: npm link  (na pasta do Hub).');
  }
  return result.skipped.length ? 3 : 0;
}
