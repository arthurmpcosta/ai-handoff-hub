import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, res } from '../../test/fake';
import type { DropzoneMeta, DropzoneStatusResult } from '../../api/types';

const PATH = '/home/u/.ai-hub/dropzone/demo.md';
const meta = (o: Partial<DropzoneMeta> = {}): DropzoneMeta => ({ project_path: '/w/demo', task: 'T-001', stage: 'uiux', profile: 'default', excluded_count: 0, include_diff: false, saved_at: '2026-01-02T10:00:00Z', bytes: 10, sha256: 'a'.repeat(64), ...o });
const status = (o: Partial<DropzoneStatusResult> = {}): DropzoneStatusResult => ({ path: PATH, exists: true, bytes: 10, meta: meta(), modified_externally: false, stale: false, current: { task: 'T-001', stage: 'uiux' }, ...o });

function setup(initial: DropzoneStatusResult | null, opts: { saveFails?: boolean } = {}) {
  const world = { ws: makeWs({ stageId: 'uiux' }), dz: initial as DropzoneStatusResult | null, dzFail: false };
  world.ws.project = { slug: 'demo', name: 'demo', path: '/w/demo' };
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => world.ws)
    .on('GET', '/api/projects/demo/dropzone', () => (world.dzFail ? res(500, { error: { code: 'x', message: 'falhou' } }) : world.dz ?? status({ exists: false, bytes: null, meta: null })))
    .on('POST', '/api/projects/demo/pack', () => makePack({ tokens: 1500, text: 'GRANDE' }))
    .on('POST', '/api/projects/demo/dropzone', () => {
      if (opts.saveFails) return res(500, { error: { code: 'dropzone_failed', message: 'disco cheio' } });
      world.dz = status({ meta: meta({ sha256: 'b'.repeat(64) }) });
      return res(201, { project: 'demo', task: 'T-001', path: PATH, name: 'demo.md', bytes: 10, prompt: 'PROMPT', tokens: { full: 1500, prompt: 50 }, stage: 'uiux', meta: world.dz.meta });
    })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  const writeText = installClipboard();
  render(
    <ToastProvider>
      <Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} />
    </ToastProvider>,
  );
  return { world, server, writeText };
}
const region = () => screen.findByRole('region', { name: 'Dropzone' });
const sse = () => act(() => FakeEventSource.current.emit('dropzone', {}));

beforeEach(() => FakeEventSource.reset());

describe('DropzoneStatus — estado persistente vindo do servidor (D-107)', () => {
  it('sem arquivo não há indicador', async () => {
    const { server } = setup(status({ exists: false, bytes: null, meta: null }));
    await screen.findByRole('button', { name: 'Salvar na Dropzone' });
    await waitFor(() => expect(server.count('GET', '/api/projects/demo/dropzone')).toBeGreaterThan(0));
    expect(screen.queryByRole('region', { name: 'Dropzone' })).not.toBeInTheDocument();
  });

  it('após F5 (montagem nova) o arquivo verificado aparece com tarefa, etapa e integridade, sem prompt restaurado', async () => {
    const { writeText } = setup(status());
    const r = within(await region());
    expect(await r.findByText('Arquivo da etapa atual')).toBeInTheDocument();
    expect(r.getByText('T-001 · UI/UX')).toBeInTheDocument();
    expect(r.getByText('Integridade verificada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Copiar só o prompt/ })).not.toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('arquivo de outra tarefa/etapa é "outro contexto"', async () => {
    setup(status({ stale: true, meta: meta({ task: 'T-009', stage: 'previa' }) }));
    const r = within(await region());
    expect(await r.findByText('Arquivo de outro contexto')).toBeInTheDocument();
    expect(r.getByText(/Gravado para T-009 · Prévia/)).toBeInTheDocument();
  });

  it('modificado externamente não afirma origem', async () => {
    setup(status({ modified_externally: true, meta: null }));
    const r = within(await region());
    expect(await r.findByText('Dropzone modificada externamente')).toBeInTheDocument();
    expect(r.getByText(/origem não pode ser confirmada/)).toBeInTheDocument();
  });

  it('arquivo legado (sem metadados) é identificado como tal', async () => {
    setup(status({ meta: null }));
    expect(await within(await region()).findByText('Arquivo sem metadados')).toBeInTheDocument();
  });

  it('falha ao verificar mostra aviso com retry', async () => {
    const { world } = setup(null);
    world.dzFail = true;
    sse();
    expect(await screen.findByText('Não foi possível verificar a Dropzone')).toBeInTheDocument();
  });

  it('gravação pelo Hub atualiza o indicador a partir do servidor e mantém o prompt local', async () => {
    setup(status({ exists: false, bytes: null, meta: null }));
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar na Dropzone' }));
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    expect(await within(await region()).findByText('Integridade verificada')).toBeInTheDocument();
    sse(); // eco do próprio SSE: mesmo hash, não invalida
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.getByRole('button', { name: /^Copiar só o prompt/ })).toBeInTheDocument();
  });

  it('gravação externa com hash diferente invalida o prompt, sem mexer no clipboard', async () => {
    const { world, writeText } = setup(status({ exists: false, bytes: null, meta: null }));
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar na Dropzone' }));
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    world.dz = status({ meta: meta({ task: 'T-009', stage: 'previa', sha256: 'c'.repeat(64) }), stale: true });
    sse();
    expect(await screen.findByText('A Dropzone foi alterada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Copiar só o prompt/ })).not.toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('falha de gravação não finge sucesso', async () => {
    setup(null, { saveFails: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar na Dropzone' }));
    expect(await screen.findByText('Falha ao gravar na Dropzone')).toBeInTheDocument();
  });

  it('detalhes mostram o caminho real e só copiam por gesto', async () => {
    const { writeText } = setup(status());
    const r = within(await region());
    await userEvent.click(await r.findByRole('button', { name: 'Ver detalhes' }));
    expect(screen.getByTestId('dz-path')).toHaveTextContent(PATH);
    expect(writeText).not.toHaveBeenCalled();
    await userEvent.click(r.getByRole('button', { name: 'Copiar caminho' }));
    expect(writeText).toHaveBeenCalledWith(PATH);
  });
});
