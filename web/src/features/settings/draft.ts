import type { SettingsDoc, SettingsSet, Tool, ToolUrlMap } from '../../api/types';

/** Ferramentas com link de chat web (Claude Code não tem). */
export const LINK_TOOLS: Tool[] = ['gemini', 'claude-web', 'chatgpt', 'outro'];

/** Escopo estruturado: o slug "default" nunca representa o global. */
export type Scope = { kind: 'global' } | { kind: 'project'; slug: string };
export const scopeKey = (s: Scope) => (s.kind === 'global' ? 'g' : `p:${s.slug}`);
export const parseScope = (k: string): Scope => (k.startsWith('p:') ? { kind: 'project', slug: k.slice(2) } : { kind: 'global' });

export interface SettingsDraft {
  editorMode: 'auto' | 'custom';
  /** Primeiro item = executável; cada argumento é um item independente (sem dividir por espaços). */
  editorArgs: string[];
  global: Record<string, string>;
  projects: Record<string, Record<string, string>>;
  notifications: SettingsDoc['notifications'];
  webEnabled: boolean;
}
export type SectionName = 'editor' | 'tool_urls' | 'notifications' | 'web_integration';
export type TabId = 'geral' | 'links' | 'avisos' | 'web';
export const SECTION_TAB: Record<SectionName, TabId> = { editor: 'geral', tool_urls: 'links', notifications: 'avisos', web_integration: 'web' };

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

export function draftFromDoc(doc: SettingsDoc): SettingsDraft {
  return {
    editorMode: doc.editor ? 'custom' : 'auto',
    editorArgs: doc.editor ? [...doc.editor] : [''],
    global: { ...doc.tool_urls.default },
    projects: clone(doc.tool_urls.projects),
    notifications: { ...doc.notifications },
    webEnabled: doc.web_integration.enabled,
  };
}

/** https com host, sem credenciais (espelha o core; o servidor é a autoridade). */
export function httpsOk(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 2048) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password;
  } catch { return false; }
}

const cleanMap = (m: Record<string, string>): ToolUrlMap => {
  const out: ToolUrlMap = {};
  for (const [k, v] of Object.entries(m)) if (v.trim()) out[k] = v.trim();
  return out;
};

/** tool_urls normalizado para enviar: vazio remove override; projetos sem entradas somem; demais escopos preservados. */
export function toolUrlsFromDraft(d: SettingsDraft) {
  const projects: Record<string, ToolUrlMap> = {};
  for (const [slug, m] of Object.entries(d.projects)) { const c = cleanMap(m); if (Object.keys(c).length) projects[slug] = c; }
  return { default: cleanMap(d.global), projects };
}

const editorFromDraft = (d: SettingsDraft): string[] | null => (d.editorMode === 'auto' ? null : d.editorArgs);

export type Errors = Partial<Record<SectionName, string>> & { fields: Record<string, string> };

/** Erros de validação por seção/campo (aba afetada = SECTION_TAB). Chaves de campo: `editor:i`, `url:g:tool`, `url:p:slug:tool`. */
export function validate(d: SettingsDraft, platform = (typeof navigator !== 'undefined' ? navigator.platform : '')): Errors {
  const e: Errors = { fields: {} };
  if (d.editorMode === 'custom') {
    const args = d.editorArgs;
    if (!args[0]?.trim()) { e.fields['editor:0'] = 'Informe o executável.'; e.editor = 'Informe o executável do editor.'; }
    else if (/win/i.test(platform) && /\.(cmd|bat)$/i.test(args[0])) { e.fields['editor:0'] = 'Scripts .cmd/.bat não podem ser executados sem shell; aponte para o .exe.'; e.editor = e.fields['editor:0']; }
    args.forEach((a, i) => { if (i > 0 && !a.trim()) { e.fields[`editor:${i}`] = 'Argumento vazio: preencha ou remova.'; e.editor ??= 'Há argumentos vazios.'; } });
  }
  const check = (key: string, v: string) => {
    if (v.trim() && !httpsOk(v)) { e.fields[key] = 'Use uma URL https:// válida.'; e.tool_urls = 'Há URLs inválidas.'; }
  };
  for (const [t, v] of Object.entries(d.global)) check(`url:g:${t}`, v);
  for (const [slug, m] of Object.entries(d.projects)) for (const [t, v] of Object.entries(m)) check(`url:p:${slug}:${t}`, v);
  return e;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Seções cujo rascunho difere do snapshot base. */
export function changedSections(base: SettingsDoc, d: SettingsDraft): SectionName[] {
  const out: SectionName[] = [];
  if (!same(editorFromDraft(d), base.editor)) out.push('editor');
  if (!same(sortedTools(toolUrlsFromDraft(d)), sortedTools(base.tool_urls))) out.push('tool_urls');
  if (!same(d.notifications, base.notifications)) out.push('notifications');
  if (d.webEnabled !== base.web_integration.enabled) out.push('web_integration');
  return out;
}
function sortedTools(t: { default: ToolUrlMap; projects: Record<string, ToolUrlMap> }) {
  const s = (m: ToolUrlMap) => Object.fromEntries(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)));
  return { default: s(t.default), projects: Object.fromEntries(Object.entries(t.projects).filter(([, m]) => Object.keys(m).length).sort(([a], [b]) => a.localeCompare(b)).map(([k, m]) => [k, s(m)])) };
}

