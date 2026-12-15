import fs from 'node:fs';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { buildPack, savePack } from '../../core/packer.js';
import { copyToClipboard } from '../../core/clipboard.js';
import { saveToDropzone } from '../../core/dropzone.js';
import { AihubError } from '../../core/fsutil.js';

export async function run(argv, ctx) {
  const { values } = parse(argv, {
    profile: { type: 'string' },
    'no-copy': { type: 'boolean' },
    print: { type: 'boolean' },
    out: { type: 'string' },
    dropzone: { type: 'boolean' },
  });
  const root = projectRoot(ctx, values);
  const pack = buildPack(root, { profile: values.profile });

  // D-033/D-040: Dropzone na CLI, com paridade com o Hub. Grava o pacote completo; só o prompt reduzido sai.
  if (values.dropzone) {
    if (pack.tool === 'claude-code') throw new AihubError('A etapa atual é do Claude Code: ele lê o projeto do disco, sem Dropzone. Use `/hub-run`.', 'bad_stage');
    const dz = saveToDropzone(root, { profile: values.profile }, ctx.env);
    const copy = !values['no-copy'] && !values.print;
    if (copy) copyToClipboard(dz.prompt, ctx.env);
    if (values.print) return ctx.out(dz.prompt);
    if (values.json) return printJson(ctx, { stage: dz.stage, tool: dz.tool, profile: dz.profile, path: dz.path, bytes: dz.bytes, tokens: dz.tokens, copied: copy });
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
  ctx.out(shouldCopy ? '  copiado para o clipboard.' : pack.tool === 'claude-code' ? '  etapa do Claude Code: rode /hub-run no terminal.' : '  não copiado.');
  if (pack.level?.level === 'over') ctx.out('  AVISO: acima do limite — reduza o perfil (--profile) ou use `aihub pack --dropzone`.');
}
