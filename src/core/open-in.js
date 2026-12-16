import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { settingsPath, validToolUrl } from './settings.js';
import { AihubError, readJson } from './fsutil.js';
import { dropzonePath } from './dropzone.js';

export const TARGETS = ['folder', 'dropzone', 'vscode'];
export { settingsPath };

/**
 * Abre pasta/arquivo/editor no sistema (D-087/D-098/D-099/D-104). Regras: alvos enumerados; caminhos resolvidos AQUI a partir do
 * projeto registrado; nunca shell; processos com janela (explorer.exe, Code.exe, open, xdg-open) com windowsHide:false (D-120, revisa D-104); `where` mantém windowsHide:true; processo desanexado (unref).
 */

/** Dispara um processo desanexado e só resolve depois do evento `spawn` (ENOENT etc. rejeitam). Substituível nos testes. */
export function launchDetached(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false, ...opts });
    } catch (e) {
      return reject(e);
    }
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve({ pid: child.pid });
    });
  });
}

const where = (name) => new Promise((resolve) => {
  // `where` é processo de console: windowsHide (D-104/D-120): sem janela de console piscando com o Hub em segundo plano.
  execFile('where', [name], { encoding: 'utf8', windowsHide: true, timeout: 4000 }, (err, out) => resolve(err ? [] : out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)));
});

function toolUnavailable(env, detail) {
  return new AihubError(
    `${detail} Para escolher outro editor, defina "editor" em ${settingsPath(env)} como uma lista de argumentos, por exemplo ["C:\\\\caminho\\\\Code.exe"] (a pasta do projeto é acrescentada ao final).`,
    'tool_unavailable',
    { settings_path: settingsPath(env), hint: 'editor: array não vazio de strings' },
  );
}

/** `editor` de settings.json: array não vazio de strings; qualquer outra forma é erro claro (nunca shell). */
export function readEditorSetting(env = process.env) {
  const file = settingsPath(env);
  if (!fs.existsSync(file)) return null;
  let cfg;
  try {
    cfg = readJson(file);
  } catch (e) {
    throw new AihubError(`${file} não é um JSON válido (${e.message}).`, 'bad_editor_config', { settings_path: file });
  }
  if (cfg == null || cfg.editor === undefined) return null;
  if (!Array.isArray(cfg.editor) || cfg.editor.length === 0 || cfg.editor.some((x) => typeof x !== 'string' || !x.trim())) {
    throw new AihubError(`"editor" em ${file} deve ser uma lista não vazia de textos (executável e argumentos), por exemplo ["code"]. Shell não é usado.`, 'bad_editor_config', { settings_path: file });
  }
  return cfg.editor;
}

/** Ordem (D-099): settings.json → Windows: Code.exe em caminhos fixos, depois acima do bin\code.cmd do `where code` → macOS: open -a → Linux: code. */
export async function resolveEditor(projectDir, { env = process.env, platform = process.platform, exists = fs.existsSync, whereFn = where } = {}) {
  const custom = readEditorSetting(env);
  if (custom) {
    const [cmd, ...rest] = custom;
    if (platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)) throw new AihubError(`"${cmd}" é um script (.cmd/.bat) e não pode ser executado sem shell. Aponte para o executável (.exe).`, 'bad_editor_config', { settings_path: settingsPath(env) });
    return { cmd, args: [...rest, projectDir], via: 'settings' };
  }
  if (platform === 'win32') {
    const fixed = [
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'),
      env.ProgramFiles && path.join(env.ProgramFiles, 'Microsoft VS Code', 'Code.exe'),
    ].filter(Boolean);
    for (const f of fixed) if (exists(f)) return { cmd: f, args: [projectDir], via: 'fixed' };
    for (const hit of await whereFn('code')) {
      // ...\Microsoft VS Code\bin\code.cmd -> ...\Microsoft VS Code\Code.exe
      const exe = path.join(path.dirname(path.dirname(hit)), 'Code.exe');
      if (/[\\/]bin[\\/]code(\.cmd)?$/i.test(hit) && exists(exe)) return { cmd: exe, args: [projectDir], via: 'where' };
    }
    throw toolUnavailable(env, 'O VS Code (Code.exe) não foi encontrado.');
  }
  if (platform === 'darwin') return { cmd: 'open', args: ['-a', 'Visual Studio Code', projectDir], via: 'open-a' };
  return { cmd: 'code', args: [projectDir], via: 'path' };
}

/**
 * @param {{target:string, projectDir:string, slug:string, env?:object, platform?:string, launch?:Function, whereFn?:Function}} o
 * @returns {Promise<{target:string, launched:string}>}
 */
export async function openIn({ target, projectDir, slug, env = process.env, platform = process.platform, launch = launchDetached, whereFn }) {
  if (!TARGETS.includes(target)) throw new AihubError(`Alvo inválido. Use ${TARGETS.join(', ')}.`, 'bad_args');
  const run = async (cmd, args, opts) => {
    try {
      await launch(cmd, args, { windowsHide: false, ...opts });
    } catch (e) {
      if (target === 'vscode') throw toolUnavailable(env, e.code === 'ENOENT' ? 'O executável do editor não foi encontrado.' : `Não foi possível iniciar o editor (${e.code ?? e.message}).`);
      throw new AihubError(`Não foi possível abrir (${e.code ?? e.message}).`, 'open_failed');
    }
  };
  const openDir = (dir) => (platform === 'win32' ? run('explorer.exe', [dir]) : platform === 'darwin' ? run('open', [dir]) : run('xdg-open', [dir]));

  if (target === 'folder') {
    await openDir(projectDir);
    return { target, launched: projectDir };
  }

  if (target === 'dropzone') {
    const file = dropzonePath(slug, env);
    const dir = path.dirname(file);
    if (fs.existsSync(file)) {
      // Seleciona o arquivo. O código de saída do explorer.exe é ignorado (devolve 1 mesmo com sucesso; D-098): só o spawn conta.
      if (platform === 'win32') await run('explorer.exe', [`/select,"${file}"`], { windowsVerbatimArguments: true });
      else if (platform === 'darwin') await run('open', ['-R', file]);
      else await run('xdg-open', [dir]);
      return { target, launched: file };
    }
    if (fs.existsSync(dir)) {
      await openDir(dir);
      return { target, launched: dir };
    }
    throw new AihubError('A Dropzone ainda não existe: gere um pacote primeiro (nenhuma pasta foi criada).', 'dropzone_not_found');
  }

  const ed = await resolveEditor(projectDir, { env, platform, whereFn });
  await run(ed.cmd, ed.args);
  return { target, launched: ed.cmd };
}

/**
 * Abre uma URL https no navegador padrão, sem shell (D-154): Windows via rundll32 url.dll (nunca cmd.exe), macOS `open`, Linux `xdg-open`.
 * A URL é revalidada aqui; `windowsHide:false` (D-120).
 */
export async function openUrl(url, { platform = process.platform, launch = launchDetached } = {}) {
  const safe = validToolUrl(url);
  if (!safe) throw new AihubError('Só URLs https:// são abertas.', 'bad_url');
  const [cmd, args] = platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', safe]] : platform === 'darwin' ? ['open', [safe]] : ['xdg-open', [safe]];
  try {
    await launch(cmd, args, { windowsHide: false });
  } catch (e) {
    throw new AihubError(`Não foi possível abrir o navegador (${e.code ?? e.message}).`, 'open_failed');
  }
  return { url: safe };
}
