import type { Pipeline, Profiles } from '../../api/types';

export interface ProfileEdit { name: string; include: string[]; exclude: string[]; diff: boolean }

export const DEFAULT_PROFILE_EDITS: ProfileEdit[] = [
  { name: 'default', include: ['src/**', 'README.md'], exclude: ['**/*.test.*'], diff: true },
  { name: 'frontend', include: ['web/**', 'src/server/routes/**'], exclude: [], diff: true },
  { name: 'full', include: ['**'], exclude: [], diff: true },
];

export const SCRATCH_PIPELINE: Pipeline = {
  version: 1,
  stages: [{ id: 'etapa-1', label: 'Etapa 1', tool: 'claude-code', role: '', template: 'templates/etapa-1.md', required_sections: ['Resumo'], context_profile: 'default', token_limit: null }],
};

export interface WizardDraft {
  path: string; name: string; slug: string;
  source: 'preset' | 'duplicate' | 'scratch';
  presetName: string; duplicateFrom: string;
  pipeline: Pipeline;
  profiles: ProfileEdit[];
  claudeMd: boolean;
}

export const emptyDraft = (): WizardDraft => ({
  path: '', name: '', slug: '', source: 'preset', presetName: '', duplicateFrom: '',
  pipeline: structuredClone(SCRATCH_PIPELINE), profiles: structuredClone(DEFAULT_PROFILE_EDITS), claudeMd: false, // D-024: desmarcado
});

export function profilesToPayload(list: ProfileEdit[]): Profiles {
  return Object.fromEntries(list.map((p) => [p.name.trim(), { include: p.include.filter((x) => x.trim()), exclude: p.exclude.filter((x) => x.trim()), diff: p.diff }]));
}

export function validateProfiles(list: ProfileEdit[], pipeline: Pipeline): string[] {
  const errs: string[] = [];
  const names = list.map((p) => p.name.trim());
  if (!list.length) errs.push('Defina ao menos um perfil de contexto.');
  names.forEach((n) => { if (!/^[a-zA-Z0-9][\w-]*$/.test(n)) errs.push(`Nome de perfil inválido: "${n}".`); });
  if (new Set(names).size !== names.length) errs.push('Há perfis com o mesmo nome.');
  list.forEach((p) => { if (!p.include.some((x) => x.trim())) errs.push(`O perfil "${p.name}" precisa de ao menos uma inclusão.`); });
  pipeline.stages.forEach((s) => { if (!names.includes(s.context_profile)) errs.push(`A etapa "${s.label}" usa o perfil "${s.context_profile}", que não existe.`); });
  return errs;
}
