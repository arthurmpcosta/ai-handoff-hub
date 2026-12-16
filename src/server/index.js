import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { URL } from 'node:url';
import { buildVersion } from '../core/version.js';
import { TOOL_ROOT, PIPELINE_DIR, pipelinePath } from '../core/paths.js';
import { exists, withLockAsync } from '../core/fsutil.js';
import { findProject } from '../core/registry.js';
import { writeServerInfo, clearServerInfo, DEFAULT_PORT, HUB_SERVICE } from '../core/hub-client.js';
import { Router, HttpError, readJsonBody, sendJson, toErrorResponse } from './http.js';
import { SseHub } from './sse.js';
import { WatcherManager } from './watcher.js';
import { serveStatic } from './static.js';
import * as projects from './routes/projects.js';
import * as pipeline from './routes/pipeline.js';
import * as tasks from './routes/tasks.js';
import * as pack from './routes/pack.js';
import * as ingest from './routes/ingest.js';
import * as inbox from './routes/inbox.js';
import * as context from './routes/context.js';
import * as local from './routes/local.js';
import * as settingsRoutes from './routes/settings.js';
import { SettingsWatcher } from './settings-watcher.js';

export const SERVICE = HUB_SERVICE;
const EXTENSION_ORIGIN = /^(chrome|moz)-extension:\/\/[a-z0-9]+$/;
const DROP_PATH = /^\/api\/projects\/[^/]+\/inbox\/drop\/?$/;

/**
 * Servidor local do Hub: REST + SSE + watcher. Escuta só em loopback, sem login (D-017/002 §7.3).
 * Defesas: validação do cabeçalho Host (DNS rebinding) e de Origin nas escritas (CSRF de outros sites).
 * @param {{env?:object, host?:string, port?:number, strictPort?:boolean, staticDir?:string|null, publish?:boolean, debounceMs?:number}} opts
 */
