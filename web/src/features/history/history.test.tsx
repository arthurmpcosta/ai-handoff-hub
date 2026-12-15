import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskHistory } from './TaskHistory';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeServer, installClipboard } from '../../test/fake';

const ORIGINAL = '<!-- HANDOFF:START -->\n---\nproject: demo\n---\n## A\n<script>alert(1)</script> [x](javascript:alert(1))\n<!-- HANDOFF:END -->\n';

function setup() {
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/tasks/T-001/handoffs', { task: 'T-001', handoffs: [
      { file: '002-analise.md', seq: 2, stage: 'analise', tool: 'claude-web', mtime: '2026-01-02T10:00:00Z', bytes: 10, legacy: false },
      { file: '001-previa.md', seq: 1, stage: 'previa', tool: 'gemini', mtime: '2026-01-01T10:00:00Z', bytes: 10, legacy: true },
    ] })
    .on('GET', /\/api\/projects\/demo\/tasks\/T-001\/handoffs\/.+/, ({ match }) => ({ task: 'T-001', file: match[0], content: ORIGINAL }))
    .install();
  const writeText = installClipboard();
  render(<ToastProvider><TaskHistory slug="demo" taskId="T-001" /></ToastProvider>);
  return { server, writeText };
}

describe('Histórico (somente leitura)', () => {
  it('lista do mais recente ao mais antigo e marca legado', async () => {
    setup();
    const items = await screen.findAllByRole('button', { expanded: false });
    expect(items[0]).toHaveTextContent('002-analise.md');
    expect(screen.getByText('legado')).toBeInTheDocument();
  });

  it('abre o conteúdo sem executar nada, e "Copiar conteúdo original" copia o texto ORIGINAL sem chamadas de escrita', async () => {
    const { server, writeText } = setup();
    await userEvent.click(await screen.findByRole('button', { name: /002-analise\.md/ }));
    const copy = await screen.findByRole('button', { name: 'Copiar conteúdo original' });
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
    expect(writeText).not.toHaveBeenCalled(); // abrir não copia
    await userEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(ORIGINAL));
    expect(server.calls.filter((c) => c.method !== 'GET')).toHaveLength(0); // nada avança nem grava
  });

  it('texto bruto mostra o conteúdo literal (tags como texto, não como HTML)', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /002-analise\.md/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Ver texto bruto' }));
    expect(document.querySelector('pre')!.textContent).toContain('<script>alert(1)</script>');
    expect(document.querySelector('pre script')).toBeNull();
  });
});
