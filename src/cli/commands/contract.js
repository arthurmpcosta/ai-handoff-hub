import { parse, projectRoot } from '../args.js';
import { loadPipeline } from '../../core/pipeline.js';
import { writeContract } from '../../core/contract.js';
import { copyToClipboard } from '../../core/clipboard.js';

export async function run(argv, ctx) {
  const { values } = parse(argv, { copy: { type: 'boolean' } });
  const root = projectRoot(ctx, values);
  const text = writeContract(root, loadPipeline(root));
  ctx.out('CONTRACT.md regenerado.');
  if (values.copy) {
    copyToClipboard(text, ctx.env);
    ctx.out('Copiado para o clipboard — cole nas instruções fixas do Project/Gem.');
  }
}
