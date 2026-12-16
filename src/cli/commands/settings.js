import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, printJson } from '../args.js';
import { AihubError } from '../../core/fsutil.js';
import { readSettings, readSettingsRaw, replaceSettingsFile, settingsPath, withSettingsLock } from '../../core/settings.js';
import { openEditor } from '../editor.js';

/** aihub settings show [--json] | path | edit (D-181). */
export async function run(argv, ctx) {
  const { values, positionals } = parse(argv);
  const [sub = 'show'] = positionals;

  if (sub === 'path') {
    const p = settingsPath(ctx.env);
    if (values.json) return printJson(ctx, { path: p });
    ctx.out(p);
    return;
  }
  if (sub === 'show') {
    const st = readSettings(ctx.env);
    if (values.json) return printJson(ctx, st);
    ctx.out(`Arquivo: ${st.path}${st.exists ? '' : ' (ainda não existe)'}`);
    if (st.parse_error) ctx.out(`ATENÇÃO: ${st.parse_error}`);
    ctx.out(`editor: ${st.editor ? JSON.stringify(st.editor) : '(detecção automática)'}`);
    ctx.out(`notifications: external_ingest=${st.notifications.external_ingest} inbox_ready=${st.notifications.inbox_ready}`);
    ctx.out(`web_integration: enabled=${st.web_integration.enabled}`);
    const nd = Object.keys(st.tool_urls.default).length;
    ctx.out(`tool_urls: ${nd} padrão(ões) global(is), ${Object.keys(st.tool_urls.projects).length} projeto(s) com override`);
    for (const w of st.warnings) ctx.out(`aviso: ${w}`);
    return;
  }
  if (sub === 'edit') {
    // Edita o arquivo bruto (JSON inválido nunca é trocado por defaults); valida tudo e grava sob lock, checando o hash da abertura.
    const before = readSettingsRaw(ctx.env);
    const initial = before.exists ? before.bytes.toString('utf8') : '{}\n';
    const tmp = path.join(os.tmpdir(), `aihub-settings-${process.pid}.json`);
    fs.writeFileSync(tmp, initial, 'utf8');
    try {
      openEditor(tmp, ctx.env);
      const edited = fs.readFileSync(tmp, 'utf8');
      if (edited === initial) { ctx.out('Nada mudou.'); return; }
      withSettingsLock(() => replaceSettingsFile(edited, { baseSha256: before.sha256 }, ctx.env), ctx.env);
      ctx.out(`Configurações salvas em ${settingsPath(ctx.env)}.`);
    } finally { fs.rmSync(tmp, { force: true }); }
    return;
  }
  throw new AihubError('Uso: aihub settings show [--json] | path | edit', 'bad_args');
}
