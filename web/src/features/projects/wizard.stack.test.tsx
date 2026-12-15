import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectWizard } from './ProjectWizard';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeServer, installClipboard } from '../../test/fake';

const PIPE = { version: 1, stages: [{ id: 'previa', label: 'Prévia', tool: 'gemini', role: '', template: 'templates/previa.md', required_sections: ['Resumo'], context_profile: 'default', token_limit: null }] };
const WEB = { default: { include: ['src/**'], exclude: ['**/package-lock.json'], diff: true } };

describe('Wizard — preset de stack (passo 3)', () => {
  it('aplica ao rascunho (nada vai ao disco antes de criar) e envia os perfis do preset', async () => {
    const server = new FakeServer()
      .on('GET', '/api/presets', { presets: [{ name: 'padrao', source: 'builtin', stages: 1 }] })
      .on('GET', '/api/presets/padrao', { name: 'padrao', pipeline: PIPE })
      .on('GET', '/api/stack-presets', { presets: [{ name: 'web-ts', label: 'Web / TypeScript', description: 'Projetos web', profiles: WEB }] })
      .on('GET', '/api/projects', { projects: [], last: null })
      .on('POST', '/api/projects/validate', { ok: true, errors: [], already_initialized: false, suggested: { name: 'App', slug: 'app' } })
      .on('POST', '/api/projects', { project: { slug: 'app', name: 'App' }, created: [], claude_md: 'skipped', contract: 'C' })
      .install();
    installClipboard();
    render(<ToastProvider><ProjectWizard onCancel={() => {}} onDone={() => {}} /></ToastProvider>);
    await userEvent.type(screen.getByLabelText('Caminho da pasta'), '/w/app');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByText(/Passo 2/);
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByText(/Passo 3/);
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Preset de stack' }), 'web-ts');
    await userEvent.click(await screen.findByRole('button', { name: 'Usar este preset' }));
    expect(await screen.findByDisplayValue('**/package-lock.json')).toBeInTheDocument();
    expect(server.count('POST', '/api/projects')).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByText(/Passo 4/);
    await userEvent.click(screen.getByRole('button', { name: 'Criar projeto' }));
    await screen.findByRole('button', { name: 'Ir ao Workspace' });
    expect(server.last('POST', '/api/projects')!.body.profiles).toEqual(WEB);
  });
});
