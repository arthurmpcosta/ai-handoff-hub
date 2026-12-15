export const HANDOFF_START = '<!-- HANDOFF:START -->';
export const HANDOFF_END = '<!-- HANDOFF:END -->';

/** Reconhecimento leve no cliente; a validação autoritativa é do backend. */
export const hasEnvelope = (text: string) => text.includes(HANDOFF_START) && text.includes(HANDOFF_END);

export function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const fmtTime = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};
