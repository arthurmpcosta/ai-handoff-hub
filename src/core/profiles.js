import crypto from 'node:crypto';
import picomatch from 'picomatch';
import { AihubError } from './fsutil.js';
import { loadProject, saveProject } from './project.js';
import { findReferences } from './context-usage.js';
import { normalizePattern } from './packer.js';

/**
 * Presets de stack (D-061): sempre definem `default`, `frontend` e `full`. Nenhum include usa chaves
 * `{a,b}/**` (revisão Gemini): cada base vai numa entrada própria para a poda do walk (D-058) funcionar.
 */
const LOCKS = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'];
const WEB_OUT = ['dist/**', 'build/**', '.next/**', 'coverage/**'];
const TESTS = ['**/*.test.*', '**/*.spec.*'];

export const STACK_PRESETS = {
  'web-ts': {
    label: 'Web / TypeScript',
    description: 'React, Vite, Next e afins: código-fonte em src/ e app/, sem lockfiles, build nem cobertura.',
    profiles: {
      default: { include: ['src/**', 'app/**', 'package.json', 'README.md'], exclude: [...TESTS, ...LOCKS, ...WEB_OUT], diff: true },
      frontend: { include: ['src/**', 'app/**', 'pages/**', 'components/**', 'public/**', 'index.html', 'package.json'], exclude: [...LOCKS, ...WEB_OUT], diff: true },
      full: { include: ['**'], exclude: [...LOCKS, ...WEB_OUT], diff: true },
    },
  },
  'unity-csharp': {
    label: 'Unity / C#',
    description: 'Scripts e manifestos do Unity; ignora Library, Temp, Obj, Builds, Logs, *.meta e assets pesados.',
    profiles: {
      default: { include: ['Assets/Scripts/**', 'Packages/manifest.json', 'ProjectSettings/ProjectVersion.txt', 'README.md'], exclude: ['**/*.meta', 'Library/**', 'Temp/**', 'Obj/**', 'Builds/**', 'Logs/**'], diff: true },
      frontend: { include: ['Assets/Scripts/UI/**', 'Assets/UI/**', 'Assets/Prefabs/UI/**', 'Packages/manifest.json'], exclude: ['**/*.meta', 'Library/**', 'Temp/**', 'Obj/**', 'Builds/**', 'Logs/**'], diff: true },
      full: { include: ['Assets/**', 'Packages/manifest.json', 'ProjectSettings/**', 'README.md'], exclude: ['**/*.meta', '**/*.png', '**/*.jpg', '**/*.fbx', '**/*.wav', '**/*.mp3', '**/*.asset', 'Library/**', 'Temp/**', 'Obj/**', 'Builds/**', 'Logs/**'], diff: true },
    },
  },
  'node-backend': {
    label: 'Node.js / Backend',
    description: 'Serviços Node: src/, bin/, schemas/ e package.json; sem testes, lockfiles nem build.',
    profiles: {
      default: { include: ['src/**', 'bin/**', 'schemas/**', 'package.json', 'README.md'], exclude: [...TESTS, ...LOCKS, ...WEB_OUT], diff: true },
      frontend: { include: ['public/**', 'views/**', 'web/src/**', 'src/routes/**', 'package.json'], exclude: [...LOCKS, ...WEB_OUT], diff: true },
      full: { include: ['**'], exclude: [...LOCKS, ...WEB_OUT], diff: true },
    },
  },
  generico: {
    label: 'Genérico',
    description: 'Ponto de partida mínimo: src/ e README no padrão, tudo (menos pastas pesadas) no completo.',
    profiles: {
      default: { include: ['src/**', 'README.md'], exclude: TESTS, diff: true },
      frontend: { include: ['src/**'], exclude: [], diff: true },
      full: { include: ['**'], exclude: [], diff: true },
    },
  },
};

export const REQUIRED_PROFILE_KEYS = ['default', 'frontend', 'full'];
export const PROFILE_KEY_RE = /^[a-z0-9][a-z0-9-]*$/;

const clone = (x) => JSON.parse(JSON.stringify(x));

export function listStackPresets() {
  return Object.entries(STACK_PRESETS).map(([name, p]) => ({ name, label: p.label, description: p.description, profiles: clone(p.profiles) }));
}

export function getStackPreset(name) {
  const p = STACK_PRESETS[name];
  if (!p) throw new AihubError(`Preset de stack "${name}" não existe (disponíveis: ${Object.keys(STACK_PRESETS).join(', ')}).`, 'no_preset');
  return clone(p.profiles);
}

/** Erros de validação de um padrão glob (o core é a autoridade; a UI não interpreta globs). */
export function patternProblem(raw) {
  if (typeof raw !== 'string') return 'o padrão precisa ser texto';
  const p = normalizePattern(raw);
  if (!p) return 'padrão vazio';
  if (/[\r\n]/.test(p)) return 'o padrão não pode ter quebra de linha';
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return 'use caminhos relativos à raiz do projeto';
  if (p.split('/').includes('..')) return 'o padrão não pode usar ".."';
  try {
    picomatch(p, { dot: true });
    picomatch.scan(p);
  } catch (e) {
    return `padrão inválido (${e.message})`;
  }
  return null;
}

