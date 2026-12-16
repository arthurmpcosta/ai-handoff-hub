import fs from 'node:fs';
import path from 'node:path';
import { globalDir } from './paths.js';
import crypto from 'node:crypto';
import { readJson, writeFileAtomic, withLock, withLockAsync, AihubError } from './fsutil.js';

export const settingsPath = (env = process.env) => path.join(globalDir(env), 'settings.json');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Aceita só https: com host (D-152). Devolve a URL normalizada ou null. */
export function validToolUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return null;
  let u;
  try {
    u = new URL(value.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return null;
  return u.href;
}

/**
 * `tool_urls` de settings.json (D-152/D-158): { default?: {tool:url}, projects?: {slug:{tool:url}} }.
 * Cada chave é validada isoladamente: uma inválida é ignorada (e listada em `warnings`) sem afetar as demais nem `editor`.
 */
export function readToolUrls(env = process.env) {
  const file = settingsPath(env);
  const out = { default: {}, projects: {}, warnings: [] };
  if (!fs.existsSync(file)) return out;
  let cfg;
  try {
    cfg = readJson(file);
  } catch (e) {
    out.warnings.push(`${file} não é um JSON válido (${e.message}).`);
    return out;
  }
  const tu = cfg?.tool_urls;
  if (tu === undefined) return out;
  if (!isObj(tu)) {
    out.warnings.push('"tool_urls" deve ser um objeto.');
    return out;
  }
  const take = (map, where) => {
    const res = {};
    if (map === undefined) return res;
    if (!isObj(map)) {
      out.warnings.push(`${where} deve ser um objeto { ferramenta: url }.`);
      return res;
    }
    for (const [tool, url] of Object.entries(map)) {
      const ok = validToolUrl(url);
      if (ok) res[tool] = ok;
      else out.warnings.push(`${where}.${tool}: use uma URL https:// válida.`);
    }
    return res;
  };
  out.default = take(tu.default, 'tool_urls.default');
  if (tu.projects !== undefined && !isObj(tu.projects)) out.warnings.push('"tool_urls.projects" deve ser um objeto.');
  else for (const [slug, map] of Object.entries(tu.projects ?? {})) out.projects[slug] = take(map, `tool_urls.projects.${slug}`);
  return out;
}

/** Precedência: projects[slug][tool] → default[tool] → null (D-158). */
export function resolveToolUrl(slug, tool, env = process.env) {
  const t = readToolUrls(env);
  return (Object.hasOwn(t.projects, slug) && Object.hasOwn(t.projects[slug], tool) ? t.projects[slug][tool] : null) ?? (Object.hasOwn(t.default, tool) ? t.default[tool] : null) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// T-008 · settings-core (D-168, D-178..D-181, D-184): único leitor/escritor de ~/.ai-hub/settings.json.
// ---------------------------------------------------------------------------------------------------------------------
export const SECTIONS = ['editor', 'tool_urls', 'notifications', 'web_integration'];
export const NOTIFICATION_KEYS = ['external_ingest', 'inbox_ready'];

export const settingsLockFile = (env = process.env) => path.join(globalDir(env), '.settings.lock');
/** Lock síncrono (CLI) e assíncrono (servidor) sobre o MESMO arquivo (D-168). */
export const withSettingsLock = (fn, env = process.env) => withLock(settingsLockFile(env), fn);
export const withSettingsLockAsync = (fn, env = process.env) => withLockAsync(settingsLockFile(env), fn, { message: 'Outra operação está gravando as configurações. Tente novamente.' });

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Bytes crus do arquivo + sha256 ('' quando ausente) (D-179). */
export function readSettingsRaw(env = process.env) {
  const file = settingsPath(env);
  if (!fs.existsSync(file)) return { file, exists: false, bytes: null, sha256: '' };
  const bytes = fs.readFileSync(file);
  return { file, exists: true, bytes, sha256: sha(bytes) };
}

const validEditor = (v, platform = process.platform) => {
  if (!Array.isArray(v) || v.length === 0 || v.some((x) => typeof x !== 'string' || !x.trim())) return 'deve ser uma lista não vazia de textos (executável e argumentos); shell não é usado';
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(v[0])) return `"${v[0]}" é um script (.cmd/.bat) e não pode ser executado sem shell; aponte para o executável (.exe)`;
  return null;
};

/** Valida/normaliza uma seção. Devolve { value } ou { error }. */
export function validateSection(name, v, { platform = process.platform } = {}) {
  if (name === 'editor') {
    const e = validEditor(v, platform);
    return e ? { error: `editor ${e}.` } : { value: v.map((x) => x) };
  }
  if (name === 'tool_urls') {
    if (!isObj(v)) return { error: 'tool_urls deve ser um objeto.' };
    const out = {};
    const bad = [];
    const take = (map, where) => {
      if (!isObj(map)) { bad.push(`${where} deve ser um objeto { ferramenta: url }`); return {}; }
      const r = {};
      for (const [tool, url] of Object.entries(map)) {
        const ok = validToolUrl(url);
        if (ok) r[tool] = ok; else bad.push(`${where}.${tool}: use uma URL https:// válida`);
      }
      return r;
    };
    if (v.default !== undefined) { const d = take(v.default, 'tool_urls.default'); if (Object.keys(d).length) out.default = d; }
    if (v.projects !== undefined) {
      if (!isObj(v.projects)) bad.push('tool_urls.projects deve ser um objeto');
      else {
        const ps = {};
        for (const [slug, map] of Object.entries(v.projects)) { const m = take(map, `tool_urls.projects.${slug}`); if (Object.keys(m).length) ps[slug] = m; }
        if (Object.keys(ps).length) out.projects = ps;
      }
    }
    for (const k of Object.keys(v)) if (!['default', 'projects'].includes(k)) bad.push(`tool_urls.${k} desconhecida`);
    return bad.length ? { error: `${bad.join('; ')}.` } : { value: out };
  }
  if (name === 'notifications') {
    if (!isObj(v)) return { error: 'notifications deve ser um objeto.' };
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (!NOTIFICATION_KEYS.includes(k)) return { error: `notifications.${k} desconhecida (use ${NOTIFICATION_KEYS.join(', ')}).` };
      if (typeof x !== 'boolean') return { error: `notifications.${k} deve ser booleano.` };
      out[k] = x;
    }
    return { value: out };
  }
  if (name === 'web_integration') {
    if (!isObj(v)) return { error: 'web_integration deve ser um objeto.' };
    if (v.enabled !== undefined && typeof v.enabled !== 'boolean') return { error: 'web_integration.enabled deve ser booleano.' };
    return { value: { ...v } };
  }
  return { error: `Seção desconhecida: ${name}.` };
}

