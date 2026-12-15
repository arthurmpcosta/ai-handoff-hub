import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parse, baseDir } from '../args.js';
import { findProjectRoot, loadProject } from '../../core/project.js';
import { registerProject, touchProject } from '../../core/registry.js';
import { runningHub, withServerLock, waitForHealth, serverLogFile } from '../../core/hub-client.js';
import { globalDir, TOOL_ROOT } from '../../core/paths.js';
import { buildVersion } from '../../core/version.js';
import { AihubError } from '../../core/fsutil.js';
import { createHub } from '../../server/index.js';
import { commandsStatus } from '../../core/commands-status.js';

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch { /* sem navegador: a URL já foi impressa */ }
}

/** Sobe o Hub em outro processo (D-036): execPath sem shell, detached, windowsHide, saída em server.log (truncado). */
function spawnBackground(ctx, { root, port }) {
  fs.mkdirSync(globalDir(ctx.env), { recursive: true });
  const log = fs.openSync(serverLogFile(ctx.env), 'w'); // 'w' trunca a cada subida (D-045)
  const args = [path.join(TOOL_ROOT, 'bin', 'aihub.js'), 'serve'];
  if (root) args.push('--cwd', root);
  if (port != null) args.push('--port', String(port));
  try {
    const child = spawn(process.execPath, args, { detached: true, windowsHide: true, stdio: ['ignore', log, log], env: ctx.env, cwd: ctx.cwd });
    child.unref();
    let exited = false;
    child.once('exit', () => { exited = true; });
    return { child, alive: () => !exited };
  } finally {
    fs.closeSync(log);
  }
}

/** D-132/D-135: avisa se os hub-*.md instalados divergem dos que acompanham a ferramenta. */
function warnOutdatedCommands(ctx) {
  try {
    const c = commandsStatus(ctx.env);
    if (c.needs_update) {
      const what = [...c.outdated.map((f) => `${f} (desatualizado)`), ...c.missing.map((f) => `${f} (ausente)`)].join(', ');
      ctx.out(`AVISO: slash commands em ${c.dir} diferem dos da ferramenta: ${what}. Rode \`aihub install-commands --force\`.`);
    }
  } catch { /* o aviso é opcional */ }
}

/**
 * aihub open: sobe o Hub em segundo plano (padrão, libera o terminal), reaproveita o que já roda e abre o navegador.
 * `--foreground` mantém o processo preso ao terminal; `aihub serve` é sempre em primeiro plano, sem navegador (D-035).
 * Dentro de um projeto, abre direto no Workspace (?project=<slug>, D-018).
 */
export async function run(argv, ctx, { serveOnly = false } = {}) {
  const { values } = parse(argv, { port: { type: 'string' }, 'no-browser': { type: 'boolean' }, foreground: { type: 'boolean' } });
  const root = findProjectRoot(baseDir(ctx, values));
  let slug = null;
  if (root) {
    const p = loadProject(root);
    slug = p.slug;
    registerProject({ slug: p.slug, name: p.name, path: root }, ctx.env); // "só registrada" se veio de outra máquina
    touchProject(p.slug, ctx.env);
  }
  const suffix = slug ? `/?project=${encodeURIComponent(slug)}` : '/';
  const browser = !serveOnly && !values['no-browser'];
  const foreground = serveOnly || values.foreground;
  const port = values.port != null ? Number(values.port) : undefined;

  const reuse = async (existing) => {
    const url = `http://127.0.0.1:${existing.port}${suffix}`;
    ctx.out(`Hub já está rodando: ${url}`);
    warnOutdatedCommands(ctx);
    const local = buildVersion();
    if (existing.health?.version && existing.health.version !== local) {
      ctx.out(`AVISO: o Hub em execução é a versão ${existing.health.version}, mas o código local é ${local}. Rode \`aihub restart\` para atualizar.`);
    }
    if (root) await fetch(`http://127.0.0.1:${existing.port}/api/terminal`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, path: root }) }).catch(() => {});
    if (browser) openBrowser(url);
    return 0;
  };

  if (foreground) {
    const existing = await runningHub(ctx.env);
    if (existing) return reuse(existing);
    let stop;
    const done = new Promise((resolve) => { stop = resolve; });
    const hub = createHub({ env: ctx.env, port, onShutdown: () => stop() });
    const bound = await hub.listen();
    if (root) hub.app.terminal = { slug, path: root, at: new Date().toISOString() };
    const url = `http://127.0.0.1:${bound}${suffix}`;
    ctx.out(`Hub em ${url}  (Ctrl+C para encerrar)`);
    warnOutdatedCommands(ctx);
    if (browser) openBrowser(url);
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    await done;
    await hub.close();
    return 0;
  }

  // Segundo plano: checar → subir → esperar, tudo sob o lock global (sem dois servidores).
  return withServerLock(ctx.env, async () => {
    const existing = await runningHub(ctx.env);
    if (existing) return reuse(existing);
    const { alive } = spawnBackground(ctx, { root, port });
    const hub = await waitForHealth(ctx.env, { timeoutMs: 5000, alive });
    if (!hub) throw new AihubError(`O Hub não respondeu em 5 s. Veja o log: ${serverLogFile(ctx.env)}`, 'hub_start_failed');
    const url = `http://127.0.0.1:${hub.port}${suffix}`;
    ctx.out(`Hub em ${url}  (segundo plano, PID ${hub.pid}; encerre com \`aihub stop\`)`);
    warnOutdatedCommands(ctx);
    if (browser) openBrowser(url);
    return 0;
  });
}