/** Valida e normaliza um mapa de perfis. Lança AihubError('bad_profile_def') com a lista de problemas. */
export function checkProfiles(profiles) {
  const problems = [];
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles) || !Object.keys(profiles).length) {
    throw new AihubError('Informe ao menos um perfil.', 'bad_profile_def', { problems: [{ key: null, field: null, message: 'nenhum perfil' }] });
  }
  const out = {};
  for (const [key, def] of Object.entries(profiles)) {
    if (!PROFILE_KEY_RE.test(key)) problems.push({ key, field: 'key', message: 'chave inválida (use a-z, 0-9 e hífen; começa com letra ou número)' });
    if (!def || typeof def !== 'object' || Array.isArray(def)) { problems.push({ key, field: null, message: 'definição inválida' }); continue; }
    const extra = Object.keys(def).filter((k) => !['include', 'exclude', 'diff'].includes(k));
    if (extra.length) problems.push({ key, field: extra[0], message: `campo desconhecido: ${extra.join(', ')}` });
    const norm = { include: [], exclude: [], diff: def.diff === true };
    for (const field of ['include', 'exclude']) {
      const list = def[field] ?? [];
      if (!Array.isArray(list)) { problems.push({ key, field, message: 'precisa ser uma lista' }); continue; }
      list.forEach((pat, i) => {
        const bad = patternProblem(pat);
        if (bad) problems.push({ key, field, index: i, pattern: pat, message: bad });
        else norm[field].push(normalizePattern(pat));
      });
    }
    if (def.diff != null && typeof def.diff !== 'boolean') problems.push({ key, field: 'diff', message: 'precisa ser verdadeiro ou falso' });
    if (!norm.include.length && !problems.some((x) => x.key === key && x.field === 'include')) problems.push({ key, field: 'include', message: 'inclua ao menos um padrão' });
    out[key] = norm.exclude.length ? norm : { include: norm.include, diff: norm.diff };
  }
  if (problems.length) throw new AihubError(`Perfis inválidos: ${problems.map((p) => `${p.key ?? '*'}${p.field ? `.${p.field}` : ''}: ${p.message}`).join('; ')}`, 'bad_profile_def', { problems });
  return out;
}

/** Hash canônico do mapa de perfis (detecta edição externa entre a leitura e o salvamento). */
export const profilesHash = (profiles) => crypto.createHash('sha256').update(JSON.stringify(sortKeys(profiles))).digest('hex');
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

/** Quem usa o perfil: etapas da pipeline atual e etapas de TODOS os snapshots de tarefas abertas (D-062/D-063). */
export function profileUsage(root, key) {
  return findReferences(root, (s) => s.context_profile, key);
}

export function profilesOverview(root) {
  const project = loadProject(root);
  const usage = Object.fromEntries(Object.keys(project.profiles).map((k) => [k, profileUsage(root, k)]));
  return { profiles: project.profiles, sha256: profilesHash(project.profiles), usage };
}

const isUsed = (u) => u.pipeline.length > 0 || u.tasks.length > 0 || u.unreadable.length > 0;

/**
 * Substitui o mapa de perfis (chamar sob lock). Chaves são imutáveis (D-062): "renomear" = adicionar +
 * reapontar etapas + remover. Remover perfil referenciado pela pipeline atual ou por snapshot aberto é
 * recusado (profile_in_use); snapshot ilegível também bloqueia (não dá para provar que não é usado).
 */
export function replaceProfiles(root, nextRaw, { baseSha256 } = {}) {
  const project = loadProject(root);
  if (baseSha256 && baseSha256 !== profilesHash(project.profiles)) {
    throw new AihubError('Os perfis mudaram no disco desde a leitura.', 'profiles_changed', { profiles: project.profiles, sha256: profilesHash(project.profiles) });
  }
  const next = checkProfiles(nextRaw);
  const blocked = [];
  for (const key of Object.keys(project.profiles)) {
    if (key in next) continue;
    const usage = profileUsage(root, key);
    if (isUsed(usage)) blocked.push({ key, ...usage });
  }
  if (blocked.length) {
    throw new AihubError(`Perfil em uso não pode ser removido: ${blocked.map((b) => b.key).join(', ')}.`, 'profile_in_use', { blocked });
  }
  saveProject(root, { ...project, profiles: next });
  return profilesOverview(root);
}

/** Plano de aplicação de um preset de stack: o que seria adicionado, substituído ou já é igual. */
export function planStack(root, name) {
  const preset = getStackPreset(name);
  const current = loadProject(root).profiles;
  const plan = { preset: name, added: [], replaced: [], unchanged: [] };
  for (const [key, def] of Object.entries(preset)) {
    if (!(key in current)) plan.added.push(key);
    else if (JSON.stringify(sortKeys(checkProfiles({ [key]: current[key] })[key])) === JSON.stringify(sortKeys(checkProfiles({ [key]: def })[key]))) plan.unchanged.push(key);
    else plan.replaced.push(key);
  }
  return { plan, preset };
}

/** Aplica o preset mesclando por nome (D-061). Conflito exige `replace` explícito; perfis fora do preset ficam. */
export function applyStack(root, name, { replace = false } = {}) {
  const { plan, preset } = planStack(root, name);
  if (plan.replaced.length && !replace) {
    throw new AihubError(`O preset "${name}" substituiria perfis existentes: ${plan.replaced.join(', ')}. Confirme a substituição (--replace).`, 'profile_conflict', { plan });
  }
  const current = loadProject(root).profiles;
  const next = { ...current };
  for (const key of [...plan.added, ...plan.replaced]) next[key] = preset[key];
  const overview = replaceProfiles(root, next);
  return { ...overview, plan };
}
