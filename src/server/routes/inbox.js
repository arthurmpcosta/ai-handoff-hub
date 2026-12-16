import { dropToInbox, ingestInboxFileCore, listInbox } from '../../core/inbox.js';
import { HttpError } from '../http.js';
import { webIntegrationEnabled } from '../../core/settings.js';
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

  // Extensão (D-192/D-193): só coloca o envelope na Inbox. Exige o opt-in global; nunca ingere nem avança a etapa.
  router.add('POST', '/api/projects/:slug/inbox/drop', async ({ params, root, body }) => {
    if (!webIntegrationEnabled(app.env)) throw new HttpError(403, 'web_integration_disabled', 'A integração web está desligada. Habilite em Configurações › Web.');
    if (typeof body.content !== 'string' || !body.content) throw new HttpError(400, 'bad_args', 'Campo "content" obrigatório.');
    const expect = body.expect && typeof body.expect === 'object' ? { task: body.expect.task ?? null, stage: body.expect.stage ?? null } : undefined;
    const r = await app.locked(root, () => dropToInbox(root, body.content, { expect }));
    if (!r.ok) return { status: 422, body: { ...r, project: params.slug } };
    return { ...r, project: params.slug, ingested: false };
  });
}
