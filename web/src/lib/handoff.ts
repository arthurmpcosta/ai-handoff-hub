export const HANDOFF_START = '<!-- HANDOFF:START -->';
export const HANDOFF_END = '<!-- HANDOFF:END -->';

/** Reconhecimento leve no cliente; a validação autoritativa é do backend. */
export const hasEnvelope = (text: string) => text.includes(HANDOFF_START) && text.includes(HANDOFF_END);

const EDITABLE = 'input,textarea,select,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"],[role="combobox"],[role="searchbox"]';

/** Campo editável ou descendente de área editável (D-042). Não depende de `isContentEditable` (ausente no jsdom). */
export function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return el.closest(EDITABLE) !== null;
}

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const fmtTime = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};
