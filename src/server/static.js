import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.map': 'application/json',
};

const PLACEHOLDER = `<!doctype html><meta charset="utf-8"><title>AI Handoff Hub</title>
<body style="font:14px system-ui;max-width:40rem;margin:3rem auto;padding:0 1rem">
<h1>AI Handoff Hub</h1><p>O servidor local está no ar, mas o frontend ainda não foi construído (<code>web/dist</code> ausente).</p>
<p>A API está em <code>/api/health</code>, <code>/api/projects</code> e <code>/api/events</code>.</p></body>`;

/** Serve web/dist com fallback de SPA. Devolve false se não tratou (para o chamador responder 404). */
export function serveStatic(req, res, pathname, distDir) {
  if (!distDir || !fs.existsSync(path.join(distDir, 'index.html'))) {
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(PLACEHOLDER);
      return true;
    }
    return false;
  }
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  let file = path.resolve(distDir, rel);
  if (file !== distDir && !file.startsWith(distDir + path.sep)) return false; // path traversal
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (path.extname(rel)) return false; // asset inexistente: 404 de verdade
    file = path.join(distDir, 'index.html'); // rota do SPA
  }
  const ext = path.extname(file);
  res.writeHead(200, {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
  });
  fs.createReadStream(file).pipe(res);
  return true;
}
