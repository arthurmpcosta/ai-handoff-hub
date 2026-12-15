import path from 'node:path';
import { parse, printJson } from '../args.js';
import { AihubError } from '../../core/fsutil.js';
import { PIPELINE_DIR } from '../../core/paths.js';
import { exists } from '../../core/fsutil.js';
import { listProjects, unregisterProject, pruneCandidates, pruneProjects } from '../../core/registry.js';

/**
 * aihub projects list | remove <slug> | prune [--yes]  (D-086/D-090/D-101)
 * Só altera ~/.ai-hub/projects.json: nenhuma pasta de projeto, .ai-pipeline/ ou arquivo da Dropzone é apagado.
 */
export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, { yes: { type: 'boolean' } });
  const [sub = 'list', arg] = positionals;
  const fmt = (p) => `${p.slug.padEnd(24)} ${p.path}`;

  if (sub === 'list') {
    const rows = listProjects(ctx.env).map((p) => ({ slug: p.slug, name: p.name, path: p.path, last_access: p.last_access, available: exists(path.join(p.path, PIPELINE_DIR, 'project.json')) }));
    if (values.json) return printJson(ctx, rows);
    if (!rows.length) ctx.out('Nenhum projeto cadastrado.');
    for (const r of rows) ctx.out(`${r.available ? ' ' : '!'} ${fmt(r)}${r.available ? '' : '   (pasta sem .ai-pipeline/project.json)'}`);
    return;
  }

  if (sub === 'remove') {
    if (!arg) throw new AihubError('Uso: aihub projects remove <slug>', 'bad_args');
    const entry = unregisterProject(arg, ctx.env);
    if (!entry) throw new AihubError(`Projeto "${arg}" não está no registro.`, 'unknown_project');
    if (values.json) return printJson(ctx, { removed: entry, files_preserved: true });
    ctx.out(`Removido da lista: ${entry.slug} (${entry.path}). Nenhum arquivo foi apagado; \`aihub open\` na pasta o registra de novo.`);
    return;
  }

  if (sub === 'prune') {
    const candidates = pruneCandidates(ctx.env);
    if (!values.yes) {
      // Sem --yes só lista (D-090): a limpeza é sempre uma confirmação explícita.
      if (values.json) return printJson(ctx, { dry_run: true, candidates });
      if (!candidates.length) return void ctx.out('Nada a limpar: todas as entradas têm .ai-pipeline/project.json.');
      ctx.out(`${candidates.length} entrada(s) sem .ai-pipeline/project.json:`);
      for (const p of candidates) ctx.out(`  ${fmt(p)}`);
      ctx.out('\nNada foi alterado. Se alguma pasta está em disco removível ou rede, reconecte-a antes. Rode `aihub projects prune --yes` para remover só estas entradas do registro (nenhum arquivo é apagado).');
      return;
    }
    const r = pruneProjects(ctx.env, candidates.map((p) => p.slug)); // o conjunto mostrado, nunca mais que ele (D-109)
    if (values.json) return printJson(ctx, r);
    ctx.out(`${r.removed.length} entrada(s) removida(s) do registro.`);
    for (const p of r.removed) ctx.out(`  ${fmt(p)}`);
    if (r.skipped.length) ctx.out(`${r.skipped.length} voltaram a estar disponíveis e foram mantidas.`);
    return;
  }

  throw new AihubError(`Subcomando desconhecido: ${sub}. Use list, remove <slug> ou prune [--yes].`, 'bad_args');
}
