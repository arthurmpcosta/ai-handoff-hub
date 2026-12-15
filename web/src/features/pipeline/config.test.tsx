import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigDrawer } from './ConfigDrawer';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeServer, res } from '../../test/fake';

const PIPE = { version: 1, stages: [{ id: 'impl', label: 'Implementação', tool: 'claude-code', role: 'r', template: 'templates/impl.md', required_sections: ['Feito'], context_profile: 'default', token_limit: null }] };
const PROFILES = { default: { include: ['src/**'], exclude: [], diff: true }, frontend: { include: ['web/**'], exclude: ['web/dist/**'], diff: false } };
const NO_USE = { tasks: [], pipeline: [], unreadable: [] };

function setup(over: { initialTab?: any; proposal?: any; onProfilesSaved?: any; extra?: (s: FakeServer) => void } = {}) {
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/pipeline', { pipeline: PIPE, profiles: PROFILES, contract: { version: 1, outdated: false } })
    .on('GET', '/api/projects/demo/profiles', { profiles: PROFILES, sha256: 'h1', usage: { default: NO_USE, frontend: NO_USE }, presets: [] })
    .on('PUT', '/api/projects/demo/profiles', ({ body }) => ({ profiles: body.profiles, sha256: 'h2', usage: {} }))
    .on('GET', '/api/projects/demo/templates', { templates: [{ stage_id: 'impl', label: 'Implementação', tool: 'claude-code', template: 'templates/impl.md', in_pipeline: true, exists: true, usage: { tasks: [], unreadable: [] } }], variables: [{ name: 'project', description: 'Projeto' }, { name: 'diff', description: 'Diff' }] })
    .on('GET', '/api/projects/demo/templates/impl', { stage_id: 'impl', label: 'Implementação', tool: 'claude-code', template: 'templates/impl.md', in_pipeline: true, exists: true, content: 'Olá {{project}}', sha256: 's1', warnings: [], variables: [] })
    .install();
  over.extra?.(server);
  const onClose = vi.fn();
  const onProfilesSaved = over.onProfilesSaved ?? vi.fn();
  render(<ToastProvider><ConfigDrawer slug="demo" initialTab={over.initialTab} proposal={over.proposal} onClose={onClose} onPipelineSaved={() => {}} onProfilesSaved={onProfilesSaved} tasks={[]} currentVersion={1} onRetryTasks={() => {}} /></ToastProvider>);
  return { server, onClose, onProfilesSaved };
}

