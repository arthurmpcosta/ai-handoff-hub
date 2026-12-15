import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { gitSummary } from './WorkspaceHeader';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, res } from '../../test/fake';

function setup(over: { git?: any; openIn?: any } = {}) {
  const ws = makeWs({ stageId: 'uiux' });
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => ws)
    .on('GET', '/api/projects/demo/dropzone', { path: '/d/demo.md', exists: false, bytes: null, meta: null, modified_externally: false, stale: false, current: null })
    .on('POST', '/api/projects/demo/pack', () => makePack())
    .on('GET', '/api/projects/demo/git', () => over.git ?? { available: true, branch: 'main', upstream: 'origin/main', ahead: 2, behind: 0, detached: false, total: 120, truncated: true, changes: Array.from({ length: 100 }, (_, i) => ({ path: `src/f${i}.ts`, code: ' M', secret_like: i === 0 })) })
    .on('POST', '/api/projects/demo/open-in', ({ body }) => over.openIn?.(body) ?? { ok: true, target: body.target })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  installClipboard();
  render(<ToastProvider><Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} /></ToastProvider>);
  return server;
}
beforeEach(() => FakeEventSource.reset());

describe('gitSummary (D-106)', () => {
  const g = (o: object) => ({ available: true, branch: 'main', ahead: 0, upstream: 'origin/main', changed_files: 0, ...o }) as any;
  it('nunca afirma "Sincronizado"', () => {
    expect(gitSummary(g({}))).toBe('git: main · Sem alterações');
    expect(gitSummary(g({ changed_files: 3 }))).toBe('git: main · 3 arquivo(s) alterado(s)');
    expect(gitSummary(g({ ahead: 2 }))).toBe('git: main · Sem alterações · 2 commit(s) a enviar');
    expect(gitSummary(g({ upstream: null, ahead: null }))).toBe('git: main · Sem alterações · Sem upstream');
    expect(gitSummary({ available: false } as any)).toBeNull();
  });
});

describe('Drawer Git e abrir em', () => {
  it('drawer mostra total real, amostra limitada, aviso de truncamento e segredo', async () => {
    const server = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Ver status do Git' }));
    const dlg = await screen.findByRole('dialog');
    expect((await within(dlg).findAllByText(/120/)).length).toBeGreaterThan(0);
    expect(server.count('GET', '/api/projects/demo/git')).toBe(1);
    expect(within(dlg).getByText(/f99\.ts/)).toBeInTheDocument();
    expect(within(dlg).getByText(/aparência de segredo/)).toBeInTheDocument();
  });

  it('git indisponível não quebra o drawer', async () => {
    setup({ git: { available: false, error: 'git_missing' } });
    await userEvent.click(await screen.findByRole('button', { name: 'Ver status do Git' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('Abrir pasta chama open-in com o alvo enumerado, sem caminho do cliente', async () => {
    const server = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Ações do projeto' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Abrir pasta' }));
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/open-in')).toBe(1));
    expect(server.last('POST', '/api/projects/demo/open-in')?.body).toEqual({ target: 'folder' });
  });

  it('editor indisponível mostra aviso acionável', async () => {
    setup({ openIn: () => res(422, { error: { code: 'tool_unavailable', message: 'VS Code não encontrado', details: { settings_path: '/home/u/.ai-hub/settings.json' } } }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Ações do projeto' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Abrir no VS Code' }));
    expect(await screen.findByText(/VS Code não encontrado/)).toBeInTheDocument();
  });
});