export function createHub(opts = {}) {
  const env = opts.env ?? process.env;
  const host = opts.host ?? '127.0.0.1';
  const staticDir = opts.staticDir === undefined ? path.join(TOOL_ROOT, 'web', 'dist') : opts.staticDir;
  const extra = (env.AIHUB_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  const sse = new SseHub();
  const watchers = new WatcherManager((slug, data) => sse.broadcast(slug, 'changed', data), { debounceMs: opts.debounceMs });
  const app = {
    env,
    sse,
    terminal: null,
    watchers,
    launch: opts.launch, // injetável nos testes (undefined = spawn real, sem shell)
    // D-088/D-095: todo write em .ai-pipeline/ pelo servidor espera o lock SEM bloquear o event loop (fila + .lock assíncronos).
    locked: (root, fn) => withLockAsync(pipelinePath(root, '.lock'), fn),
  };

  const settingsWatcher = new SettingsWatcher(env, (data) => sse.broadcast('*', 'settings', data), { debounceMs: opts.debounceMs });
  sse.onConnect = (slug) => {
    settingsWatcher.start();
    const p = slug !== '*' && findProject(slug, env);
    if (p) watchers.watch(slug, p.path);
  };
  sse.onDisconnect = (slug) => {
    if (slug !== '*' && sse.count(slug) === 0) watchers.unwatch(slug);
  };

  const router = new Router();
  let boundPort = null;
  const version = buildVersion(); // do build em execução; o CLI compara com o do disco (D-038)
  const token = crypto.randomBytes(24).toString('hex'); // encerramento limpo (D-037)
  router.add('GET', '/api/health', () => ({ ok: true, service: SERVICE, pid: process.pid, port: boundPort, started_at: startedAt, version }));
  // D-046: token comparado em tempo constante; responde antes de fechar (o fechamento ocorre depois do 'finish').
  router.add('POST', '/api/shutdown', ({ body, after }) => {
    const given = Buffer.from(String(body?.token ?? ''));
    const expected = Buffer.from(token);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw new HttpError(403, 'forbidden', 'Token de encerramento inválido.');
    after(() => setImmediate(() => void close().then(() => opts.onShutdown?.())));
    return { ok: true };
  });
  for (const m of [projects, pipeline, tasks, pack, ingest, inbox, context, local, settingsRoutes]) m.register(router, app);
  const startedAt = new Date().toISOString();

  const extraHosts = (env.AIHUB_ALLOWED_HOSTS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const allowedHost = (h) =>
    Boolean(h) && (['127.0.0.1', 'localhost', '[::1]'].some((n) => h === `${n}:${boundPort}`) || extraHosts.includes(h));

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
      if (!allowedHost(req.headers.host)) throw new HttpError(403, 'bad_host', 'Host não permitido (o Hub atende só em localhost).');

      const writes = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      const origin = req.headers.origin;
      // D-193: a extensão chama com Origin chrome-extension://…; só a rota de drop aceita isso (sem CORS: nenhum cabeçalho Access-Control-* é emitido).
      const extensionDrop = req.method === 'POST' && EXTENSION_ORIGIN.test(origin ?? '') && DROP_PATH.test(url.pathname);
      if (writes && origin && !extensionDrop && origin !== `http://${req.headers.host}` && !extra.includes(origin)) {
        throw new HttpError(403, 'bad_origin', 'Origem não permitida.');
      }

      if (url.pathname === '/api/events' && req.method === 'GET') {
        const slug = url.searchParams.get('project');
        if (!slug) throw new HttpError(400, 'bad_args', 'Parâmetro "project" obrigatório (use * para eventos globais).');
        if (slug !== '*' && !findProject(slug, env)) throw new HttpError(404, 'unknown_project', `Projeto "${slug}" não encontrado.`);
        sse.connect(req, res, slug);
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        const { handler, params, methodNotAllowed } = router.match(req.method, url.pathname);
        if (!handler) throw new HttpError(methodNotAllowed ? 405 : 404, methodNotAllowed ? 'method_not_allowed' : 'not_found', 'Rota inexistente.');
        const ctx = { params, query: url.searchParams, app, body: {}, after: (fn) => void res.once('finish', fn) };
        if (params.slug) {
          const entry = findProject(params.slug, env);
          if (!entry) throw new HttpError(404, 'unknown_project', `Projeto "${params.slug}" não encontrado.`);
          // D-102: remover do registro não exige a pasta no disco (é justamente como se limpa uma entrada indisponível).
          const lenient = req.method === 'DELETE' && /^\/api\/projects\/[^/]+$/.test(url.pathname);
          if (!lenient && !exists(path.join(entry.path, PIPELINE_DIR, 'project.json'))) throw new HttpError(409, 'project_missing', `A pasta do projeto não tem mais .ai-pipeline/ (${entry.path}).`);
          ctx.root = entry.path;
        }
        if (writes) ctx.body = await readJsonBody(req);
        const result = await handler(ctx);
        if (result && typeof result === 'object' && 'status' in result && 'body' in result) sendJson(res, result.status, result.body);
        else sendJson(res, 200, result ?? { ok: true });
        return;
      }

      if (req.method === 'GET' && serveStatic(req, res, url.pathname, staticDir)) return;
      throw new HttpError(404, 'not_found', 'Não encontrado.');
    } catch (e) {
      const { status, error } = toErrorResponse(e);
      if (status === 500) process.stderr.write(`[aihub] ${e?.stack ?? e}\n`);
      if (!res.headersSent) sendJson(res, status, { error });
      else res.end();
    }
  });

  async function listen() {
    const preferred = opts.port ?? (Number(env.AIHUB_PORT) || DEFAULT_PORT);
    const tries = opts.strictPort || preferred === 0 ? 1 : 20;
    for (let i = 0; i < tries; i++) {
      try {
        await new Promise((resolve, reject) => {
          server.once('error', reject);
          server.listen(preferred + i, host, () => {
            server.off('error', reject);
            resolve();
          });
        });
        boundPort = server.address().port;
        if (opts.publish !== false) writeServerInfo(env, { port: boundPort, pid: process.pid, started_at: startedAt, token });
        return boundPort;
      } catch (e) {
        if (e.code !== 'EADDRINUSE' || i === tries - 1) throw e;
      }
    }
  }

  async function close() {
    watchers.close();
    settingsWatcher.close();
    sse.close();
    clearServerInfo(env);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }

  return { server, app, watchers, settingsWatcher, sse, listen, close, token, version, get port() { return boundPort; }, get url() { return `http://127.0.0.1:${boundPort}`; } };
}
