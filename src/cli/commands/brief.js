import { parse, projectRoot, printJson } from '../args.js';
import { buildBrief } from '../../core/brief.js';

/**
 * aihub brief [parte] [--part <nome>] [--full-decisions] [--json]: briefing enxuto no stdout (D-117/D-124/D-133).
 * Não grava arquivo. Palavras extras depois da parte são ignoradas (observações livres do /hub-run).
 */
export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, { part: { type: 'string' }, 'full-decisions': { type: 'boolean' } });
  const root = projectRoot(ctx, values);
  const part = values.part ?? positionals[0] ?? null;
  const b = buildBrief(root, { part, fullDecisions: Boolean(values['full-decisions']) });
  if (values.json) return printJson(ctx, b);
  ctx.out(b.text.replace(/\n$/, ''));
  return 0;
}
