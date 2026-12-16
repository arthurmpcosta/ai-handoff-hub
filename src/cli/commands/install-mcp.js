import path from 'node:path';
import { parse } from '../args.js';
import { TOOL_ROOT } from '../../core/paths.js';
import { copyToClipboard } from '../../core/clipboard.js';

const q = (s) => (/^[\w@%+=:,./\\-]+$/.test(s) ? s : `"${s.replace(/(["\\])/g, '\\$1')}"`);

/** Comando que o usuário executa (D-150): o Hub nunca grava configuração do Claude Code nem .mcp.json. */
export function mcpAddCommand() {
  return `claude mcp add --scope user aihub -- node ${q(path.join(TOOL_ROOT, 'bin', 'aihub.js'))} mcp`;
}

export async function run(argv, ctx) {
  const { values } = parse(argv, { copy: { type: 'boolean' } });
  const cmd = mcpAddCommand();
  if (values.copy) copyToClipboard(cmd, ctx.env);
  if (values.json) { ctx.out(JSON.stringify({ command: cmd, copied: Boolean(values.copy) }, null, 2)); return 0; }
  ctx.out(cmd);
  if (values.copy) {
    ctx.err('Comando copiado. Cole no terminal para registrar o MCP (nada foi gravado).');
  } else {
    ctx.err('Execute o comando acima no terminal para registrar o MCP (o Hub não altera a configuração do Claude Code).');
  }
  return 0;
}
