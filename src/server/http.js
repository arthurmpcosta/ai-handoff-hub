import { AihubError } from '../core/fsutil.js';

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const STATUS = {
  no_project: 404, inbox_not_found: 404, inbox_changed: 409, already_ingested: 409, inbox_too_large: 413, inbox_unreadable: 422, no_task: 404, no_task_file: 404, no_preset: 404, unknown_project: 404,
  slug_collision: 409, task_exists: 409, locked: 409, busy: 409, stale: 409, already_initialized: 409, needs_wizard: 409, project_missing: 409,
  invalid_registry: 422, invalid_project: 422, invalid_pipeline: 422, invalid_task: 422, invalid_state: 422,
  bad_slug: 422, bad_profile: 422, bad_stage: 422, bad_next: 422, bad_args: 400, bad_name: 422, no_active_task: 409, task_closed: 409, no_dir: 422, dropzone_failed: 500,
  profile_in_use: 409, profile_conflict: 409, profiles_changed: 409, template_conflict: 409, bad_template: 422, bad_profile_def: 422, unknown_stage: 404, dropzone_not_found: 404, tool_unavailable: 422, bad_editor_config: 422, open_failed: 500,
  no_envelope: 422, settings_changed: 409, settings_unparseable: 422, bad_settings: 422,
};

/** Normaliza qualquer erro para { status, error: { code, message, details } }. */
export function toErrorResponse(e) {
  if (e instanceof HttpError) return { status: e.status, error: { code: e.code, message: e.message, details: e.details } };
  if (e instanceof AihubError) return { status: STATUS[e.code] ?? 400, error: { code: e.code, message: e.message, details: e.details } };
  return { status: 500, error: { code: 'internal', message: 'Erro interno do servidor.' } };
}

export function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

export const MAX_BODY = 6 * 1024 * 1024;

export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const type = req.headers['content-type'] ?? '';
    if (!/^application\/json\b/i.test(type)) return reject(new HttpError(415, 'unsupported_media_type', 'Use Content-Type: application/json.'));
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'too_large', `Corpo maior que ${MAX_BODY / 1024 / 1024} MB.`));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new HttpError(400, 'bad_json', 'JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

/** Tabela de rotas: add('GET', '/api/x/:id', handler). */
export class Router {
  constructor() {
    this.routes = [];
  }
  add(method, pattern, handler) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
    this.routes.push({ method, re, keys, handler });
  }
  match(method, pathname) {
    let pathMatched = false;
    for (const r of this.routes) {
      const m = r.re.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      return { handler: r.handler, params };
    }
    return { handler: null, methodNotAllowed: pathMatched };
  }
}
