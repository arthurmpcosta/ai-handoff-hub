import fs from 'node:fs';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { ingestHandoff } from '../../core/ingest.js';
import { ingestInbox } from '../../core/inbox.js';

function report(ctx, r, label) {
  if (r.ok) {
    ctx.out(`${label}OK${r.dryRun ? ' (dry-run, nada gravado)' : ` → ${r.file}`}  etapa ${r.stage} → ${r.to ?? 'concluída'}`);
    for (const d of r.decisions ?? []) {
      if (typeof d === 'object') ctx.out(`  ${d.id}${d.renumbered ? ` (renumerada; veio como ${d.original})` : ''}: ${d.text}`);
    }
    for (const w of r.warnings ?? []) ctx.out(`  aviso: ${w.message}`);
    return;
  }
  ctx.err(`${label}REJEITADO`);
  for (const e of r.errors) ctx.err(`  - ${e.message}`);
  ctx.err('\nPedido de reformatação (cole no chat):\n' + r.reformatRequest);
}

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, { 'dry-run': { type: 'boolean' } });
  const root = projectRoot(ctx, values);
  const src = positionals[0];

  if (!src) {
    const results = ingestInbox(root);
    if (!results.length) return ctx.out('inbox/ vazia.');
    if (values.json) printJson(ctx, results);
    else results.forEach((r) => report(ctx, r, `${r.file}: `));
    return results.every((r) => r.ok) ? 0 : 2;
  }
  const text = src === '-' ? await ctx.stdin() : fs.readFileSync(path.resolve(ctx.cwd, src), 'utf8');
  const r = ingestHandoff(root, text, { dryRun: values['dry-run'] });
  if (values.json) printJson(ctx, r);
  else report(ctx, r, '');
  return r.ok ? 0 : 2;
}
