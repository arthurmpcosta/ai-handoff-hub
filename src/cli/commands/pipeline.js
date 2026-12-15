import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { pipelinePath } from '../../core/paths.js';
import { loadPipeline, savePipeline, savePreset } from '../../core/pipeline.js';
import { loadProject } from '../../core/project.js';
import { contractOutdated } from '../../core/contract.js';
import { AihubError } from '../../core/fsutil.js';
import { openEditor } from '../editor.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv);
  const root = projectRoot(ctx, values);
  const [sub = 'show', arg] = positionals;
  const pipeline = loadPipeline(root);

  if (sub === 'show') {
    if (values.json) return printJson(ctx, pipeline);
    ctx.out(`Pipeline v${pipeline.version}`);
    pipeline.stages.forEach((s, i) =>
      ctx.out(`${String(i + 1).padStart(2)}. ${s.id.padEnd(14)} ${s.tool.padEnd(11)} perfil=${s.context_profile}  limite=${s.token_limit ?? '—'}  seções: ${s.required_sections.join(', ')}`));
    return;
  }
  if (sub === 'edit') {
    // Tarefas em andamento mantêm o snapshot da versão antiga (003, ponto 8).
    const tmp = path.join(os.tmpdir(), `aihub-pipeline-${process.pid}.json`);
    fs.writeFileSync(tmp, JSON.stringify(pipeline, null, 2) + '\n', 'utf8');
    try {
      openEditor(tmp, ctx.env);
      let edited;
      try {
        edited = JSON.parse(fs.readFileSync(tmp, 'utf8'));
      } catch (e) {
        throw new AihubError(`JSON inválido: ${e.message}`, 'invalid_pipeline');
      }
      const saved = savePipeline(root, edited, loadProject(root));
      ctx.out(`Pipeline salva (v${saved.version}). Tarefas abertas mantêm a versão com que começaram.`);
      if (contractOutdated(loadProject(root), saved)) ctx.out('CONTRACT.md está defasado: rode `aihub contract --copy` e cole nos chats.');
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return;
  }
  if (sub === 'save-preset') {
    if (!arg) throw new AihubError('Uso: aihub pipeline save-preset <nome>', 'bad_args');
    return ctx.out(`Preset salvo em ${savePreset(arg, pipeline, ctx.env)}`);
  }
  throw new AihubError('Uso: aihub pipeline show|edit|save-preset <nome>', 'bad_args');
}
