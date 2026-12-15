import { TOOLS, type Pipeline, type StageDef } from '../../api/types';
import { slugify } from '../../lib/handoff';

/** Operações puras sobre o rascunho da pipeline (Editor e Wizard). IDs de etapas existentes são estáveis. */

function uniqueId(base: string, taken: string[]): string {
  const root = slugify(base) || 'etapa';
  if (!taken.includes(root)) return root;
  let n = 2;
  while (taken.includes(`${root}-${n}`)) n++;
  return `${root}-${n}`;
}

export function newStage(pipeline: Pipeline, defaultProfile: string): StageDef {
  const id = uniqueId('nova-etapa', pipeline.stages.map((s) => s.id));
  return { id, label: 'Nova etapa', tool: 'outro', role: '', template: `templates/${id}.md`, required_sections: [], context_profile: defaultProfile, token_limit: null };
}

export const addStage = (p: Pipeline, profile: string): Pipeline => ({ ...p, stages: [...p.stages, newStage(p, profile)] });

export function duplicateStage(p: Pipeline, index: number): Pipeline {
  const src = p.stages[index];
  const id = uniqueId(`${src.id}-copia`, p.stages.map((s) => s.id));
  const copy: StageDef = { ...structuredClone(src), id, label: `${src.label} (cópia)`, template: `templates/${id}.md` };
  const stages = [...p.stages];
  stages.splice(index + 1, 0, copy);
  return { ...p, stages };
}

export const removeStage = (p: Pipeline, index: number): Pipeline => ({ ...p, stages: p.stages.filter((_, i) => i !== index) });

export function moveStage(p: Pipeline, index: number, delta: -1 | 1): Pipeline {
  const to = index + delta;
  if (to < 0 || to >= p.stages.length) return p;
  const stages = [...p.stages];
  [stages[index], stages[to]] = [stages[to], stages[index]];
  return { ...p, stages };
}

export const updateStage = (p: Pipeline, index: number, patch: Partial<StageDef>): Pipeline => ({
  ...p,
  stages: p.stages.map((s, i) => (i === index ? { ...s, ...patch } : s)),
});

export interface StageErrors { label?: string; tool?: string; token_limit?: string; context_profile?: string; sections?: string }
export interface DraftErrors { general: string[]; stages: Record<number, StageErrors> }

/** Campo de limite: '' = sem limite; senão inteiro positivo. */
export function parseLimit(raw: string): { value: number | null; error?: string } {
  const t = raw.trim();
  if (t === '') return { value: null };
  if (!/^\d+$/.test(t) || Number(t) <= 0) return { value: null, error: 'Use um inteiro positivo (ou deixe vazio para sem limite).' };
  return { value: Number(t) };
}

export function validateDraft(p: Pipeline, profileNames: string[]): DraftErrors {
  const out: DraftErrors = { general: [], stages: {} };
  if (!p.stages.length) out.general.push('A pipeline precisa de ao menos uma etapa.');
  const ids = new Set<string>();
  p.stages.forEach((s, i) => {
    const e: StageErrors = {};
    if (!s.label.trim()) e.label = 'Informe o nome da etapa.';
    if (!TOOLS.includes(s.tool)) e.tool = 'Ferramenta inválida.';
    if (s.token_limit != null && (!Number.isInteger(s.token_limit) || s.token_limit <= 0)) e.token_limit = 'Use um inteiro positivo (ou deixe vazio para sem limite).';
    if (!profileNames.includes(s.context_profile)) e.context_profile = `Perfil "${s.context_profile}" não existe.`;
    const secs = s.required_sections.map((x) => x.trim().toLowerCase());
    if (secs.some((x) => !x)) e.sections = 'Há seção obrigatória vazia.';
    else if (new Set(secs).size !== secs.length) e.sections = 'Há seções repetidas.';
    if (ids.has(s.id)) out.general.push(`ID de etapa repetido: ${s.id}`);
    ids.add(s.id);
    if (Object.keys(e).length) out.stages[i] = e;
  });
  return out;
}

export const hasErrors = (e: DraftErrors) => e.general.length > 0 || Object.keys(e.stages).length > 0;
export const sameDraft = (a: Pipeline, b: Pipeline) => JSON.stringify(a) === JSON.stringify(b);
