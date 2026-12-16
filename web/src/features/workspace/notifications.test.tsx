import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeSettings, makeWs } from '../../test/fake';
import { LocalOps, notifyTag, reconcile, type Baseline, type Facts } from '../../lib/notifyDetect';
import type { InboxFile, InboxListing, SettingsDoc, Workspace as Ws } from '../../api/types';

/* ----------------------------- função pura ----------------------------- */

const facts = (o: Partial<Facts> = {}): Facts => ({ slug: 'demo', taskId: 'T-001', handoffId: 'h1', inbox: { ctx: 'c1', valid: [] }, ...o });

describe('reconcile (puro)', () => {
  it('sem base só estabelece a linha de base', () => {
    const r = reconcile(null, facts({ inbox: { ctx: 'c1', valid: [{ file: 'a.md', sha256: 's' }] } }));
    expect(r.handoff).toBeNull();
    expect(r.inbox).toEqual([]);
    expect(r.base.inboxKeys.size).toBe(1);
  });
  it('projeto ou tarefa diferentes recomeçam a base sem eventos', () => {
    const base = reconcile(null, facts()).base;
    expect(reconcile(base, facts({ taskId: 'T-002', handoffId: 'x' })).handoff).toBeNull();
    expect(reconcile(base, facts({ slug: 'outro', handoffId: 'x' })).handoff).toBeNull();
  });
  it('novo handoff na mesma tarefa gera evento, inclusive mesma etapa e conclusão', () => {
    const base = reconcile(null, facts()).base;
    expect(reconcile(base, facts({ handoffId: 'h2' })).handoff).toBe('h2');
    expect(reconcile(base, facts()).handoff).toBeNull();
  });
  it('inbox: só arquivos válidos novos; inválido→válido é detectado; consulta repetida não repete', () => {
    let base: Baseline = reconcile(null, facts()).base;
    const v = { ctx: 'c1', valid: [{ file: 'a.md', sha256: 's' }] };
    const r1 = reconcile(base, facts({ inbox: v }));
    expect(r1.inbox).toEqual(['a.md|s']);
    base = r1.base;
    expect(reconcile(base, facts({ inbox: v })).inbox).toEqual([]);
  });
  it('inbox não confiável preserva a base; mudança de contexto não vira "novo"', () => {
    const base = reconcile(null, facts({ inbox: { ctx: 'c1', valid: [{ file: 'a.md', sha256: 's' }] } })).base;
    const r = reconcile(base, facts({ inbox: null }));
    expect(r.inbox).toEqual([]);
    expect(r.base.inboxKeys.has('a.md|s')).toBe(true);
    const r2 = reconcile(base, facts({ inbox: { ctx: 'c2', valid: [{ file: 'a.md', sha256: 's' }, { file: 'b.md', sha256: 't' }] } }));
    expect(r2.inbox).toEqual([]);
  });
  it('tags são estáveis por projeto, categoria e identidade', () => {
    expect(notifyTag('demo', 'inbox_ready', 'a|s')).toBe('aihub:demo:inbox_ready:a|s');
  });
});

describe('LocalOps', () => {
  it('suprime só o eco confirmado e libera o handoff externo distinto', () => {
    const l = new LocalOps();
    const out: string[][] = [];
    l.setRelease((ids) => out.push(ids));
    l.begin();
    l.defer('ext'); l.defer('mine');
    l.confirm('mine');
    l.end('ok');
    expect(out).toEqual([['ext']]);
  });
  it('resultado desconhecido descarta os adiados', () => {
    const l = new LocalOps();
    const out: string[][] = [];
    l.setRelease((ids) => out.push(ids));
    l.begin(); l.defer('x'); l.end('unknown');
    expect(out).toEqual([]);
  });
});

/* ----------------------------- integração (Workspace) ----------------------------- */

const SHA = 'a'.repeat(64);
const file = (over: Partial<InboxFile> = {}): InboxFile => ({
  file: 'retorno.md', bytes: 100, sha256: SHA, ok: true, stage: 'uiux', to: 'implementacao', decisions: [], errors: [], warnings: [], ...over,
});
const handoff = (n: number) => ({ file: `00${n}-x.md`, seq: n, stage: 'uiux', tool: 'chatgpt', mtime: `2030-01-0${n}T00:00:00.000Z`, bytes: 5, legacy: false } as Ws['last_handoff']);

