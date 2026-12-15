import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, netError } from '../../test/fake';

function setup(opts: { copyFails?: boolean; saveFails?: boolean } = {}) {
  const ws = makeWs({ stageId: 'uiux' });
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => ws)
    .on('POST', '/api/projects/demo/pack', () => makePack({ tokens: 1500, text: 'PACOTE-GRANDE' }))
    .on('POST', '/api/projects/demo/dropzone', () => {
      if (opts.saveFails) return netError();
      return { path: '/home/u/.ai-hub/dropzone/demo.md', prompt: 'PROMPT-CURTO', tokens: 1500 };
    })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  const writeText = installClipboard(opts.copyFails ? async () => { throw new Error('negado'); } : undefined);
  render(
    <ToastProvider>
      <Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} />
    </ToastProvider>,
  );
  return { server, writeText };
}

beforeEach(() => FakeEventSource.reset());

describe('Dropzone — acima do limite (2 gestos)', () => {
  it('destaca "Salvar na Dropzone"; salvar não copia nada; foco vai para "Copiar só o prompt"; copiar escreve só o prompt', async () => {
    const { server, writeText } = setup();
    const save = await screen.findByRole('button', { name: 'Salvar na Dropzone' });
    expect(screen.getByRole('button', { name: /Copiar pacote completo mesmo assim/ })).toBeInTheDocument();
    await userEvent.click(save);
    const copyPrompt = await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    expect(writeText).not.toHaveBeenCalled(); // gesto 1 nunca toca o clipboard
    expect(screen.getByText('/home/u/.ai-hub/dropzone/demo.md')).toBeInTheDocument();
    await waitFor(() => expect(copyPrompt).toHaveFocus());
    await userEvent.click(copyPrompt);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('PROMPT-CURTO');
    expect(server.count('POST', '/api/projects/demo/dropzone')).toBe(1);
  });

  it('falha ao salvar: mostra erro, não copia e permite tentar de novo', async () => {
    const { writeText } = setup({ saveFails: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar na Dropzone' }));
    expect(await screen.findByText('Falha ao gravar na Dropzone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar salvar novamente' })).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('falha ao copiar o prompt: arquivo continua gravado, não salva de novo e oferece cópia manual', async () => {
    const { server } = setup({ copyFails: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar na Dropzone' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Copiar só o prompt/ }));
    expect(await screen.findByText('Não foi possível copiar o prompt')).toBeInTheDocument();
    expect(screen.getByText('/home/u/.ai-hub/dropzone/demo.md')).toBeInTheDocument();
    expect(server.count('POST', '/api/projects/demo/dropzone')).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: /^Copiar só o prompt/ }));
    expect(server.count('POST', '/api/projects/demo/dropzone')).toBe(1);
  });
});
