import { profilesOverview, replaceProfiles, listStackPresets, planStack, applyStack } from '../../core/profiles.js';
import { listTemplates, readTemplate, saveTemplate, resetTemplate, TEMPLATE_VARS } from '../../core/templates.js';
import { HttpError } from '../http.js';

/**
 * Perfis de contexto e templates de etapa (T-003). O core é a autoridade: validação de globs, bloqueio de
 * remoção (D-062), conflito por hash (D-069/D-073). Gravações sempre sob o lock de .ai-pipeline/.
 */
export function register(router, app) {
  // --- Perfis ---------------------------------------------------------------------------------
  router.add('GET', '/api/stack-presets', () => ({ presets: listStackPresets() }));

  router.add('GET', '/api/projects/:slug/profiles', ({ root }) => ({ ...profilesOverview(root), presets: listStackPresets().map(({ name, label, description }) => ({ name, label, description })) }));

  // Substitui o mapa de perfis. `base_sha256` (opcional) protege contra edição externa entre leitura e salvamento.
  router.add('PUT', '/api/projects/:slug/profiles', ({ root, body }) => {
    if (!body.profiles || typeof body.profiles !== 'object') throw new HttpError(400, 'bad_args', '`profiles` obrigatório.');
    return app.locked(root, () => replaceProfiles(root, body.profiles, { baseSha256: body.base_sha256 }));
  });

  // Prévia do que o preset faria (sem gravar) e aplicação. Conflito exige replace=true (D-061).
  router.add('POST', '/api/projects/:slug/profiles/stack-plan', ({ root, body }) => {
    const { plan, preset } = planStack(root, String(body.preset ?? ''));
    return { plan, profiles: preset };
  });
  router.add('POST', '/api/projects/:slug/profiles/apply-stack', ({ root, body }) =>
    app.locked(root, () => applyStack(root, String(body.preset ?? ''), { replace: body.replace === true })));

  // --- Templates ------------------------------------------------------------------------------
  router.add('GET', '/api/projects/:slug/templates', ({ root }) => ({ ...listTemplates(root), variables: TEMPLATE_VARS }));
  router.add('GET', '/api/projects/:slug/templates/:stageId', ({ root, params }) => readTemplate(root, params.stageId));

  router.add('PUT', '/api/projects/:slug/templates/:stageId', ({ root, params, body }) =>
    app.locked(root, () => saveTemplate(root, params.stageId, body.content, body.base_sha256)));

  router.add('POST', '/api/projects/:slug/templates/:stageId/reset', ({ root, params, body }) =>
    app.locked(root, () => resetTemplate(root, params.stageId, body.base_sha256)));
}
