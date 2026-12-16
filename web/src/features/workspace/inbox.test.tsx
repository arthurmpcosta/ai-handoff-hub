import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, res } from '../../test/fake';
import type { InboxFile, InboxListing, Workspace as Ws } from '../../api/types';

const SHA = 'a'.repeat(64);
const file = (over: Partial<InboxFile> = {}): InboxFile => ({
  file: 'retorno-uiux.md', bytes: 2048, sha256: SHA, ok: true, stage: 'uiux', to: 'implementacao', decisions: [], errors: [], warnings: [], ...over,
});

interface World { ws: Ws; listing: () => InboxListing | Response | unknown; ingest: () => unknown }

function setup(over: Partial<World> = {}) {
  const world: World = {
    ws: makeWs({ stageId: 'uiux' }),
    listing: () => ({ project: 'demo', context: { task: 'T-001', stage: 'uiux' }, files: [file()] }),
    ingest: () => ({ ok: true }),
    ...over,
  };
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => world.ws)
    .on('GET', '/api/projects/demo/inbox', () => world.listing())
    .on('POST', '/api/projects/demo/inbox/ingest', () => world.ingest())
    .on('POST', '/api/projects/demo/pack', () => makePack({ text: 'PACOTE' }))
    .on('GET', '/api/projects/demo/decisions', { decisions: [] })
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
const panel = async () => within(await screen.findByRole('region', { name: 'Inbox' }));
const ingestBtn = async () => (await panel()).findByRole('button', { name: /Ingerir handoff retorno-uiux\.md/ });
const nextWs = () => makeWs({ stageId: 'implementacao', last_handoff: { file: '004-uiux-chatgpt.md', seq: 4, stage: 'uiux', tool: 'chatgpt', mtime: '2030-01-01T00:00:00.000Z', bytes: 5, legacy: false } });

beforeEach(() => FakeEventSource.reset());

describe('Inbox — consulta e estados', () => {
  it('Inbox vazia é distinta de falha de consulta', async () => {
    setup({ listing: () => ({ project: 'demo', context: { task: 'T-001', stage: 'uiux' }, files: [] }) });
    renderWs();
    expect(await (await panel()).findByText(/Inbox vazia/)).toBeInTheDocument();
  });

  it('falha de consulta não vira "vazia" e não habilita ingestão', async () => {
    setup({ listing: () => res(500, { error: { code: 'boom', message: 'falhou feio' } }) });
    renderWs();
    const p = await panel();
    expect(await p.findByText(/Não foi possível consultar a Inbox/)).toBeInTheDocument();
    expect(p.queryByText(/Inbox vazia/)).toBeNull();
    expect(p.queryByRole('button', { name: /Ingerir handoff/ })).toBeNull();
  });

  it('arquivo válido mostra destino e ingestão só por clique; nada é ingerido sozinho', async () => {
    const { server } = setup();
    renderWs();
    const btn = await ingestBtn();
    await waitFor(() => expect(btn).toBeEnabled());
    expect(server.count('POST', '/api/projects/demo/inbox/ingest')).toBe(0);
    expect((await panel()).getByText(/UI\/UX → Implementação/)).toBeInTheDocument();
  });

  it('arquivo inválido/grande: erros em texto, sem botão de ingestão; avisos não bloqueiam', async () => {
    setup({ listing: () => ({ project: 'demo', context: { task: 'T-001', stage: 'uiux' }, files: [
      file({ file: 'grande.md', ok: false, sha256: null, bytes: 9 * 1024 * 1024, errors: [{ code: 'inbox_too_large', message: 'Arquivo maior que 6 MB; não foi lido.' }] }),
      file({ file: 'ok.md', warnings: [{ code: 'w', message: 'seção extra' }] }),
    ] }) });
    renderWs();
    const p = await panel();
    expect(await p.findByText(/maior que 6 MB/)).toBeInTheDocument();
    expect(p.queryByRole('button', { name: /Ingerir handoff grande\.md/ })).toBeNull();
    expect(p.getByText(/Aviso: seção extra/)).toBeInTheDocument();
    await waitFor(() => expect(p.getByRole('button', { name: /Ingerir handoff ok\.md/ })).toBeEnabled());
  });
});