/** Só as seções alteradas; tool_urls vai COMPLETO (o PUT substitui a seção inteira). */
export function buildSet(base: SettingsDoc, d: SettingsDraft): SettingsSet {
  const set: SettingsSet = {};
  for (const s of changedSections(base, d)) {
    if (s === 'editor') set.editor = editorFromDraft(d);
    else if (s === 'tool_urls') set.tool_urls = toolUrlsFromDraft(d);
    else if (s === 'notifications') set.notifications = { ...d.notifications };
    else set.web_integration = { enabled: d.webEnabled };
  }
  return set;
}

/** Reaplica as seções alteradas do rascunho sobre a versão mais recente do disco (após revisão explícita). */
export function rebase(oldBase: SettingsDoc, draft: SettingsDraft, current: SettingsDoc): SettingsDraft {
  const mine = new Set(changedSections(oldBase, draft));
  const fresh = draftFromDoc(current);
  return {
    ...fresh,
    ...(mine.has('editor') ? { editorMode: draft.editorMode, editorArgs: draft.editorArgs } : {}),
    ...(mine.has('tool_urls') ? { global: draft.global, projects: draft.projects } : {}),
    ...(mine.has('notifications') ? { notifications: draft.notifications } : {}),
    ...(mine.has('web_integration') ? { webEnabled: draft.webEnabled } : {}),
  };
}

export const SECTION_LABEL: Record<SectionName, string> = { editor: 'Editor de código', tool_urls: 'Links das ferramentas', notifications: 'Avisos', web_integration: 'Integração web' };

/** Descrição curta do valor de uma seção, para a comparação de conflito. */
export function describeSection(name: SectionName, doc: SettingsDoc): string {
  if (name === 'editor') return doc.editor ? doc.editor.join(' ') : 'detecção automática';
  if (name === 'tool_urls') return JSON.stringify(sortedTools(doc.tool_urls), null, 1);
  if (name === 'notifications') return `external_ingest=${doc.notifications.external_ingest}, inbox_ready=${doc.notifications.inbox_ready}`;
  return doc.web_integration.enabled ? 'habilitada' : 'desabilitada';
}
export function describeDraftSection(name: SectionName, d: SettingsDraft): string {
  if (name === 'editor') return d.editorMode === 'auto' ? 'detecção automática' : d.editorArgs.join(' ');
  if (name === 'tool_urls') return JSON.stringify(sortedTools(toolUrlsFromDraft(d)), null, 1);
  if (name === 'notifications') return `external_ingest=${d.notifications.external_ingest}, inbox_ready=${d.notifications.inbox_ready}`;
  return d.webEnabled ? 'habilitada' : 'desabilitada';
}
export const ALL_SECTIONS: SectionName[] = ['editor', 'tool_urls', 'notifications', 'web_integration'];
export const sectionDiffers = (a: SettingsDoc, b: SettingsDoc, s: SectionName) => describeSection(s, a) !== describeSection(s, b);
