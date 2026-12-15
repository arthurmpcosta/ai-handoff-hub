import { parseFrontmatter } from './frontmatter.js';

export const START = '<!-- HANDOFF:START -->';
export const END = '<!-- HANDOFF:END -->';

export const normalize = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[*_`:]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Extrai o envelope HANDOFF de um texto qualquer (inclusive dentro de bloco de código
 * com 4 crases ou ~~~): o parser usa só os marcadores (D-006).
 * Nunca lança; `envelope:false` indica que não há marcadores.
 */
export function parseHandoff(text) {
  const s = text.indexOf(START);
  const e = text.lastIndexOf(END);
  if (s < 0 || e < 0 || e < s) {
    return { envelope: false, raw: null, meta: null, title: null, sections: [], decisions: [], metaError: null };
  }
  const raw = text.slice(s, e + END.length);
  const inner = raw.slice(START.length, raw.length - END.length).replace(/^\r?\n/, '');
  const { data, body, error } = parseFrontmatter(inner);
  const lines = inner.split(/\r?\n/);
  const bodyStart = lines.length - body.split(/\r?\n/).length;

  const sections = [];
  let title = null;
  let fence = null; // { char, len } quando dentro de um bloco de código
  let cur = null;
  lines.forEach((line, idx) => {
    if (idx < bodyStart) return;
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = { char: f[1][0], len: f[1].length };
      else if (f[1][0] === fence.char && f[1].length >= fence.len && /^\s*[`~]+\s*$/.test(line)) fence = null;
    }
    if (!fence) {
      const h1 = /^#\s+(.+)$/.exec(line);
      if (h1 && !title) title = h1[1].replace(/^HANDOFF:\s*/i, '').trim();
      const h2 = /^##\s+(.+?)\s*#*$/.exec(line);
      if (h2) {
        cur = { name: h2[1].trim(), lines: [], line: idx };
        sections.push(cur);
        return;
      }
    }
    if (cur) cur.lines.push(line);
  });
  const out = sections.map((x) => ({ name: x.name, content: x.lines.join('\n').trim(), line: x.line }));

  return {
    envelope: true,
    raw,
    meta: data,
    metaError: error,
    title,
    sections: out,
    decisions: extractDecisions(out, lines),
  };
}

const DECISION_LINE = /^(\s*)[-*]\s+\**\s*(D-(?:NEW|\d{3,}))\b\s*\**\s*:\s*\**\s*(.*)$/i;

/** Decisões listadas em "Decisões Travadas": `- D-NEW: texto`, `- **D-021:** texto`. Intervalos ("D-001 a D-020") são ignorados. */
function extractDecisions(sections, lines) {
  const sec = sections.find((x) => normalize(x.name).startsWith('decisoes travadas'));
  if (!sec) return [];
  const result = [];
  let last = null;
  for (let i = sec.line + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s/.test(line)) break;
    const m = DECISION_LINE.exec(line);
    if (m) {
      last = { id: m[2].toUpperCase(), text: m[3].trim(), line: i };
      result.push(last);
    } else if (last && /^\s{2,}\S/.test(line)) {
      last.text += ' ' + line.trim();
    } else if (/^\s*[-*]\s/.test(line) || line.trim() === '') {
      if (!/^\s{2,}/.test(line)) last = null;
    }
  }
  return result.map((d) => ({ ...d, text: d.text.replace(/\*\*$/, '').trim() })).filter((d) => d.text);
}

/** Seção presente e não vazia, tolerando títulos com complemento ("Fluxograma e Mecânica..."). */
export function findSection(parsed, required) {
  const want = normalize(required);
  return (
    parsed.sections.find((s) => normalize(s.name) === want) ??
    parsed.sections.find((s) => normalize(s.name).startsWith(want + ' ')) ??
    null
  );
}
