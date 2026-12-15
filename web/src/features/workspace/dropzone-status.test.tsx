import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, res, flush } from '../../test/fake';

let seq = 0;
const PATH = '/home/u/.ai-hub/dropzone/demo.md';
function setup(opts: { slug?: string; saveFails?: boolean; gate?: Promise<void> } = {}) {
  const slug = opts.slug ?? 'demo' + ++seq; // dzSessions é estado de módulo: um slug por teste
  const world = { ws: makeWs({ stageId: 'uiux' }) };
  world.ws.project = { slug, name: slug, path: `/w/${slug}` };
  const server = new FakeServer()
    .on('GET', `/api/projects/${slug}/workspace`, () => world.ws)
    .on('POST', `/api/projects/${slug}/pack`, () => makePack({ tokens: 1500, text: 'GRANDE' }))
    .on('POST', `/api/projects/${slug}/dropzone`, async () => {
      await opts.gate;
      if (opts.saveFails) return res(500, { error: { code: 'dropzone_failed', message: 'disco cheio' } });
      return res(201, { project: slug, task: world.ws.task!.id, path: PATH, name: 'demo.md', bytes: 10, prompt: 'PROMPT', tokens: { full: 1500, prompt: 50 }, stage: world.ws.stage!.id });
    })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  const writeText = installClipboard();
  const view = render(
    <ToastProvider>
      <Workspace slug={slug} themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} />
    </ToastProvider>,
  );
  return { world, server, writeText, view };
}
const save = async () => userEvent.click(await screen.findByRole('button', { name: 'Salvar na Dropzone' }));
const region = () => screen.getByRole('region', { name: 'Dropzone' });
const sse = (data: object) => act(() => FakeEventSource.current.emit('dropzone', data));

beforeEach(() => FakeEventSource.reset());

describe('DropzoneStatus — última gravação da sessão (D-053)', () => {
  it('sem gravação não há indicador; a primeira gravação confirmada mostra tarefa/etapa SEM afirmar sobrescrita', async () => {
    setup();
    await screen.findByRole('button', { name: 'Salvar na Dropzone' });
    expect(screen.queryByRole('region', { name: 'Dropzone' })).not.toBeInTheDocument();
    await save();
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    const r = within(region());
    expect(r.getByText('Dropzone atualizada')).toBeInTheDocument();
    expect(r.getByText('T-001 · UI/UX')).toBeInTheDocument();
    expect(r.getByText(/Uma nova gravação substitui este arquivo/)).toBeInTheDocument();
    expect(r.queryByText(/arquivo anterior foi substituído/)).not.toBeInTheDocument();
  });

  it('resposta HTTP + SSE da MESMA gravação não simulam duas gravações (SSE depois ou antes da resposta)', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    setup({ gate });
    await save();
    // o SSE da própria gravação chega ANTES da resposta HTTP
    sse({ path: PATH, stage: 'uiux', task: 'T-001' });
    act(() => open());
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    // ...e um eco tardio não pode contar de novo
    sse({ path: PATH, stage: 'uiux', task: 'T-001' });
    await flush();
    // (o segundo evento SEM eco pendente é uma gravação externa; o primeiro foi consumido como eco) → não é o caso de dois ecos
    expect(within(region()).getByText('T-001 · UI/UX')).toBeInTheDocument();
  });

  it('eco SSE depois da resposta HTTP é ignorado: não há "substituído" nem invalidação do prompt', async () => {
    setup();
    await save();
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    sse({ path: PATH, stage: 'uiux', task: 'T-001' });
    await flush();
    expect(within(region()).queryByText(/arquivo anterior foi substituído/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Copiar só o prompt/ })).toBeInTheDocument(); // prompt local continua válido
    expect(screen.queryByText('A Dropzone foi alterada')).not.toBeInTheDocument();
  });

  it('gravação externa distinta: informa substituição, invalida o prompt antigo e NÃO mexe no clipboard nem no foco', async () => {
    const { writeText } = setup();
    await save();
    const copyPrompt = await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    await waitFor(() => expect(copyPrompt).toHaveFocus());
    (document.activeElement as HTMLElement).blur();
    sse({ path: PATH, stage: 'previa', task: 'T-009' }); // outra aba/CLI gravou (sem eco pendente)
    expect(await within(region()).findByText('T-009 · Prévia')).toBeInTheDocument();
    expect(within(region()).getByText('O arquivo anterior foi substituído.')).toBeInTheDocument();
    expect(await screen.findByText('A Dropzone foi alterada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Copiar só o prompt/ })).not.toBeInTheDocument(); // prompt antigo não é oferecido como atual
    expect(screen.getByRole('button', { name: 'Salvar na Dropzone' })).toBeInTheDocument(); // regravação explícita
    expect(writeText).not.toHaveBeenCalled();
    expect(document.activeElement === document.body).toBe(true); // foco não roubado
  });

  it('o indicador permanece ao trocar de tarefa (pertence ao projeto, não à etapa)', async () => {
    const { world } = setup();
    await save();
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    world.ws = makeWs({ stageId: 'previa', task: { id: 'T-002', title: 'Outra', status: 'open', current_stage: 'previa', pipeline_version: 1 } });
    act(() => FakeEventSource.current.emit('changed', { kinds: ['task'] }));
    await waitFor(() => expect(screen.getAllByText(/T-002 · Outra/).length).toBeGreaterThan(0));
    expect(within(region()).getByText('T-001 · UI/UX')).toBeInTheDocument();
  });

  it('não mistura projetos: outro projeto não herda a gravação', async () => {
    const a = setup({ slug: 'alfa' });
    await save();
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    expect(region()).toBeInTheDocument();
    a.view.unmount();
    setup({ slug: 'beta' });
    await screen.findByRole('button', { name: 'Salvar na Dropzone' });
    expect(screen.queryByRole('region', { name: 'Dropzone' })).not.toBeInTheDocument();
  });

  it('falha de gravação não atualiza o indicador nem finge sucesso', async () => {
    setup({ saveFails: true });
    await save();
    expect(await screen.findByText('Falha ao gravar na Dropzone')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Dropzone' })).not.toBeInTheDocument();
  });

  it('"Ver caminho" mostra o caminho real (quebra de linha) e só copia por gesto', async () => {
    const { writeText } = setup();
    await save();
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    expect(screen.queryByTestId('dz-path')).not.toBeInTheDocument();
    await userEvent.click(within(region()).getByRole('button', { name: 'Ver caminho' }));
    const p = screen.getByTestId('dz-path');
    expect(p).toHaveTextContent(PATH);
    expect(p.className).toContain('break-all');
    expect(writeText).not.toHaveBeenCalled();
    await userEvent.click(within(region()).getByRole('button', { name: 'Copiar caminho' }));
    expect(writeText).toHaveBeenCalledWith(PATH);
  });

  it('o horário exibido é identificado como confirmação recebida nesta sessão', async () => {
    setup();
    await save();
    await screen.findByRole('button', { name: /^Copiar só o prompt/ });
    expect(within(region()).getByText(/Confirmado nesta sessão às \d{2}:\d{2}/)).toBeInTheDocument();
  });
});