const notes: { title: string; opts: any; onclick?: () => void }[] = [];
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  onclick: (() => void) | null = null;
  constructor(public title: string, public opts: any) { notes.push(this as any); }
  close() {}
  static requestPermission = vi.fn();
}

function setView(visible: boolean) {
  Object.defineProperty(document, 'visibilityState', { value: visible ? 'visible' : 'hidden', configurable: true });
  document.hasFocus = () => visible;
}

interface World { ws: Ws; files: InboxFile[]; settings: SettingsDoc; ingest?: () => Promise<unknown> | unknown }
function setup(over: Partial<World> = {}) {
  const world: World = { ws: makeWs({ stageId: 'uiux', last_handoff: handoff(1) }), files: [], settings: makeSettings(), ...over };
  const listing = (): InboxListing => ({ project: 'demo', context: { task: world.ws.task?.id ?? null, stage: world.ws.stage?.id ?? null }, files: world.files });
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => world.ws)
    .on('GET', '/api/projects/demo/inbox', () => listing())
    .on('POST', '/api/projects/demo/inbox/ingest', () => world.ingest?.() ?? { ok: true })
    .on('POST', '/api/projects/demo/pack', () => makePack({ text: 'PACOTE' }))
    .on('GET', '/api/settings', () => world.settings)
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  installClipboard();
  return { world, server };
}

const renderWs = () => render(
  <ToastProvider>
    <Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} />
  </ToastProvider>,
);

const hello = () => act(async () => { FakeEventSource.current.emit('hello'); await new Promise((r) => setTimeout(r, 20)); });
const changed = async (kinds: string[]) => { await act(async () => { FakeEventSource.current.emit('changed', { kinds }); await new Promise((r) => setTimeout(r, 450)); }); };
async function boot() {
  const r = renderWs();
  await screen.findByRole('region', { name: 'Inbox' });
  await hello();
  await act(async () => { await new Promise((x) => setTimeout(x, 300)); });
  return r;
}

beforeEach(() => {
  notes.length = 0;
  FakeNotification.permission = 'granted';
  (globalThis as any).Notification = FakeNotification;
  document.title = 'AI Handoff Hub';
  setView(false);
});
afterEach(() => { setView(true); delete (globalThis as any).Notification; });

