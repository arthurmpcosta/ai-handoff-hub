import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, projectRoot, printJson } from '../args.js';
import { loadProject } from '../../core/project.js';
import { withLock, AihubError } from '../../core/fsutil.js';
import { pipelinePath } from '../../core/paths.js';
import { profilesOverview, replaceProfiles, listStackPresets, planStack, applyStack } from '../../core/profiles.js';
import { openEditor } from '../editor.js';

const fmtUsage = (u) => [
  ...u.pipeline.map((s) => `pipeline atual (${s.id})`),
  ...u.tasks.map((t) => `${t.id} v${t.pipeline_version} (${t.stages.map((s) => s.id).join(', ')})`),
  ...u.unreadable.map((t) => `${t.id} (snapshot ilegível)`),
];

export async function run(argv, ctx) {
  const { values, positionals } = parse(argv, { replace: { type: 'boolean' } });
  const [sub = 'list', arg] = positionals;

  if (sub === 'presets') {
    const presets = listStackPresets();
    if (values.json) return printJson(ctx, presets);
    for (const p of presets) ctx.out(`${p.name.padEnd(14)} ${p.label} — ${p.description}`);
    return;
  }

  const root = projectRoot(ctx, values);
  const locked = (fn) => withLock(pipelinePath(root, '.lock'), fn);

  if (sub === 'list') {
    const o = profilesOverview(root);
    if (values.json) return printJson(ctx, o);
    for (const [key, def] of Object.entries(o.profiles)) {
      const used = fmtUsage(o.usage[key]);
      ctx.out(`${key.padEnd(12)} include=${def.include.length} exclude=${(def.exclude ?? []).length} diff=${def.diff ? 'sim' : 'não'}  usado por: ${used.join('; ') || '—'}`);
    }
    return;
  }
  if (sub === 'show') {
    if (!arg) throw new AihubError('Uso: aihub profiles show <perfil>', 'bad_args');
    const def = loadProject(root).profiles[arg];
    if (!def) throw new AihubError(`Perfil "${arg}" não existe.`, 'bad_profile');
    return printJson(ctx, { key: arg, ...def, usage: profilesOverview(root).usage[arg] });
  }
  if (sub === 'edit') {
    // Edita o mapa de perfis como JSON; segredos (D-010/D-055) continuam sempre excluídos pelo packer.
    const tmp = path.join(os.tmpdir(), `aihub-profiles-${process.pid}.json`);
    const before = profilesOverview(root);
    fs.writeFileSync(tmp, JSON.stringify(before.profiles, null, 2) + '\n', 'utf8');
    try {
      openEditor(tmp, ctx.env);
      let edited;
      try { edited = JSON.parse(fs.readFileSync(tmp, 'utf8')); } catch (e) { throw new AihubError(`JSON inválido: ${e.message}`, 'bad_profile_def'); }
      locked(() => replaceProfiles(root, edited, { baseSha256: before.sha256 }));
      ctx.out('Perfis salvos. As tarefas abertas passam a usar o conteúdo novo nas próximas gerações de pacote (a estrutura da pipeline delas não muda).');
    } finally { fs.rmSync(tmp, { force: true }); }
    return;
  }
  if (sub === 'apply-stack') {
    if (!arg) throw new AihubError(`Uso: aihub profiles apply-stack <${listStackPresets().map((p) => p.name).join('|')}> [--replace]`, 'bad_args');
    const { plan } = planStack(root, arg);
    const r = locked(() => applyStack(root, arg, { replace: values.replace === true }));
    if (values.json) return printJson(ctx, { plan: r.plan, profiles: r.profiles });
    ctx.out(`Preset "${arg}" aplicado: adicionados [${plan.added.join(', ') || '—'}], substituídos [${plan.replaced.join(', ') || '—'}], iguais [${plan.unchanged.join(', ') || '—'}]. Outros perfis foram preservados.`);
    return;
  }
  throw new AihubError('Uso: aihub profiles list|show <perfil>|edit|presets|apply-stack <preset> [--replace]', 'bad_args');
}
