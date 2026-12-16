import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClaudeCodeCard } from './ClaudeCodeCard';
import { ToastProvider } from '../../components/ui/Toast';
import { installClipboard, makeWs } from '../../test/fake';

const part = (id: string, checkpoint: boolean) => ({ id, name: id, checkpoint });
function draw(cc: object, extra: object = {}) {
  const writeText = installClipboard();
  const ws = makeWs({ stageId: 'implementacao', claude_code: { command: '/hub-run', status: 'waiting', ...cc } as any, ...extra });
  render(<ToastProvider><ClaudeCodeCard ws={ws} /></ToastProvider>);
  return writeText;
}

describe('ClaudeCodeCard (T-005, D-136..D-139)', () => {
  it('sem plano: card legado copia /hub-run', async () => {
    const w = draw({});
    expect(screen.queryByLabelText('Plano de execução')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Copiar \/hub-run/ }));
    expect(w).toHaveBeenCalledWith('/hub-run');
  });
  it('plano sem checkpoint: copia a primeira parte; texto, botão e clipboard coerentes', async () => {
    const w = draw({ plan: { parts: [part('backend', false), part('web', false)] } });
    expect(screen.getByLabelText('Comando')).toHaveTextContent('/hub-run backend');
    expect(screen.getByText('0 de 2')).toBeInTheDocument();
    expect(screen.getByText(/Salve o checkpoint antes/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Copiar \/hub-run backend/ }));
    expect(w).toHaveBeenCalledWith('/hub-run backend');
  });
  it('checkpoint backend: próxima é web', async () => {
    const w = draw({ plan: { parts: [part('backend', true), part('web', false)] } });
    expect(screen.getByText('Checkpoint salvo')).toBeInTheDocument();
    expect(screen.getByText('Próxima parte')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Copiar \/hub-run web/ }));
    expect(w).toHaveBeenCalledWith('/hub-run web');
  });
  it('checkpoint prevalece sobre running; parte running sem checkpoint indica execução', () => {
    draw({ status: 'running', part: 'web', plan: { parts: [part('backend', true), part('web', false)] } });
    expect(screen.getByText('Execução registrada')).toBeInTheDocument();
  });
  it('todos com checkpoint: /hub-run de finalização', async () => {
    const w = draw({ plan: { parts: [part('backend', true), part('web', true)] } });
    expect(screen.getByText(/Todas as partes possuem checkpoint/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Copiar \/hub-run/ }));
    expect(w).toHaveBeenCalledWith('/hub-run');
  });
  it('aviso de comandos só quando needs_update; copia sem executar', async () => {
    const w = draw({}, { commands: { installed: true, outdated: ['hub-run.md'], missing: [], needs_update: true } });
    expect(screen.getByText('Comandos do Hub desatualizados')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /aihub install-commands --force/ }));
    expect(w).toHaveBeenCalledWith('aihub install-commands --force');
  });
  it('instalação ausente não gera aviso', () => {
    draw({}, { commands: { installed: false, outdated: [], missing: [], needs_update: false } });
    expect(screen.queryByText('Comandos do Hub desatualizados')).not.toBeInTheDocument();
  });
});

describe('ClaudeCodeCard — ajuda MCP (T-006, D-164)', () => {
  it('copia aihub install-mcp e não indica conexão', async () => {
    const w = draw({});
    await userEvent.click(screen.getByRole('button', { name: /Copiar aihub install-mcp/ }));
    expect(w).toHaveBeenCalledWith('aihub install-mcp');
    expect(screen.queryByText(/conectado/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copiar \/hub-run/ })).toBeInTheDocument();
  });
});
