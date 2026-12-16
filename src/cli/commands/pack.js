import fs from 'node:fs';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { buildPack, savePack } from '../../core/packer.js';
import { copyToClipboard } from '../../core/clipboard.js';
import { saveToDropzone } from '../../core/dropzone.js';
import { AihubError } from '../../core/fsutil.js';
import { resolveToolUrl } from '../../core/settings.js';
import { openUrl } from '../../core/open-in.js';
import { loadProject } from '../../core/project.js';

/** D-154: `--open` abre a URL configurada da ferramenta; sem URL, avisa e não abre nada. Nunca mexe no clipboard. */
async function maybeOpen(values, pack, root, ctx) {
  if (!values.open) return { opened: false, url: null };
  if (pack.tool === 'claude-code') {
    ctx.err?.('AVISO: --open ignorado: a etapa atual é do Claude Code (use /hub-run).');
    return { opened: false, url: null };
  }
  const url = resolveToolUrl(loadProject(root).slug, pack.tool, ctx.env);
  if (!url) {
    ctx.err?.(`AVISO: nenhuma URL configurada para ${pack.tool}; defina "tool_urls" no settings.json do Hub. Nada foi aberto.`);
    return { opened: false, url: null };
  }
  try {
    await (ctx.openUrl ?? openUrl)(url);
    return { opened: true, url };
  } catch (e) {
    ctx.err?.(`AVISO: ${e.message}`);
    return { opened: false, url };
  }
}

export async function run(argv, ctx) {
  const { values } = parse(argv, {
    profile: { type: 'string' },
    'no-copy': { type: 'boolean' },
    print: { type: 'boolean' },
    out: { type: 'string' },
    dropzone: { type: 'boolean' },
    'exclude-file': { type: 'string', multiple: true },
    'no-diff': { type: 'boolean' },
    xray: { type: 'boolean' },
    open: { type: 'boolean' },
  });
  const root = projectRoot(ctx, values);
  // Exclusões pontuais (D-066): valem só para esta montagem e nunca tocam project.json.
  const filters = { excludeFiles: values['exclude-file'] ?? [], includeDiff: values['no-diff'] ? false : undefined };
  const pack = buildPack(root, { profile: values.profile, ...filters });
  if (pack.unknownExcludes.length) ctx.err?.(`AVISO: --exclude-file ignorado (não está no pacote): ${pack.unknownExcludes.join(', ')}`);
  if (values.xray) return xray(ctx, values, pack);

  // D-033/D-040: Dropzone na CLI, com paridade com o Hub. Grava o pacote completo; só o prompt reduzido sai.
  if (values.dropzone) {
    if (pack.tool === 'claude-code') throw new AihubError('A etapa atual é do Claude Code: ele lê o projeto do disco, sem Dropzone. Use `/hub-run`.', 'bad_stage');
    const dz = saveToDropzone(root, { profile: values.profile, ...filters }, ctx.env);
    const copy = !values['no-copy'] && !values.print;
    if (copy) copyToClipboard(dz.prompt, ctx.env);
    if (values.print) return ctx.out(dz.prompt);
    const op = await maybeOpen(values, pack, root, ctx);
    if (values.json) return printJson(ctx, { stage: dz.stage, tool: dz.tool, profile: dz.profile, path: dz.path, bytes: dz.bytes, tokens: dz.tokens, copied: copy, opened: op.opened });
    ctx.out(`Pacote completo gravado na Dropzone: ${dz.path}  (${dz.tokens.full} tokens estimados)`);
    ctx.out(`  Anexe esse arquivo na conversa do ${pack.tool} e cole o prompt (${dz.tokens.prompt} tokens). Uma nova gravação substitui o arquivo.`);
    ctx.out(copy ? '  prompt copiado para o clipboard.' : '  prompt não copiado (--no-copy).');
    return;
  }
  const saved = savePack(root, pack);
  if (values.out) fs.writeFileSync(path.resolve(ctx.cwd, values.out), pack.text, 'utf8');

  // Claude Code lê do disco; chats recebem o pacote por clipboard (D-001).
  const shouldCopy = !values['no-copy'] && !values.print && pack.tool !== 'claude-code';
  if (shouldCopy) copyToClipboard(pack.text, ctx.env);

  if (values.print) return ctx.out(pack.text);
  const op = await maybeOpen(values, pack, root, ctx);
  const summary = {
    stage: pack.stage, tool: pack.tool, profile: pack.profile, tokens: pack.tokens, limit: pack.limit,
    level: pack.level?.level ?? null, percent: pack.level?.percent ?? null, files: pack.files.length,
    redactions: pack.redactions, copied: shouldCopy, saved, opened: op.opened,
  };
  if (values.json) return printJson(ctx, summary);
  ctx.out(`Pacote da etapa "${pack.stageLabel}" → ${pack.tool}  (perfil ${pack.profile}, ${pack.files.length} arquivos)`);
  ctx.out(`  tokens estimados: ${pack.tokens}${pack.limit ? ` / ${pack.limit} (${pack.level?.percent}% — ${pack.level?.level})` : ' (sem limite)'}`);
  if (pack.redactions) ctx.out(`  ${pack.redactions} trecho(s) com aparência de segredo foram mascarados.`);
  ctx.out(`  salvo em ${saved}`);
  ctx.out(shouldCopy ? '  copiado para o clipboard.' : pack.tool === 'claude-code' ? '  etapa do Claude Code: rode /hub-run no terminal.' : '  não copiado.');
  if (pack.excluded.length || values['no-diff']) ctx.out(`  filtros pontuais: ${pack.excluded.length} arquivo(s) excluído(s)${values['no-diff'] ? ', diff desativado' : ''} (não alteram o perfil).`);
  if (op.opened) ctx.out(`  aberto no navegador: ${op.url}`);
  if (pack.level?.level === 'over') ctx.out('  AVISO: acima do limite — reduza o perfil (--profile), use --xray para ver o que pesa ou `aihub pack --dropzone`.');
}

