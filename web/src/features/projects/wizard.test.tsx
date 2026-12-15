import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectWizard } from './ProjectWizard';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeServer, installClipboard, res } from '../../test/fake';

const PRESET = { version: 1, stages: [{ id: 'previa', label: 'Prévia', tool: 'gemini', role: '', template: 't/previa.md', required_sections: ['Resumo'], context_profile: 'default', token_limit: null }] };

function setup(opts: { validate?: () => unknown; create?: () => unknown } = {}) {
  const server = new FakeServer()
    .on('GET', '/api/presets', { presets: [{ name: 'padrao', source: 'builtin', stages: 1 }] })
    .on('GET', '/api/presets/padrao', { name: 'padrao', pipeline: PRESET })
    .on('GET', '/api/projects', { projects: [], last: null })
    .on('POST', '/api/projects/validate', opts.validate ?? { ok: true, errors: [], already_initialized: false, suggested: { name: 'Meu App', slug: 'meu-app' } })
    .on('POST', '/api/projects', opts.create ?? { project: { slug: 'meu-app', name: 'Meu App' }, created: ['a', 'b'], claude_md: 'skipped', contract: 'CONTRATO-RESPOSTA' })
    .install();
  const writeText = installClipboard();
  const onDone = vi.fn();
  const onCancel = vi.fn();
  render(<ToastProvider><ProjectWizard onCancel={onCancel} onDone={onDone} /></ToastProvider>);
  return { server, writeText, onDone, onCancel };
}
const next = () => userEvent.click(screen.getByRole('button', { name: 'Continuar' }));

describe('ProjectWizard', () => {
  it('4 passos; CLAUDE.md desmarcado por padrão; criar envia claude_md=false; "Copiar CONTRACT.md" copia o contrato retornado', async () => {
    const { server, writeText, onDone } = setup();
    expect(screen.getByText(/Passo 1\/4/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Caminho da pasta'), '/work/meu-app');
    await next();
    expect(await screen.findByText(/Passo 2\/4/)).toBeInTheDocument();
    await next();
    expect(await screen.findByText(/Passo 3\/4/)).toBeInTheDocument();
    const box = screen.getByRole('checkbox', { name: /Autorizo adicionar o trecho do Hub ao CLAUDE.md/ });
    expect(box).not.toBeChecked();
    await next();
    expect(await screen.findByText(/Passo 4\/4/)).toBeInTheDocument();
    expect(screen.getByText('Não será alterado')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Criar projeto' }));
    await screen.findByRole('button', { name: 'Copiar CONTRACT.md' });
    const body = server.last('POST', '/api/projects')!.body;
    expect(body).toMatchObject({ path: '/work/meu-app', name: 'Meu App', slug: 'meu-app', claude_md: false });
    expect(writeText).not.toHaveBeenCalled(); // criar nunca copia sozinho
    await userEvent.click(screen.getByRole('button', { name: 'Copiar CONTRACT.md' }));
    expect(writeText).toHaveBeenCalledWith('CONTRATO-RESPOSTA');
    await userEvent.click(screen.getByRole('button', { name: 'Ir ao Workspace' }));
    expect(onDone).toHaveBeenCalledWith('meu-app');
  });

  it('marcar CLAUDE.md envia claude_md=true', async () => {
    const { server } = setup();
    await userEvent.type(screen.getByLabelText('Caminho da pasta'), '/w');
    await next(); await screen.findByText(/Passo 2/);
    await next(); await screen.findByText(/Passo 3/);
    await userEvent.click(screen.getByRole('checkbox', { name: /Autorizo/ }));
    await next(); await screen.findByText(/Passo 4/);
    await userEvent.click(screen.getByRole('button', { name: 'Criar projeto' }));
    await screen.findByRole('button', { name: 'Copiar CONTRACT.md' });
    expect(server.last('POST', '/api/projects')!.body.claude_md).toBe(true);
  });

  it('erro de caminho fica no passo 1, inline, sem avançar', async () => {
    setup({ validate: () => ({ ok: false, errors: [{ field: 'path', code: 'not_found', message: 'Pasta não encontrada.' }], already_initialized: false, suggested: null }) });
    await userEvent.type(screen.getByLabelText('Caminho da pasta'), '/nada');
    await userEvent.type(screen.getByLabelText('Nome'), 'X');
    await next();
    expect(await screen.findByText('Pasta não encontrada.')).toBeInTheDocument();
    expect(screen.getByText(/Passo 1\/4/)).toBeInTheDocument();
  });

  it('voltar preserva o rascunho', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Caminho da pasta'), '/work/x');
    await next(); await screen.findByText(/Passo 2/);
    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByLabelText('Caminho da pasta')).toHaveValue('/work/x');
    expect(screen.getByLabelText('Nome')).toHaveValue('Meu App');
  });

  it('falha ao criar mostra erro e preserva entradas; cancelar com rascunho pede confirmação', async () => {
    const { onCancel } = setup({ create: () => res(422, { error: { code: 'invalid', message: 'Falhou.', details: { errors: [{ message: 'pasta protegida' }] } } }) });
    await userEvent.type(screen.getByLabelText('Caminho da pasta'), '/w');
    await next(); await screen.findByText(/Passo 2/);
    await next(); await screen.findByText(/Passo 3/);
    await next(); await screen.findByText(/Passo 4/);
    await userEvent.click(screen.getByRole('button', { name: 'Criar projeto' }));
    expect(await screen.findByText(/pasta protegida/)).toBeInTheDocument();
    expect(screen.getByText(/Suas entradas foram preservadas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar projeto' })).toBeEnabled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancelar' })[0]);
    expect(await screen.findByText('Cancelar assistente?')).toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
