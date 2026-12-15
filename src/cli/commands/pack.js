import fs from 'node:fs';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { buildPack, savePack } from '../../core/packer.js';
import { copyToClipboard } from '../../core/clipboard.js';

export async function run(argv, ctx) {
  const { values } = parse(argv, {
    profile: { type: 'string' },
    'no-copy': { type: 'boolean' },
    print: { type: 'boolean' },
    out: { type: 'string' },
  });
  const root = projectRoot(ctx, values);
  const pack = buildPack(root, { profile: values.profile });
  const saved = savePack(root, pack);
  if (values.out) fs.writeFileSync(path.resolve(ctx.cwd, values.out), pack.text, 'utf8');

  // Claude Code lê do disco; chats recebem o pacote por clipboard (D-001).
  const shouldCopy = !values['no-copy'] && !values.print && pack.tool !== 'claude-code';
  if (shouldCopy) copyToClipboard(pack.text, ctx.env);

  if (values.print) return ctx.out(pack.text);
  const summary = {
    stage: pack.stage, tool: pack.tool, profile: pack.profile, tokens: pack.tokens, limit: pack.limit,
    level: pack.level?.level ?? null, percent: pack.level?.percent ?? null, files: pack.files.length,
    redactions: pack.redactions, copied: shouldCopy, saved,
  };
  if (values.json) return printJson(ctx, summary);
  ctx.out(`Pacote da etapa "${pack.stageLabel}" → ${pack.tool}  (perfil ${pack.profile}, ${pack.files.length} arquivos)`);
  ctx.out(`  tokens estimados: ${pack.tokens}${pack.limit ? ` / ${pack.limit} (${pack.level?.percent}% — ${pack.level?.level})` : ' (sem limite)'}`);
  if (pack.redactions) ctx.out(`  ${pack.redactions} trecho(s) com aparência de segredo foram mascarados.`);
  ctx.out(`  salvo em ${saved}`);
  ctx.out(shouldCopy ? '  copiado para o clipboard.' : pack.tool === 'claude-code' ? '  etapa do Claude Code: rode /run no terminal.' : '  não copiado.');
  if (pack.level?.level === 'over') ctx.out('  AVISO: acima do limite — reduza o perfil (--profile) ou use a Dropzone (Fase 2).');
}