/**
 * Leitura tolerante por seção (D-178). Nunca lança por conteúdo: JSON geral inválido vira `parse_error` e seções vazias com defaults.
 * `editor` inválido vira warning + null; `notifications` assume true quando ausente; `web_integration.enabled` false.
 */
export function readSettings(env = process.env) {
  const raw = readSettingsRaw(env);
  const out = {
    path: raw.file, exists: raw.exists, sha256: raw.sha256, parse_error: null, warnings: [],
    editor: null, tool_urls: { default: {}, projects: {} },
    notifications: { external_ingest: true, inbox_ready: true }, web_integration: { enabled: false },
  };
  if (!raw.exists) return out;
  let cfg;
  try {
    cfg = JSON.parse(raw.bytes.toString('utf8'));
    if (!isObj(cfg)) throw new Error('a raiz deve ser um objeto');
  } catch (e) {
    out.parse_error = `${raw.file} não é um JSON válido (${e.message}).`;
    return out;
  }
  if (cfg.editor !== undefined) {
    const r = validateSection('editor', cfg.editor);
    if (r.error) out.warnings.push(r.error); else out.editor = r.value;
  }
  const tu = readToolUrls(env);
  out.tool_urls = { default: tu.default, projects: tu.projects };
  out.warnings.push(...tu.warnings);
  if (cfg.notifications !== undefined) {
    if (!isObj(cfg.notifications)) out.warnings.push('"notifications" deve ser um objeto.');
    else for (const k of NOTIFICATION_KEYS) {
      if (cfg.notifications[k] === undefined) continue;
      if (typeof cfg.notifications[k] === 'boolean') out.notifications[k] = cfg.notifications[k];
      else out.warnings.push(`notifications.${k} deve ser booleano.`);
    }
  }
  if (cfg.web_integration !== undefined) {
    if (!isObj(cfg.web_integration)) out.warnings.push('"web_integration" deve ser um objeto.');
    else if (typeof cfg.web_integration.enabled === 'boolean') out.web_integration = { enabled: cfg.web_integration.enabled };
    else if (cfg.web_integration.enabled !== undefined) out.warnings.push('web_integration.enabled deve ser booleano.');
  }
  return out;
}

