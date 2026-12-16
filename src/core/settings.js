import fs from 'node:fs';
import path from 'node:path';
import { globalDir } from './paths.js';
import { readJson } from './fsutil.js';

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