const LABELS = { state: 'Estado da tarefa', decisions: 'Decisões travadas', last_handoff: 'Último handoff', diff: 'Alterações Git', files: 'Arquivos', template: 'Template e estrutura' };

/** Raio-X na CLI (D-066): composição, maiores arquivos e omitidos. Não copia nem salva nada. */
function xray(ctx, values, pack) {
  const top = [...pack.files].sort((a, b) => b.tokens - a.tokens || a.path.localeCompare(b.path)).slice(0, 15);
  if (values.json) {
    return printJson(ctx, { stage: pack.stage, profile: pack.profile, tokens: pack.tokens, limit: pack.limit, level: pack.level?.level ?? null, files: pack.files.length, breakdown: pack.breakdown, top_files: top, omitted: pack.omitted, excluded: pack.excluded, unknown_excludes: pack.unknownExcludes, diff: pack.diff });
  }
  ctx.out(`Raio-X da etapa "${pack.stageLabel}" (perfil ${pack.profile}) — estimativa, sem copiar nem salvar`);
  ctx.out(`  total: ${pack.tokens}${pack.limit ? ` / ${pack.limit} (${pack.level?.percent}%)` : ''} tokens, ${pack.files.length} arquivos`);
  ctx.out('  composição:');
  for (const [k, label] of Object.entries(LABELS)) ctx.out(`    ${label.padEnd(22)} ${String(pack.breakdown[k]).padStart(8)}`);
  ctx.out(`  maiores arquivos (${top.length} de ${pack.files.length}):`);
  for (const f of top) ctx.out(`    ${String(f.tokens).padStart(8)}  ${f.path}`);
  if (pack.omitted.length) {
    ctx.out(`  omitidos (${pack.omitted.length}):`);
    for (const o of pack.omitted) ctx.out(`    ${(o.reason === 'size' ? 'tamanho' : 'binário').padEnd(7)}  ${o.path}`);
  }
  if (pack.excluded.length) ctx.out(`  excluídos pontualmente (${pack.excluded.length}): ${pack.excluded.map((e) => e.path).join(', ')}`);
  if (!pack.diff.included) ctx.out(`  diff: desativado (${pack.diff.profile ? 'por --no-diff' : 'pelo perfil'})`);
}
