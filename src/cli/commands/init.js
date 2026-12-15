import path from 'node:path';
import { parse, baseDir, printJson } from '../args.js';
import { scaffoldProject } from '../../core/scaffold.js';
import { loadPreset } from '../../core/pipeline.js';
import { registerProject } from '../../core/registry.js';
import { getStackPreset } from '../../core/profiles.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, {
    name: { type: 'string' },
    slug: { type: 'string' },
    preset: { type: 'string' },
    stack: { type: 'string' },
    'claude-md': { type: 'boolean' },
    'no-claude-md': { type: 'boolean' },
  });
  const root = path.resolve(baseDir(ctx, values), positionals[0] ?? '.');
  const pipeline = values.preset ? loadPreset(values.preset, ctx.env) : undefined;

  // D-024: o CLAUDE.md só é tocado com confirmação explícita.
  let claudeMd = Boolean(values['claude-md']);
  if (!values['claude-md'] && !values['no-claude-md'] && ctx.isTTY && ctx.confirm) {
    claudeMd = await ctx.confirm('Adicionar o trecho do Hub ao CLAUDE.md?');
  }
  const profiles = values.stack ? getStackPreset(values.stack) : undefined; // D-061: preset de stack como ponto de partida
  const r = scaffoldProject(root, { name: values.name, slug: values.slug, pipeline, profiles, claudeMd });
  const entry = registerProject({ slug: r.slug, name: r.name, path: root }, ctx.env);

  if (values.json) return printJson(ctx, { ...r, path: entry.path });
  ctx.out(`Projeto "${r.name}" (${r.slug}) pronto em ${root}`);
  ctx.out(`  criados: ${r.created.length}${r.skipped.length ? ` · já existiam: ${r.skipped.length}` : ''}`);
  ctx.out(`  CLAUDE.md: ${{ added: 'trecho adicionado', present: 'trecho já presente', skipped: 'não alterado' }[r.claudeMd]}`);
  ctx.out('Próximo: `aihub task new "<título>"`; cole .ai-pipeline/CONTRACT.md nas instruções dos chats (`aihub contract --copy`).');
}
