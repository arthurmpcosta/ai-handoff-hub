// Helper puro (sem DOM/chrome). Espelha src/core/envelope.js; a paridade é testada em test/inbox-drop.test.js.
export const START = '<!-- HANDOFF:START -->';
export const END = '<!-- HANDOFF:END -->';

/** Último par START/END completo (o pacote de entrada pode trazer handoffs antigos). null se não houver. */
export function extractLastEnvelope(text) {
  if (typeof text !== 'string') return null;
  const e = text.lastIndexOf(END);
  if (e < 0) return null;
  const s = text.lastIndexOf(START, e);
  if (s < 0) return null;
  return text.slice(s, e + END.length);
}

/** Identificação do envelope para a prévia (D-192). Não valida: a validação é do servidor. */
export function describeEnvelope(envelope) {
  const inner = envelope.slice(START.length, envelope.length - END.length);
  const fm = /^\s*---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(inner);
  const meta = {};
  if (fm) for (const line of fm[1].split(/\r?\n/)) {
    const m = /^([A-Za-z_]+):\s*(.*?)\s*$/.exec(line);
    if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  const title = /^#\s+(?:HANDOFF:\s*)?(.+)$/im.exec(inner.slice(fm ? fm[0].length : 0))?.[1]?.trim() ?? null;
  return { project: meta.project ?? null, task: meta.task ?? null, stage: meta.stage ?? null, from: meta.from ?? null, next: meta.next ?? null, title, chars: envelope.length };
}