/** Atalho: a integração web está habilitada? (D-173; padrão desligado). */
export const webIntegrationEnabled = (env = process.env) => readSettings(env).web_integration.enabled === true;

/**
 * Grava seções (D-178/D-179/D-184). O CHAMADOR segura o lock (`withSettingsLock[Async]`). Substitui só as seções enviadas;
 * chaves desconhecidas e seções não enviadas ficam como estão. `set.editor === null` remove a chave. Conflito de hash → 409
 * `settings_changed` (com o estado atual); arquivo existente ilegível → 422 `settings_unparseable` (nunca sobrescreve).
 */
export function writeSettings({ baseSha256, set }, env = process.env, { platform = process.platform } = {}) {
  if (!isObj(set) || Object.keys(set).length === 0) throw new AihubError('"set" deve ser um objeto com ao menos uma seção.', 'bad_args');
  if (typeof baseSha256 !== 'string') throw new AihubError('"base_sha256" é obrigatório (string vazia quando o arquivo não existe).', 'bad_args');
  const raw = readSettingsRaw(env);
  if (raw.sha256 !== baseSha256) throw new AihubError('As configurações mudaram desde a leitura. Revise e tente de novo.', 'settings_changed', { current: readSettings(env) });
  let cfg = {};
  if (raw.exists) {
    try {
      cfg = JSON.parse(raw.bytes.toString('utf8'));
      if (!isObj(cfg)) throw new Error('a raiz deve ser um objeto');
    } catch (e) {
      throw new AihubError(`${raw.file} não é um JSON válido (${e.message}); corrija o arquivo antes de salvar (aihub settings edit).`, 'settings_unparseable', { settings_path: raw.file });
    }
  }
  const next = { ...cfg };
  for (const [name, val] of Object.entries(set)) {
    if (!SECTIONS.includes(name)) throw new AihubError(`Seção desconhecida: ${name}.`, 'bad_settings');
    if (name === 'editor' && val === null) { delete next.editor; continue; }
    const r = validateSection(name, val, { platform });
    if (r.error) throw new AihubError(r.error, 'bad_settings', { section: name });
    next[name] = r.value;
  }
  writeFileAtomic(raw.file, JSON.stringify(next, null, 2) + '\n');
  return readSettings(env);
}

/** Substitui o arquivo inteiro após validar cada seção conhecida (`aihub settings edit`, D-181). Chaves desconhecidas são mantidas. */
export function replaceSettingsFile(text, { baseSha256 }, env = process.env, { platform = process.platform } = {}) {
  let cfg;
  try { cfg = JSON.parse(text); } catch (e) { throw new AihubError(`JSON inválido: ${e.message}`, 'bad_settings'); }
  if (!isObj(cfg)) throw new AihubError('A raiz de settings.json deve ser um objeto.', 'bad_settings');
  for (const name of SECTIONS) {
    if (cfg[name] === undefined) continue;
    const r = validateSection(name, cfg[name], { platform });
    if (r.error) throw new AihubError(r.error, 'bad_settings', { section: name });
  }
  const raw = readSettingsRaw(env);
  if (raw.sha256 !== baseSha256) throw new AihubError('settings.json mudou enquanto você editava. Nada foi gravado; rode `aihub settings edit` de novo.', 'settings_changed', { current: readSettings(env) });
  writeFileAtomic(raw.file, JSON.stringify(cfg, null, 2) + '\n');
  return readSettings(env);
}
