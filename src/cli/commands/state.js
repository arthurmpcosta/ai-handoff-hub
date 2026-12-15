import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, projectRoot } from '../args.js';
import { pipelinePath } from '../../core/paths.js';
import { readText, AihubError } from '../../core/fsutil.js';
import { refreshState, compactState, applyManualState, renderState } from '../../core/state-writer.js';
import { openEditor } from '../editor.js';

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv);
  const root = projectRoot(ctx, values);
  const [sub = 'show'] = positionals;

  if (sub === 'show') {
    const f = pipelinePath(root, 'STATE.md');
    return ctx.out(fs.existsSync(f) ? readText(f) : refreshState(root));
  }
  if (sub === 'refresh') {
    refreshState(root);
    return ctx.out('STATE.md regenerado.');
  }
  if (sub === 'compact') {
    const errs = compactState(root);
    if (errs.length) throw new AihubError(`STATE.md ainda inválido após compactar: ${errs.join('; ')}`, 'invalid_state');
    return ctx.out('STATE.md compactado.');
  }
  if (sub === 'edit') {
    // D-005: válvula de escape manual; só "Próximo passo" e "Bloqueios" são aceitos, o resto é regenerado.
    const tmp = path.join(os.tmpdir(), `aihub-state-${process.pid}.md`);
    fs.writeFileSync(tmp, renderState(root), 'utf8');
    try {
      openEditor(tmp, ctx.env);
      const errs = applyManualState(root, fs.readFileSync(tmp, 'utf8'));
      if (errs.length) throw new AihubError(`Edição recusada: ${errs.join('; ')}`, 'invalid_state');
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return ctx.out('STATE.md atualizado (apenas "Próximo passo" e "Bloqueios" são editáveis).');
  }
  throw new AihubError('Uso: aihub state show|refresh|compact|edit', 'bad_args');
}