describe('Notificações — deltas reconciliados', () => {
  it('primeira carga não notifica; handoff externo notifica uma vez e conta no título', async () => {
    const { world } = setup();
    await boot();
    expect(notes).toHaveLength(0);
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) });
    await changed(['handoffs']);
    await waitFor(() => expect(notes).toHaveLength(1));
    expect(notes[0].opts.tag).toBe('aihub:demo:external_ingest:002-x.md|2030-01-02T00:00:00.000Z');
    expect(notes[0].opts.body).toContain('Handoff recebido externamente.');
    expect(notes[0].opts.body).toContain('Próxima etapa: Implementação');
    expect(document.title).toBe('(1) AI Handoff Hub');
    await changed(['handoffs']); // mesmo handoff, novo SSE
    expect(notes).toHaveLength(1);
  });

  it('checkpoint/estado sem novo handoff não notifica', async () => {
    const { world } = setup();
    await boot();
    world.ws = { ...world.ws, git: { ...world.ws.git, changed_files: 3 } };
    await changed(['state']);
    expect(notes).toHaveLength(0);
  });

  it('categoria desabilitada, permissão negada e aba em uso impedem a emissão', async () => {
    const { world } = setup({ settings: makeSettings({ notifications: { external_ingest: false, inbox_ready: true } }) });
    await boot();
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) });
    await changed(['handoffs']);
    expect(notes).toHaveLength(0);
    FakeNotification.permission = 'denied';
    world.files = [file()];
    await changed(['inbox']);
    expect(notes).toHaveLength(0);
    FakeNotification.permission = 'granted';
    setView(true);
    world.files = [file(), file({ file: 'outro.md', sha256: 'b'.repeat(64) })];
    await changed(['inbox']);
    expect(notes).toHaveLength(0);
    expect(document.title).toBe('AI Handoff Hub');
  });

  it('Inbox: novo arquivo válido notifica; inválido não; inválido→válido notifica; consulta repetida não duplica', async () => {
    const { world } = setup();
    await boot();
    world.files = [file({ ok: false, errors: [{ code: 'x', message: 'ruim' } as any] })];
    await changed(['inbox']);
    expect(notes).toHaveLength(0);
    world.files = [file()];
    await changed(['inbox']);
    await waitFor(() => expect(notes).toHaveLength(1));
    expect(notes[0].opts.tag).toBe(`aihub:demo:inbox_ready:retorno.md|${SHA}`);
    expect(notes[0].opts.body).toContain('Novo handoff disponível.');
    await changed(['inbox']);
    expect(notes).toHaveLength(1);
  });

  it('reconexão SSE não notifica mudanças acumuladas', async () => {
    const { world } = setup();
    await boot();
    const es = FakeEventSource.current;
    await act(async () => { es.fail(); });
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) });
    world.files = [file()];
    await hello();
    await act(async () => { await new Promise((x) => setTimeout(x, 500)); });
    expect(notes).toHaveLength(0);
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(3) });
    await changed(['handoffs']); // depois da nova base volta a notificar
    await waitFor(() => expect(notes).toHaveLength(1));
  });

  it('ingestão local pela Inbox não notifica, mesmo com o SSE chegando antes da resposta HTTP', async () => {
    const next = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) });
    let release: (v: unknown) => void = () => {};
    const { world } = setup({ files: [file()] });
    world.ingest = () => new Promise((r) => { release = r; });
    await boot();
    notes.length = 0;
    await userEvent.click(await screen.findByRole('button', { name: /Ingerir handoff retorno\.md/ }));
    world.ws = next; world.files = [];
    await changed(['handoffs', 'inbox']); // eco chega antes da resposta
    expect(notes).toHaveLength(0);
    await act(async () => { release({ ok: true, workspace: next, inbox: { file: 'retorno.md', archived: true, archived_as: 'p/retorno.md' } }); await new Promise((r) => setTimeout(r, 400)); });
    expect(notes).toHaveLength(0);
  });

  it('handoff externo distinto durante a operação local é notificado depois, sem ser atribuído à aba', async () => {
    const mine = makeWs({ stageId: 'implementacao', last_handoff: handoff(3) });
    let release: (v: unknown) => void = () => {};
    const { world } = setup({ files: [file()] });
    world.ingest = () => new Promise((r) => { release = r; });
    await boot();
    await userEvent.click(await screen.findByRole('button', { name: /Ingerir handoff retorno\.md/ }));
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) }); // outro processo grava primeiro
    await changed(['handoffs']);
    expect(notes).toHaveLength(0); // adiado
    world.ws = mine;
    await act(async () => { release({ ok: true, workspace: mine, inbox: { file: 'retorno.md', archived: true, archived_as: 'p/retorno.md' } }); await new Promise((r) => setTimeout(r, 400)); });
    await waitFor(() => expect(notes).toHaveLength(1));
    expect(notes[0].opts.tag).toContain('002-x.md');
  });

  it('o título é restaurado ao desmontar e o clique só foca a aba', async () => {
    const { world } = setup();
    const view = await boot();
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) });
    await changed(['handoffs']);
    await waitFor(() => expect(notes).toHaveLength(1));
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
    const before = (globalThis.fetch as any).mock.calls.length;
    (notes[0] as any).onclick();
    expect(focus).toHaveBeenCalled();
    expect((globalThis.fetch as any).mock.calls.length).toBe(before); // nada de ingestão/pipeline
    view.unmount();
    expect(document.title).toBe('AI Handoff Hub');
  });

  it('conteúdo da notificação não traz texto do handoff', async () => {
    const { world } = setup();
    await boot();
    world.ws = makeWs({ stageId: 'implementacao', last_handoff: handoff(2) });
    await changed(['handoffs']);
    await waitFor(() => expect(notes).toHaveLength(1));
    expect(Object.keys(notes[0].opts).sort()).toEqual(['body', 'tag']);
  });
});
