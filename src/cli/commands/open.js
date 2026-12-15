import { spawn } from 'node:child_process';
import { parse, baseDir } from '../args.js';
import { findProjectRoot, loadProject } from '../../core/project.js';
import { registerProject, touchProject } from '../../core/registry.js';
import { runningHub, DEFAULT_PORT } from '../../core/hub-client.js';
import { createHub } from '../../server/index.js';

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
  } catch { /* sem navegador: a URL já foi impressa */ }
}

/**
 * aihub open: sobe o Hub (ou reaproveita o que já está rodando) e abre o navegador.
 * Dentro de um projeto, abre direto no Workspace (?project=<slug>, D-018).
 */
export async function run(argv, ctx, { serveOnly = false } = {}) {
  const { values } = parse(argv, { port: { type: 'string' }, 'no-browser': { type: 'boolean' } });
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

  const existing = await runningHub(ctx.env);
  if (existing) {
    const url = `http://127.0.0.1:${existing.port}${suffix}`;
    ctx.out(`Hub já está rodando: ${url}`);
    if (root) await fetch(`http://127.0.0.1:${existing.port}/api/terminal`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, path: root }) }).catch(() => {});
    if (browser) openBrowser(url);
    return 0;
  }

  const hub = createHub({ env: ctx.env, port: values.port != null ? Number(values.port) : undefined });
  const port = await hub.listen();
  if (root) hub.app.terminal = { slug, path: root, at: new Date().toISOString() };
  const url = `http://127.0.0.1:${port}${suffix}`;
  ctx.out(`Hub em ${url}  (Ctrl+C para encerrar)`);
  if (browser) openBrowser(url);

  await new Promise((resolve) => {
    const stop = () => resolve();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  await hub.close();
  return 0;
}