describe('Inbox — ingestão', () => {
  it('clique único envia nome+hash+contexto e aplica o workspace devolvido', async () => {
    const { world, server } = setup();
    world.ingest = () => { world.ws = nextWs(); return { ok: true, file: '004-uiux-chatgpt.md', stage: 'uiux', to: 'implementacao', decisions: [], warnings: [], workspace: world.ws, inbox: { file: 'retorno-uiux.md', archived: true, archived_as: 'x.md' } }; };
    renderWs();
    const btn = await ingestBtn();
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.dblClick(btn);
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/inbox/ingest')).toBe(1));
    expect(server.last('POST', '/api/projects/demo/inbox/ingest')!.body).toEqual({ file: 'retorno-uiux.md', sha256: SHA, expect: { task: 'T-001', stage: 'uiux' } });
    expect(await (await panel()).findByText(/Handoff salvo/)).toBeInTheDocument();
  });

  it('409 (arquivo mudou): conflito sem retry automático', async () => {
    const { world, server } = setup();
    world.ingest = () => res(409, { error: { code: 'inbox_changed', message: 'O arquivo mudou desde a validação.' } });
    renderWs();
    const btn = await ingestBtn();
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    expect(await (await panel()).findByText(/O arquivo mudou desde a validação/)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    expect(server.count('POST', '/api/projects/demo/inbox/ingest')).toBe(1);
  });

  it('falha de rede: resultado desconhecido, reconsulta e nenhum retry automático', async () => {
    const { world, server } = setup();
    world.ingest = () => { throw new TypeError('Failed to fetch'); };
    renderWs();
    const btn = await ingestBtn();
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    expect(await (await panel()).findByText(/não dá para saber se o handoff foi salvo/)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    expect(server.count('POST', '/api/projects/demo/inbox/ingest')).toBe(1);
    expect(server.count('GET', '/api/projects/demo/inbox')).toBeGreaterThan(1);
  });

  it('arquivamento falho (D-167): handoff salvo é informado e a reingestão não é oferecida', async () => {
    const { world } = setup();
    world.ingest = () => {
      world.ws = nextWs();
      world.listing = () => ({ project: 'demo', context: { task: 'T-001', stage: 'implementacao' }, files: [file({ ok: false, errors: [{ code: 'already_ingested', message: 'Conteúdo já ingerido.' }] })] });
      return { ok: true, file: '004', stage: 'uiux', to: 'implementacao', decisions: [], warnings: [], workspace: world.ws, inbox: { file: 'retorno-uiux.md', archived: false, archived_as: null, archive_error: { code: 'EPERM', message: 'O handoff foi gravado, mas o arquivo não pôde ser movido.' } } };
    };
    renderWs();
    const btn = await ingestBtn();
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    const p = await panel();
    expect(await p.findByText(/Handoff salvo, arquivo não movido/)).toBeInTheDocument();
    await waitFor(() => expect(p.queryByRole('button', { name: /Ingerir handoff/ })).toBeNull());
  });
});

describe('Inbox — reconciliação externa (D-165/D-166)', () => {
  it('novo handoff por fora na mesma etapa invalida o pacote copiado, sem tocar no clipboard', async () => {
    const { world } = setup();
    const writeText = installClipboard();
    renderWs();
    await userEvent.click(await screen.findByRole('button', { name: /^Copiar pacote/ }));
    expect(await screen.findByText(/Cole o HANDOFF aqui/)).toBeInTheDocument();
    const calls = writeText.mock.calls.length;
    world.ws = makeWs({ stageId: 'uiux', last_handoff: { file: '004-outro.md', seq: 4, stage: 'uiux', tool: 'chatgpt', mtime: '2031-01-01T00:00:00.000Z', bytes: 5, legacy: false } });
    act(() => FakeEventSource.current.emit('ingested', { source: 'cli' }));
    await waitFor(() => expect(screen.queryByText(/Cole o HANDOFF aqui/)).toBeNull());
    expect(await screen.findByRole('button', { name: /^Copiar pacote/ })).toBeInTheDocument();
    expect(writeText.mock.calls.length).toBe(calls);
  });

  it('SSE de inbox reconsulta a listagem (nova passagem por fora)', async () => {
    const { server } = setup();
    renderWs();
    await ingestBtn();
    const before = server.count('GET', '/api/projects/demo/inbox');
    act(() => FakeEventSource.current.emit('changed', { kinds: ['inbox'] }));
    await waitFor(() => expect(server.count('GET', '/api/projects/demo/inbox')).toBeGreaterThan(before));
  });
});
