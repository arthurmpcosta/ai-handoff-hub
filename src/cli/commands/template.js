import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { withLock, AihubError } from '../../core/fsutil.js';
import { pipelinePath } from '../../core/paths.js';
import { listTemplates, readTemplate, saveTemplate, resetTemplate, TEMPLATE_VARS } from '../../core/templates.js';
import { openEditor } from '../editor.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv);
  const [sub = 'list', stageId] = positionals;
  const root = projectRoot(ctx, values);
  const locked = (fn) => withLock(pipelinePath(root, '.lock'), fn);
  const need = () => { if (!stageId) throw new AihubError(`Uso: aihub template ${sub} <etapa>`, 'bad_args'); return stageId; };

  if (sub === 'list') {
    const { templates } = listTemplates(root);
    if (values.json) return printJson(ctx, templates);
    for (const t of templates) ctx.out(`${t.stage_id.padEnd(14)} ${t.template.padEnd(26)} ${t.exists ? '' : '(ausente: usa o padrão) '}${t.in_pipeline ? '' : '(etapa fora da pipeline atual) '}tarefas: ${t.usage.tasks.map((x) => x.id).join(', ') || '—'}`);
    return;
  }
  if (sub === 'vars') {
    if (values.json) return printJson(ctx, TEMPLATE_VARS);
    for (const v of TEMPLATE_VARS) ctx.out(`{{${v.name}}}`.padEnd(24) + v.description);
    return;
  }
  if (sub === 'show') {
    const t = readTemplate(root, need());
    if (values.json) return printJson(ctx, t);
    ctx.out(t.content);
    for (const w of t.warnings) ctx.err(`AVISO: ${w.message}`);
    return;
  }
  if (sub === 'edit') {
    const before = readTemplate(root, need());
    const tmp = path.join(os.tmpdir(), `aihub-template-${process.pid}.md`);
    fs.writeFileSync(tmp, before.content, 'utf8');
    try {
      openEditor(tmp, ctx.env);
      const content = fs.readFileSync(tmp, 'utf8');
      if (content === before.content && before.exists) return ctx.out('Sem alterações.');
      const r = locked(() => saveTemplate(root, stageId, content, before.sha256));
      ctx.out(`Template ${r.template} salvo${r.warnings.length ? ' com avisos' : ''}.`);
      for (const w of r.warnings) ctx.out(`  AVISO: ${w.message}`);
      if (readTemplate(root, stageId).usage?.tasks?.length) ctx.out('  Tarefas abertas que usam este template passam a usar o conteúdo novo no próximo pacote.');
    } finally { fs.rmSync(tmp, { force: true }); }
    return;
  }
  if (sub === 'reset') {
    const cur = readTemplate(root, need());
    const r = locked(() => resetTemplate(root, stageId, cur.sha256));
    ctx.out(`Template ${r.template} restaurado ao padrão.`);
    return;
  }
  throw new AihubError('Uso: aihub template list|vars|show <etapa>|edit <etapa>|reset <etapa>', 'bad_args');
}
