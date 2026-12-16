import { ingestInboxFileCore, listInbox } from '../../core/inbox.js';
import { HttpError } from '../http.js';
import { buildWorkspace } from '../workspace.js';

/**
 * Inbox assistida (T-006, D-155/D-159): GET só inspeciona (dry-run por arquivo, sem gravar);
 * a ingestão é individual, por gesto explícito, com nome + sha256, e tudo é reconferido sob o lock.
 */
export function register(router, app) {
  router.add('GET', '/api/projects/:slug/inbox', ({ params, root }) => ({ project: params.slug, ...listInbox(root) }));

  router.add('POST', '/api/projects/:slug/inbox/ingest', async ({ params, root, body }) => {
    if (typeof body.file !== 'string' || typeof body.sha256 !== 'string') throw new HttpError(400, 'bad_args', 'Campos "file" e "sha256" obrigatórios.');
    const expect = body.expect && typeof body.expect === 'object' ? { task: body.expect.task ?? null, stage: body.expect.stage ?? null } : undefined;
    const r = await app.locked(root, () => ingestInboxFileCore(root, body.file, body.sha256, { expect }));
    if (!r.ok) return { status: 422, body: { ...r, project: params.slug, file_name: body.file } };
    app.sse.broadcast(params.slug, 'ingested', { file: r.file, stage: r.stage, to: r.to, source: 'inbox' });
    return { ...r, project: params.slug, workspace: buildWorkspace(root, { terminal: app.terminal, env: app.env }) };
  });
}
