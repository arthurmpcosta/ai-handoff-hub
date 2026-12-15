import YAML from 'yaml';

/** Separa frontmatter YAML (--- ... ---) do corpo. Sem frontmatter: data = null. */
export function parseFrontmatter(text) {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { data: null, body: text, error: null };
  try {
    const data = YAML.parse(m[1]);
    return { data: data && typeof data === 'object' ? data : null, body: text.slice(m[0].length), error: null };
  } catch (e) {
    return { data: null, body: text.slice(m[0].length), error: e.message };
  }
}

export function stringifyFrontmatter(data, body = '') {
  return `---\n${YAML.stringify(data).trimEnd()}\n---\n${body.startsWith('\n') ? body : '\n' + body}`;
}
