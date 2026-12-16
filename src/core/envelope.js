export const START = '<!-- HANDOFF:START -->';
export const END = '<!-- HANDOFF:END -->';

/**
 * Último par START/END completo de um texto (D-192): o pacote de entrada pode conter handoffs antigos,
 * então vale o par mais recente. Cópia espelhada em extension/extract.js (teste de paridade em test/inbox-drop.test.js).
 * @returns {string|null} o envelope (de START a END, inclusive) ou null.
 */
export function extractLastEnvelope(text) {
  if (typeof text !== 'string') return null;
  const e = text.lastIndexOf(END);
  if (e < 0) return null;
  const s = text.lastIndexOf(START, e);
  if (s < 0) return null;
  return text.slice(s, e + END.length);
}
