import { openIn, TARGETS } from '../../core/open-in.js';
import { HttpError } from '../http.js';
import { gitStatus } from '../../core/git.js';

/** Status do git (D-096) e atalhos locais open-in (D-087): sob demanda, fora do buildWorkspace. */
export function register(router, app) {
  router.add('GET', '/api/projects/:slug/git', ({ root }) => gitStatus(root));

  // Abrir pasta/Dropzone/VS Code (D-087): só alvos enumerados; os caminhos vêm do servidor, nunca do cliente.
  router.add('POST', '/api/projects/:slug/open-in', async ({ root, params, body }) => {
    const target = body?.target;
    if (typeof target !== 'string' || !TARGETS.includes(target)) throw new HttpError(400, 'bad_args', `"target" deve ser um de: ${TARGETS.join(', ')}.`);
    return { ok: true, ...(await openIn({ target, projectDir: root, slug: params.slug, env: app.env, launch: app.launch })) };
  });
}
