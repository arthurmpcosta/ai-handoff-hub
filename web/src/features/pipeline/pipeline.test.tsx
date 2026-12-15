import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigDrawer } from './ConfigDrawer';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeServer, res } from '../../test/fake';
import { addStage, duplicateStage, moveStage, removeStage, validateDraft, parseLimit } from './draft';
import type { Pipeline } from '../../api/types';

const PIPE: Pipeline = {
  version: 2,
  stages: [
    { id: 'previa', label: 'Prévia', tool: 'gemini', role: 'r', template: 't/previa.md', required_sections: ['Resumo'], context_profile: 'default', token_limit: 1000 },
    { id: 'impl', label: 'Implementação', tool: 'claude-code', role: 'r', template: 't/impl.md', required_sections: ['Feito'], context_profile: 'default', token_limit: null },
  ],
};
const PROFILES = { default: { include: ['src/**'], exclude: [], diff: true }, frontend: { include: ['web/**'], exclude: [], diff: true } };

describe('draft (funções puras)', () => {
  it('adiciona, duplica com id único, move e remove', () => {
    const a = addStage(PIPE, 'default');
    expect(a.stages.map((s) => s.id)).toEqual(['previa', 'impl', 'nova-etapa']);
    const d = duplicateStage(PIPE, 0);
    expect(d.stages.map((s) => s.id)).toEqual(['previa', 'previa-copia', 'impl']);
    expect(duplicateStage(d, 0).stages[1].id).toBe('previa-copia-2');
    expect(moveStage(PIPE, 0, 1).stages.map((s) => s.id)).toEqual(['impl', 'previa']);
    expect(moveStage(PIPE, 0, -1)).toBe(PIPE);
    expect(removeStage(PIPE, 0).stages.map((s) => s.id)).toEqual(['impl']);
    expect(PIPE.stages).toHaveLength(2); // imutável
  });
  it('valida nome, perfil, limite, seções e etapas vazias', () => {
    const bad: Pipeline = { version: 1, stages: [{ ...PIPE.stages[0], label: ' ', context_profile: 'nada', token_limit: -1, required_sections: ['A', 'a'] }] };
    const e = validateDraft(bad, ['default']);
    expect(e.stages[0]).toMatchObject({ label: expect.any(String), context_profile: expect.any(String), token_limit: expect.any(String), sections: 'Há seções repetidas.' });
    expect(validateDraft({ version: 1, stages: [] }, []).general).toContain('A pipeline precisa de ao menos uma etapa.');
  });
  it('parseLimit', () => {
    expect(parseLimit('')).toEqual({ value: null });
    expect(parseLimit('1500')).toEqual({ value: 1500 });
    expect(parseLimit('abc').error).toBeTruthy();
    expect(parseLimit('0').error).toBeTruthy();
  });
});

function setup(saveHandler?: () => unknown) {
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/pipeline', { pipeline: PIPE, profiles: PROFILES, contract: { version: 1, outdated: false } })
    .on('PUT', '/api/projects/demo/pipeline', saveHandler ?? (({ body }) => ({ pipeline: { ...body.pipeline, version: 3 }, tasks_on_older_version: [{ id: 'T-001', pipeline_version: 2 }], contract: { outdated: true } })))
    .on('POST', '/api/projects/demo/pipeline/preset', { name: 'meu', path: '/x' })
    .install();
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<ToastProvider><ConfigDrawer slug="demo" onClose={onClose} onPipelineSaved={onSaved} onProfilesSaved={() => {}} tasks={[]} currentVersion={2} onRetryTasks={() => {}} /></ToastProvider>);
  return { server, onClose, onSaved };
}

describe('ConfigDrawer › aba Pipeline', () => {
  it('rascunho explícito: Salvar só habilita com alteração; reordenar por botões; PUT com a nova ordem', async () => {
    const { server, onClose, onSaved } = setup();
    const save = await screen.findByRole('button', { name: 'Salvar pipeline' });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Descer Prévia' }));
    expect(save).toBeEnabled();
    expect(screen.getByText(/Alterações não salvas/)).toBeInTheDocument();
    await userEvent.click(save);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSaved).toHaveBeenCalled();
    expect(server.last('PUT', '/api/projects/demo/pipeline')!.body.pipeline.stages.map((s: any) => s.id)).toEqual(['impl', 'previa']);
  });

  it('primeiro não sobe e último não desce (botões desabilitados)', async () => {
    setup();
    await screen.findByRole('button', { name: 'Salvar pipeline' });
    expect(screen.getByRole('button', { name: 'Subir Prévia' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descer Implementação' })).toBeDisabled();
  });

  it('remover exige confirmação e só vale ao salvar', async () => {
    const { server } = setup();
    await screen.findByRole('button', { name: 'Salvar pipeline' });
    await userEvent.click(screen.getByRole('button', { name: 'Mais ações de Implementação' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remover' }));
    const dlg = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog', { name: /Remover etapa/ }));
    expect(server.count('PUT', '/api/projects/demo/pipeline')).toBe(0);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Remover etapa' }));
    expect(screen.queryByText('Implementação')).not.toBeInTheDocument();
    expect(server.count('PUT', '/api/projects/demo/pipeline')).toBe(0);
  });

  it('erro inline: nome vazio bloqueia o salvamento e foca o campo inválido', async () => {
    const { server } = setup();
    await screen.findByRole('button', { name: 'Salvar pipeline' });
    await userEvent.click(screen.getByRole('button', { name: /^01\s*Prévia/ }));
    const name = screen.getByLabelText('Nome');
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar pipeline' }));
    expect(await screen.findByText('Informe o nome da etapa.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Nome')).toHaveFocus());
    expect(server.count('PUT', '/api/projects/demo/pipeline')).toBe(0);
  });

  it('fechar com alterações pede confirmação; "Continuar editando" mantém o rascunho', async () => {
    const { onClose } = setup();
    await screen.findByRole('button', { name: 'Salvar pipeline' });
    await userEvent.click(screen.getByRole('button', { name: 'Descer Prévia' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancelar' })[0]);
    expect(await screen.findByText('Descartar alterações?')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancelar' }).at(-1)!);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('erros do servidor aparecem sem fechar o editor', async () => {
    const { onClose } = setup(() => res(422, { error: { code: 'invalid', message: 'inválida', details: { errors: ['etapa X inválida'] } } }));
    await screen.findByRole('button', { name: 'Salvar pipeline' });
    await userEvent.click(screen.getByRole('button', { name: 'Descer Prévia' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar pipeline' }));
    expect(await screen.findByText('etapa X inválida')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('salvar como preset envia o nome', async () => {
    const { server } = setup();
    await screen.findByRole('button', { name: 'Salvar pipeline' });
    await userEvent.click(screen.getByRole('button', { name: 'Salvar como preset' }));
    await userEvent.type(screen.getByLabelText('Nome do preset'), 'meu');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar preset' }));
    await waitFor(() => expect(server.last('POST', '/api/projects/demo/pipeline/preset')!.body).toEqual({ name: 'meu' }));
  });
});
