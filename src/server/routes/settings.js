import { readSettings, writeSettings, withSettingsLockAsync } from '../../core/settings.js';
import { HttpError } from '../http.js';

/** Configurações globais (D-179): leitura com sha256 + PUT por seção sob lock dedicado (D-168). */
export function register(router, app) {
  router.add('GET', '/api/settings', () => readSettings(app.env));

  router.add('PUT', '/api/settings', async ({ body }) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_args', 'Corpo inválido.');
    return withSettingsLockAsync(() => writeSettings({ baseSha256: body.base_sha256, set: body.set }, app.env), app.env);
  });
}
