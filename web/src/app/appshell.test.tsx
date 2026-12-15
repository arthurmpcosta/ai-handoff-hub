import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from './AppShell';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, res } from '../test/fake';

const P = (slug: string, name: string) => ({ slug, name, path: `/w/${slug}`, available: true, last_access: new Date().toISOString(), active_task: null });

function setup(url = '/') {
  window.history.replaceState({}, '', url);
  const server = new FakeServer()
    .on('GET', '/api/projects', { projects: [P('alpha', 'Alpha'), P('demo', 'Demo')], last: 'demo' })
    .on('GET', '/api/projects/demo/workspace', () => makeWs({ stageId: 'uiux' }))
    .on('GET', '/api/projects/ghost/workspace', () => res(404, { error: { code: 'project_not_found', message: 'Projeto "ghost" não encontrado.' } }))
    .on('POST', '/api/projects/demo/pack', () => makePack())
    .on('GET', '/api/projects/demo/tasks', { tasks: [], active: null })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  installClipboard();
  render(<AppShell />);
  return server;
}

beforeEach(() => { FakeEventSource.reset(); });

describe('AppShell — Picker, ?project= e QuickSwitcher', () => {
  it('raiz mostra o Picker com o último projeto pré-selecionado; Enter abre', async () => {
    setup('/');
    await screen.findByRole('list', { name: 'Projetos recentes' });
    await waitFor(() => expect(screen.getByRole('button', { name: /^Demo/ })).toHaveAttribute('aria-current', 'true'));
    screen.getByRole('button', { name: /^Demo/ }).focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('region', { name: 'Ação da etapa' })).toBeInTheDocument();
    expect(window.location.search).toBe('?project=demo');
  });

  it('?project=<slug> abre direto o Workspace, sem passar pelo Picker', async () => {
    const server = setup('/?project=demo');
    expect(await screen.findByRole('region', { name: 'Ação da etapa' })).toBeInTheDocument();
    expect(server.count('GET', '/api/projects')).toBe(0);
  });

  it('projeto inexistente volta ao Picker com erro', async () => {
    setup('/?project=ghost');
    expect(await screen.findByText('Não foi possível abrir o projeto')).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Projetos recentes' })).toBeInTheDocument();
  });

  it('Ctrl+K abre o seletor; Esc fecha', async () => {
    setup('/?project=demo');
    await screen.findByRole('region', { name: 'Ação da etapa' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
