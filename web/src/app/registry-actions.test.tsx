import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from './AppShell';
import { FakeEventSource, FakeServer, installClipboard, res } from '../test/fake';

const P = (slug: string, name: string, extra: object = {}) => ({ slug, name, path: `/w/${slug}`, available: true, last_access: new Date().toISOString(), active_task: null, ...extra });

function setup(initial: any[]) {
  window.history.replaceState({}, '', '/');
  const world = { projects: initial, removeFails: false, pruneResult: null as any };
  const server = new FakeServer()
    .on('GET', '/api/projects', () => ({ projects: world.projects, last: world.projects[0]?.slug ?? null }))
    .on('DELETE', /^\/api\/projects\/[^/]+$/, ({ match }) => {
      if (world.removeFails) return res(500, { error: { code: 'registry_failed', message: 'registro travado' } });
      const slug = match[0].split('/').pop();
      world.projects = world.projects.filter((p) => p.slug !== slug);
      return { removed: slug, files_preserved: true };
    })
    .on('POST', '/api/projects/prune', ({ body }) => {
      if (body?.dry_run) return { dry_run: true, candidates: world.projects.filter((p) => p.prune_candidate).map(({ slug, name, path }) => ({ slug, name, path })) };
      const gone = world.projects.filter((p) => body.slugs.includes(p.slug));
      world.projects = world.projects.filter((p) => !body.slugs.includes(p.slug));
      return { dry_run: false, removed: gone, skipped: [], still_candidates: [] };
    })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  installClipboard();
  render(<AppShell />);
  return { world, server };
}
beforeEach(() => FakeEventSource.reset());

describe('Picker — remover da lista e limpar indisponíveis (D-086/D-090/D-109)', () => {
  it('lista semântica: nenhum botão dentro de role=option e menu de ações por linha', async () => {
    setup([P('alpha', 'Alpha'), P('beta', 'Beta')]);
    const list = await screen.findByRole('list', { name: 'Projetos recentes' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Ações de Alpha' })).toBeInTheDocument();
  });

  it('remover: confirmação com foco em Cancelar, DELETE só após confirmar, lista recarregada do servidor', async () => {
    const { server } = setup([P('alpha', 'Alpha'), P('beta', 'Beta')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Ações de Alpha' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remover da lista' }));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText(/Nenhum arquivo, tarefa, decisão, handoff ou Dropzone será apagado/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(server.count('DELETE', '/api/projects/alpha')).toBe(0);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Remover da lista' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.last('DELETE', '/api/projects/alpha')?.body).toEqual({});
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
  });

  it('cancelar não remove nada', async () => {
    const { server } = setup([P('alpha', 'Alpha')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Ações de Alpha' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remover da lista' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(server.count('DELETE', '/api/projects/alpha')).toBe(0);
    expect(screen.getByText('Alpha')).toBeInTheDocument();
  });

  it('falha do servidor mantém o diálogo com o erro e o projeto na lista', async () => {
    const { world } = setup([P('alpha', 'Alpha')]);
    world.removeFails = true;
    await userEvent.click(await screen.findByRole('button', { name: 'Ações de Alpha' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remover da lista' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover da lista' }));
    expect(await screen.findByText('registro travado')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('remover o último projeto leva ao estado vazio', async () => {
    setup([P('alpha', 'Alpha')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Ações de Alpha' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remover da lista' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover da lista' }));
    expect(await screen.findByText('Nenhum projeto cadastrado')).toBeInTheDocument();
  });

  it('"Limpar indisponíveis" só aparece com candidatos do servidor e confirma exatamente os mostrados', async () => {
    const { server } = setup([P('alpha', 'Alpha'), P('gone', 'Gone', { available: false, unavailable_reason: 'missing', prune_candidate: true }), P('bad', 'Bad', { available: false, unavailable_reason: 'invalid', prune_candidate: false })]);
    const btn = await screen.findByRole('button', { name: 'Limpar indisponíveis (1)' });
    expect(screen.getByText('configuração inválida')).toBeInTheDocument();
    await userEvent.click(btn);
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText('Gone')).toBeInTheDocument();
    expect(within(dlg).queryByText('Bad')).not.toBeInTheDocument();
    expect(server.calls.filter((c) => c.path === '/api/projects/prune' && !c.body?.dry_run)).toHaveLength(0);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Remover 1 da lista' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.last('POST', '/api/projects/prune')?.body).toEqual({ slugs: ['gone'] });
    expect(screen.getByText(/1 entrada\(s\) removida\(s\)/)).toBeInTheDocument();
  });

  it('sem candidatos não há botão de limpeza', async () => {
    setup([P('alpha', 'Alpha'), P('bad', 'Bad', { available: false, unavailable_reason: 'invalid' })]);
    await screen.findByText('Alpha');
    expect(screen.queryByRole('button', { name: /Limpar indisponíveis/ })).not.toBeInTheDocument();
  });
});
