import { vi } from 'vitest';
import type { PackResult, Workspace } from '../api/types';

/** Servidor falso por rota. Lançar TypeError simula queda de rede (fetch rejeitado). */
type Handler = (ctx: { body: any; query: URLSearchParams; path: string; match: RegExpMatchArray }) => any | Promise<any>;
export const res = (status: number, json: unknown) => ({ __res: true as const, status, json });
export const netError = () => { throw new TypeError('Failed to fetch'); };

export class FakeServer {
  calls: { method: string; path: string; body: any }[] = [];
  private routes: { method: string; re: RegExp; handler: Handler }[] = [];

  on(method: string, path: string | RegExp, handler: Handler | object) {
    const re = typeof path === 'string' ? new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) : path;
    this.routes.unshift({ method, re, handler: typeof handler === 'function' ? (handler as Handler) : () => handler });
    return this;
  }

  count(method: string, path: string | RegExp) {
    return this.calls.filter((c) => c.method === method && (typeof path === 'string' ? c.path === path : path.test(c.path))).length;
  }
  last(method: string, path: string | RegExp) {
    return this.calls.filter((c) => c.method === method && (typeof path === 'string' ? c.path === path : path.test(c.path))).at(-1);
  }

  install() {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      this.calls.push({ method, path: url.pathname, body });
      const r = this.routes.find((x) => x.method === method && x.re.test(url.pathname));
      if (!r) return new Response(JSON.stringify({ error: { code: 'not_found', message: `sem rota fake: ${method} ${url.pathname}` } }), { status: 404 });
      const out = await r.handler({ body, query: url.searchParams, path: url.pathname, match: url.pathname.match(r.re)! });
      if (out && out.__res) return new Response(JSON.stringify(out.json), { status: out.status, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify(out ?? {}), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    return this;
  }
}

export class FakeEventSource {
  static instances: FakeEventSource[] = [];
  listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) { FakeEventSource.instances.push(this); }
  addEventListener(type: string, fn: (e: MessageEvent) => void) { (this.listeners[type] ??= []).push(fn); }
  close() { this.closed = true; }
  emit(type: string, data: unknown = {}) { (this.listeners[type] ?? []).forEach((f) => f({ data: JSON.stringify(data) } as MessageEvent)); }
  fail() { this.onerror?.(); }
  static get current() { return FakeEventSource.instances.filter((i) => !i.closed).at(-1)!; }
  static reset() { FakeEventSource.instances = []; }
}

export function installClipboard(impl?: () => Promise<void>) {
  const writeText = vi.fn(impl ?? (async () => {}));
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
}

export const STAGES = [
  { id: 'previa', label: 'Prévia', tool: 'gemini' },
  { id: 'analise', label: 'Análise', tool: 'claude-web' },
  { id: 'uiux', label: 'UI/UX', tool: 'chatgpt' },
  { id: 'implementacao', label: 'Implementação', tool: 'claude-code' },
] as const;

export function makeWs(over: Partial<Workspace> & { stageId?: string } = {}): Workspace {
  const stageId = over.stageId ?? 'uiux';
  const i = STAGES.findIndex((s) => s.id === stageId);
  const stage = i >= 0 ? STAGES[i] : null;
  const base: Workspace = {
    generated_at: new Date().toISOString(),
    project: { slug: 'demo', name: 'Demo', path: '/work/demo' },
    profiles: ['default', 'frontend', 'full'],
    contract: { version: 1, pipeline_version: 1, outdated: false },
    tasks: [{ id: 'T-001', title: 'Primeira', status: 'open', current_stage: stageId, active: true }],
    task: { id: 'T-001', title: 'Primeira', status: stage ? 'open' : 'done', current_stage: stage ? stageId : null, pipeline_version: 1 },
    pipeline: { version: 1, stages: STAGES.map((s, k) => ({ ...s, state: !stage ? 'done' : k < i ? 'done' : k === i ? 'current' : 'pending' })) },
    stage: stage && { id: stage.id, label: stage.label, tool: stage.tool, role: 'papel', context_profile: 'default', token_limit: 1000, required_sections: ['A'] },
    next_stage: stage && STAGES[i + 1] ? { id: STAGES[i + 1].id, label: STAGES[i + 1].label, tool: STAGES[i + 1].tool } : null,
    decisions_count: 3,
    last_handoff: { file: '003-analise-claude-web.md', seq: 3, stage: 'analise', tool: 'claude-web', mtime: new Date().toISOString(), bytes: 10, legacy: false },
    claude_code: stage?.tool === 'claude-code' ? { command: '/hub-run', status: 'waiting', started_at: null } : null,
    git: { available: true, branch: 'main', ahead: 0, upstream: 'origin/main', changed_files: 0 },
    terminal: null,
  };
  const { stageId: _s, ...rest } = over;
  return { ...base, ...rest };
}

export function makePack(over: Partial<PackResult> = {}): PackResult {
  const tokens = over.tokens ?? 400;
  const limit = over.limit === undefined ? 1000 : over.limit;
  const ratio = limit ? tokens / limit : 0;
  return {
    project: 'demo', task: 'T-001', stage: 'uiux', stage_label: 'UI/UX', tool: 'chatgpt', profile: 'default',
    tokens, limit, level: { percent: Math.round(ratio * 100), level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' },
    over_limit: ratio > 1, files: [{ path: 'a.js', tokens: 1 }], redactions: 0, dropzone_path: '/home/.ai-hub/dropzone/demo.md',
    text: 'PACOTE-DA-ETAPA', ...over,
  };
}

export const flush = () => new Promise((r) => setTimeout(r, 0));

export function makeSettings(over: Partial<import('../api/types').SettingsDoc> = {}): import('../api/types').SettingsDoc {
  return {
    path: 'C:/h/settings.json', exists: true, sha256: 'h1', parse_error: null, warnings: [], editor: null,
    tool_urls: { default: {}, projects: {} }, notifications: { external_ingest: true, inbox_ready: true }, web_integration: { enabled: false },
    ...over,
  };
}