describe('ConfigDrawer — abas', () => {
  it('tablist acessível, seta direita troca de aba e só a aba ativa é montada', async () => {
    const { server } = setup();
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Pipeline', 'Perfis', 'Templates']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(server.count('GET', '/api/projects/demo/profiles')).toBe(0);
    tabs[0].focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Perfis' })).toHaveAttribute('aria-selected', 'true');
    await screen.findByRole('button', { name: 'Salvar perfil' });
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Templates' })).toHaveAttribute('aria-selected', 'true');
  });

  it('rascunho sujo protege a troca de aba: "Continuar editando" mantém, "Descartar" troca', async () => {
    setup({ initialTab: 'profiles' });
    await screen.findByRole('button', { name: 'Salvar perfil' });
    await userEvent.type(screen.getAllByRole('textbox', { name: /Incluir: padrão 1/ })[0], '/x');
    await userEvent.click(screen.getByRole('tab', { name: 'Templates' }));
    expect(await screen.findByRole('button', { name: 'Continuar editando' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(screen.getByRole('tab', { name: 'Perfis' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: 'Templates' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar e continuar' }));
    expect(screen.getByRole('tab', { name: 'Templates' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Perfis', () => {
  it('salva com base_sha256, avisa o Workspace e não toca a chave', async () => {
    const { server, onProfilesSaved } = setup({ initialTab: 'profiles' });
    await screen.findByRole('button', { name: 'Salvar perfil' });
    await userEvent.click(screen.getAllByRole('button', { name: '+ Adicionar padrão' })[1]);
    await userEvent.type(screen.getByRole('textbox', { name: /Excluir: padrão 1/ }), 'web/package-lock.json');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }));
    await waitFor(() => expect(server.last('PUT', '/api/projects/demo/profiles')).toBeTruthy());
    const body = server.last('PUT', '/api/projects/demo/profiles')!.body;
    expect(body.base_sha256).toBe('h1');
    expect(body.profiles.default.exclude).toEqual(['web/package-lock.json']);
    expect(Object.keys(body.profiles)).toEqual(['default', 'frontend']);
    await waitFor(() => expect(onProfilesSaved).toHaveBeenCalledWith(expect.objectContaining({ profile: 'default' })));
  });

  it('proposta do Raio-X entra como rascunho e nada é gravado sem salvar', async () => {
    const { server } = setup({ initialTab: 'profiles', proposal: { profile: 'default', diffOff: true, items: [{ path: 'web/package-lock.json', pattern: 'web/package-lock.json' }, { path: 'a/*.js', pattern: null }] } });
    await screen.findByText(/Proposta do Raio-X/);
    expect(screen.getByDisplayValue('web/package-lock.json')).toBeInTheDocument();
    expect(server.count('PUT', '/api/projects/demo/profiles')).toBe(0);
  });

  it('422 de padrão inválido aparece inline e preserva o rascunho', async () => {
    setup({ initialTab: 'profiles', extra: (s) => s.on('PUT', '/api/projects/demo/profiles', () => res(422, { error: { code: 'bad_profile_def', message: 'x', details: { problems: [{ key: 'default', field: 'exclude', index: 0, pattern: '../x', message: 'Padrão não pode sair da raiz.' }] } } })) });
    await screen.findByRole('button', { name: 'Salvar perfil' });
    await userEvent.click(screen.getAllByRole('button', { name: '+ Adicionar padrão' })[1]);
    await userEvent.type(screen.getByRole('textbox', { name: /Excluir: padrão 1/ }), '../x');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }));
    expect(await screen.findByText('Padrão não pode sair da raiz.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('../x')).toBeInTheDocument();
  });
});

describe('Templates', () => {
  it('insere variável no cursor e salva com base_sha256; avisos aparecem', async () => {
    const { server } = setup({
      initialTab: 'templates',
      extra: (s) => s.on('PUT', '/api/projects/demo/templates/impl', ({ body }) => ({ stage_id: 'impl', label: 'Implementação', tool: 'claude-code', template: 'templates/impl.md', in_pipeline: true, exists: true, content: body.content, sha256: 's2', warnings: [{ code: 'unknown_variable', variable: 'zzz', message: 'Variável desconhecida zzz' }], variables: [], saved: true })),
    });
    const ta = await screen.findByRole('textbox', { name: 'Conteúdo do template' });
    await userEvent.click(ta);
    await userEvent.keyboard('{Control>}{End}{/Control}');
    await userEvent.click(await screen.findByRole('button', { name: /Variáveis disponíveis/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Inserir {{diff}} no cursor' }));
    expect((ta as HTMLTextAreaElement).value).toContain('{{diff}}');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar template' }));
    expect(await screen.findByText('Salvo com avisos')).toBeInTheDocument();
    expect(server.last('PUT', '/api/projects/demo/templates/impl')!.body.base_sha256).toBe('s1');
  });

  it('409 mostra a versão do disco e NÃO repete o PUT sozinho', async () => {
    const { server } = setup({
      initialTab: 'templates',
      extra: (s) => s.on('PUT', '/api/projects/demo/templates/impl', () => res(409, { error: { code: 'template_conflict', message: 'mudou', details: { content: 'DISCO', sha256: 's9', exists: true } } })),
    });
    const ta = await screen.findByRole('textbox', { name: 'Conteúdo do template' });
    await userEvent.type(ta, ' mais');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar template' }));
    expect(await screen.findByText('A versão deste template mudou no disco')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 300));
    expect(server.count('PUT', '/api/projects/demo/templates/impl')).toBe(1);
    expect((ta as HTMLTextAreaElement).value).toContain('mais'); // rascunho preservado
  });
});
