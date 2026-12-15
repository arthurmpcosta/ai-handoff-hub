import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, netError, res, flush } from '../../test/fake';
import type { Workspace as Ws } from '../../api/types';

const ENVELOPE = '<!-- HANDOFF:START -->\n---\nproject: demo\n---\n## A\nx\n<!-- HANDOFF:END -->';
const pasteText = (text: string, target: Element = document.body) =>
  fireEvent.paste(target, { clipboardData: { getData: () => text } });

interface World { ws: Ws; tokens: number; ingest: () => unknown; packDelay?: Record<string, Promise<void>> }

function setup(stageId = 'previa', over: Partial<World> = {}) {
  const world: World = { ws: makeWs({ stageId }), tokens: 400, ingest: () => ({ ok: true }), ...over };
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => world.ws)
    .on('POST', '/api/projects/demo/pack', async ({ body }) => {
      const stage = world.ws.stage;
      if (!stage) return res(409, { error: { code: 'task_closed', message: 'encerrada' } });
      const profile = body.profile ?? stage.context_profile;
      await world.packDelay?.[profile];
      return makePack({ stage: stage.id, stage_label: stage.label, tool: stage.tool, profile, tokens: world.tokens, text: `PACOTE:${stage.id}:${profile}` });
    })
    .on('POST', '/api/projects/demo/ingest', () => world.ingest())
    .on('GET', '/api/projects/demo/decisions', { decisions: [{ id: 'D-001', date: '2026-01-01', origin: 'x', text: 'uma decisão' }] })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  const writeText = installClipboard();
  return { world, server, writeText };
}

function renderWs() {
  return render(
    <ToastProvider>
      <Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} />
    </ToastProvider>,
  );
}
const copyBtn = () => screen.findByRole('button', { name: /^Copiar pacote( Enter)?/ });

beforeEach(() => FakeEventSource.reset());

describe('Workspace — Copy / Paste / Foco (D-025, D-028)', () => {
  it('mostra destino, etapa e tokens; nada é copiado sem gesto', async () => {
    const { writeText } = setup('uiux');
    renderWs();
    const btn = await copyBtn();
    expect(screen.getAllByText('ChatGPT').length).toBeGreaterThan(0);
    expect(screen.getByText(/UI\/UX · Etapa atual/)).toBeInTheDocument();
    expect(screen.getByText('400')).toBeInTheDocument();
    expect(screen.getByText(/40%/)).toBeInTheDocument();
    expect(btn).toBeEnabled();
    await flush();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('o botão fica indisponível enquanto o pacote não corresponde à tarefa atual', async () => {
    setup('uiux');
    renderWs();
    expect(await screen.findByRole('button', { name: /Preparando pacote/ })).toBeDisabled();
    await copyBtn();
  });

  it('copiar por clique escreve o pacote integral e passa a aguardar o retorno', async () => {
    const { writeText } = setup('uiux');
    renderWs();
    await userEvent.click(await copyBtn());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('PACOTE:uiux:default');
    expect(await screen.findByText('Cole o HANDOFF aqui (Ctrl+V)')).toBeInTheDocument();
    expect(screen.getByText(/Aguardando retorno/)).toBeInTheDocument();
    expect(screen.getByText(/não comprova/)).toBeInTheDocument();
  });

  it('permissão de clipboard negada: continua pronto, avisa e oferece cópia manual', async () => {
    const { writeText } = setup('uiux');
    writeText.mockRejectedValue(new Error('denied'));
    (document as any).execCommand = vi.fn(() => false);
    renderWs();
    await userEvent.click(await copyBtn());
    expect(await screen.findByText(/não permitiu copiar/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Pacote \(selecione e copie\)/)).toHaveValue('PACOTE:uiux:default');
    expect(screen.queryByText('Cole o HANDOFF aqui (Ctrl+V)')).not.toBeInTheDocument();
  });

  it('paste aceito: persiste uma vez, avança, NÃO escreve no clipboard e foca "Copiar pacote" da próxima etapa', async () => {
    const { world, server, writeText } = setup('previa');
    world.ingest = () => {
      world.ws = makeWs({ stageId: 'analise' });
      return { ok: true, file: '001-previa-gemini.md', stage: 'previa', to: 'analise', decisions: [], warnings: [], workspace: world.ws };
    };
    renderWs();
    await userEvent.click(await copyBtn());
    writeText.mockClear();
    await screen.findByText('Cole o HANDOFF aqui (Ctrl+V)');

    pasteText(ENVELOPE);

    await screen.findByText(/Handoff salvo · próxima etapa: Análise/);
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(1);
    expect(server.last('POST', '/api/projects/demo/ingest')!.body).toMatchObject({ text: ENVELOPE, expect: { task: 'T-001', stage: 'previa' } });
    const next = await copyBtn();
    await waitFor(() => expect(next).toHaveFocus()); // Enter agora copia o próximo pacote
    expect(writeText).not.toHaveBeenCalled(); // nunca no paste / effect / SSE
  });

  it('Enter no botão focado copia o próximo pacote sem clique adicional', async () => {
    const { world, writeText } = setup('previa');
    world.ingest = () => {
      world.ws = makeWs({ stageId: 'analise' });
      return { ok: true, file: 'f', stage: 'previa', to: 'analise', decisions: [], warnings: [], workspace: world.ws };
    };
    renderWs();
    await userEvent.click(await copyBtn());
    pasteText(ENVELOPE);
    const next = await copyBtn();
    await waitFor(() => expect(next).toHaveFocus());
    writeText.mockClear();
    await userEvent.keyboard('{Enter}');
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('PACOTE:analise:default');
  });

  it('paste duplicado enquanto a operação está em voo gera uma única escrita', async () => {
    const { world, server } = setup('previa');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    world.ingest = () => gate.then(() => {
      world.ws = makeWs({ stageId: 'analise' });
      return { ok: true, file: 'f', stage: 'previa', to: 'analise', decisions: [], warnings: [], workspace: world.ws };
    });
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    pasteText(ENVELOPE);
    pasteText(ENVELOPE);
    expect(await screen.findByText('Validando handoff…')).toBeInTheDocument();
    release();
    await screen.findByText(/Handoff salvo/);
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(1);
  });

  it('retorno colado no estado "pronto" (cópia externa/reload) também é aceito', async () => {
    const { server } = setup('previa');
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/ingest')).toBe(1));
  });

  it('ignora paste em campos editáveis e com overlay aberto', async () => {
    const { server } = setup('previa');
    renderWs();
    await userEvent.click(await copyBtn());
    await screen.findByText('Cole o HANDOFF aqui (Ctrl+V)');
    // campo editável (o textarea alternativo da zona de colagem)
    await userEvent.click(screen.getByText(/Prefiro colar em um campo/));
    const ta = screen.getByLabelText('Texto do handoff');
    ta.focus();
    pasteText(ENVELOPE, ta);
    // overlay aberto
    ta.blur();
    await userEvent.click(screen.getByRole('button', { name: /^Decisões/ }));
    await screen.findByRole('dialog', { name: 'Decisões' });
    pasteText(ENVELOPE);
    await flush();
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(0);
  });

  it('texto comum: não é interceptado em "pronto"; na zona de colagem mostra orientação', async () => {
    const { server } = setup('previa');
    renderWs();
    await userEvent.click(await copyBtn().then((b) => { void b; return screen.getByRole('button', { name: /Atualizar pacote/ }); }));
    expect(pasteText('apenas um texto qualquer')).toBe(true); // não cancelado
    expect(screen.queryByText(/Não encontrei o bloco HANDOFF/)).not.toBeInTheDocument();
    await userEvent.click(await copyBtn());
    await screen.findByText('Cole o HANDOFF aqui (Ctrl+V)');
    expect(pasteText('apenas um texto qualquer')).toBe(false); // consumido com orientação
    expect(await screen.findByText(/Não encontrei o bloco HANDOFF/)).toBeInTheDocument();
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(0);
  });

  it('validação rejeitada: mantém a etapa, mostra esperado/recebido e seções; copia o pedido só por gesto', async () => {
    const { world, writeText } = setup('previa');
    world.ingest = () =>
      res(422, {
        ok: false,
        errors: [
          { code: 'wrong_project', message: 'Projeto esperado "demo", recebido "outro".', expected: 'demo', received: 'outro' },
          { code: 'missing_sections', message: 'Seções obrigatórias ausentes ou vazias: Proposta.', sections: ['Proposta'] },
        ],
        warnings: [],
        reformatRequest: 'PEDIDO-DE-REFORMATACAO',
      });
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    expect(await screen.findByText('Handoff rejeitado — nada foi salvo')).toBeInTheDocument();
    expect(screen.getByText(/Esperado:/).textContent).toContain('demo');
    expect(screen.getByText(/Recebido:/).textContent).toContain('outro');
    expect(screen.getByText(/Seções ausentes: Proposta/)).toBeInTheDocument();
    expect(screen.getByText('Cole o HANDOFF aqui (Ctrl+V)')).toBeInTheDocument(); // nova colagem possível
    expect(screen.getAllByText(/Prévia/).length).toBeGreaterThan(0); // etapa mantida
    expect(writeText).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Copiar pedido de reformatação' }));
    expect(writeText).toHaveBeenCalledWith('PEDIDO-DE-REFORMATACAO');
  });

  it('queda de rede no envio: não presume sucesso nem rejeição; retry reenvia com a mesma expectativa', async () => {
    const { world, server } = setup('previa');
    let attempt = 0;
    world.ingest = () => {
      if (++attempt === 1) return netError();
      world.ws = makeWs({ stageId: 'analise' });
      return { ok: true, replayed: true, file: 'f', stage: 'previa', to: 'analise', decisions: [], warnings: [], workspace: world.ws };
    };
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    expect(await screen.findByText(/não dá para saber se o handoff foi salvo/)).toBeInTheDocument();
    expect(screen.queryByText(/Handoff salvo/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await screen.findByText(/Handoff salvo · próxima etapa: Análise/);
    const calls = server.calls.filter((c) => c.path.endsWith('/ingest'));
    expect(calls).toHaveLength(2);
    expect(calls[1].body.expect).toEqual({ task: 'T-001', stage: 'previa' });
  });

  it('409 stale (etapa/tarefa mudou): nada é regravado e o Workspace recarrega', async () => {
    const { world, server } = setup('previa');
    world.ingest = () => res(409, { error: { code: 'stale', message: 'x', details: {} } });
    renderWs();
    await copyBtn();
    const before = server.count('GET', '/api/projects/demo/workspace');
    pasteText(ENVELOPE);
    expect(await screen.findByText('Estado desatualizado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();
    await waitFor(() => expect(server.count('GET', '/api/projects/demo/workspace')).toBeGreaterThan(before));
  });

  it('erro de disco no servidor (500) vira erro de operação, sem avanço fictício', async () => {
    const { world } = setup('previa');
    world.ingest = () => res(500, { error: { code: 'internal', message: 'Erro interno do servidor.' } });
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    expect(await screen.findByText('Erro interno do servidor.')).toBeInTheDocument();
    expect(screen.queryByText(/Handoff salvo/)).not.toBeInTheDocument();
  });

  it('etapa final: após o aceite o foco vai para "Ver histórico" e nada reinicia', async () => {
    const { world } = setup('uiux');
    world.ingest = () => {
      world.ws = makeWs({ stageId: 'fim' });
      return { ok: true, file: 'f', stage: 'uiux', to: null, decisions: [], warnings: [], workspace: world.ws };
    };
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    const hist = await screen.findByRole('button', { name: 'Ver histórico' });
    await waitFor(() => expect(hist).toHaveFocus());
    expect(screen.getByText(/Tarefa concluída/)).toBeInTheDocument();
  });

  it('não rouba o foco se o usuário o moveu de propósito', async () => {
    const { world } = setup('previa');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    world.ingest = () => gate.then(() => {
      world.ws = makeWs({ stageId: 'analise' });
      return { ok: true, file: 'f', stage: 'previa', to: 'analise', decisions: [], warnings: [], workspace: world.ws };
    });
    renderWs();
    await copyBtn();
    pasteText(ENVELOPE);
    await screen.findByText('Validando handoff…');
    const theme = screen.getByRole('button', { name: /Alternar tema/ });
    theme.focus();
    release();
    await screen.findByText(/Handoff salvo/);
    await copyBtn();
    await flush();
    expect(theme).toHaveFocus();
  });
});

describe('Workspace — Claude Code, SSE e respostas obsoletas', () => {
  it('Claude Code: mostra /hub-run, projeto e tarefa; copia por gesto; paste é ignorado', async () => {
    const { server, writeText } = setup('implementacao');
    renderWs();
    expect(await screen.findByLabelText('Comando')).toHaveTextContent('/hub-run');
    expect(screen.getByText('Aguardando execução no Claude Code')).toBeInTheDocument();
    expect(screen.getAllByText('T-001 · Primeira').length).toBeGreaterThan(0);
    pasteText(ENVELOPE);
    await flush();
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(0);
    expect(server.count('POST', '/api/projects/demo/pack')).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: /Copiar \/hub-run/ }));
    expect(writeText).toHaveBeenCalledWith('/hub-run');
  });

  it('status "executando" e "concluído" só aparecem quando o servidor informa', async () => {
    const { world } = setup('implementacao');
    world.ws = makeWs({ stageId: 'implementacao', claude_code: { command: '/hub-run', status: 'running', started_at: '2026-01-01T10:00:00Z' } });
    renderWs();
    expect(await screen.findByText(/Executando desde/)).toBeInTheDocument();
  });

  it('terminal em outro projeto: alerta com dados reais e detalhes', async () => {
    const { world } = setup('uiux');
    world.ws = makeWs({ stageId: 'uiux', terminal: { slug: 'outro', path: '/x/outro', at: 'x', diverges: true } });
    renderWs();
    expect(await screen.findByText('Terminal em outro projeto')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver detalhes' }));
    const dlg = await screen.findByRole('dialog', { name: 'Terminal em outro projeto' });
    expect(within(dlg).getByText('/x/outro')).toBeInTheDocument();
  });

  it('banners só com sinais reais: git sem upstream e contrato em dia não geram alerta', async () => {
    const { world } = setup('uiux');
    world.ws = makeWs({ stageId: 'uiux', git: { available: true, branch: 'main', ahead: null, upstream: null, changed_files: 2 } });
    renderWs();
    await copyBtn();
    expect(screen.queryByLabelText('Alertas')).not.toBeInTheDocument();
    expect(screen.getByText(/git: main/)).toBeInTheDocument();
  });

  it('commits não enviados e contrato desatualizado geram os banners', async () => {
    const { world, server, writeText } = setup('uiux');
    world.ws = makeWs({ stageId: 'uiux', contract: { version: 1, pipeline_version: 2, outdated: true }, git: { available: true, branch: 'main', ahead: 2, upstream: 'origin/main', changed_files: 0 } });
    server.on('GET', '/api/projects/demo/contract', { text: 'CONTRATO-NOVO', outdated: true, version: 1, pipeline_version: 2 });
    server.on('POST', '/api/projects/demo/contract/regenerate', { text: 'CONTRATO-NOVO', outdated: false });
    renderWs();
    expect(await screen.findByText('2 commit(s) não enviado(s)')).toBeInTheDocument();
    const btn = await screen.findByRole('button', { name: 'Copiar novo contrato' });
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    expect(writeText).toHaveBeenCalledWith('CONTRATO-NOVO');
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/contract/regenerate')).toBe(1));
  });

  it('SSE: `changed` recarrega do servidor e NUNCA copia; queda mostra "Reconectando…" e reconectar reconcilia', async () => {
    const { server, writeText, world } = setup('uiux');
    renderWs();
    await copyBtn();
    const es = FakeEventSource.current;
    es.emit('hello', { project: 'demo' });
    expect(await screen.findByText('Conectado ao servidor local')).toBeInTheDocument();

    const wsCalls = server.count('GET', '/api/projects/demo/workspace');
    world.ws = makeWs({ stageId: 'uiux', decisions_count: 9 });
    es.emit('changed', { kinds: ['decisions', 'state'] });
    await waitFor(() => expect(server.count('GET', '/api/projects/demo/workspace')).toBeGreaterThan(wsCalls));
    await screen.findByRole('button', { name: /^Decisões 9/ });

    es.fail();
    expect(await screen.findByText('Reconectando…')).toBeInTheDocument();
    const again = server.count('GET', '/api/projects/demo/workspace');
    es.emit('hello', { project: 'demo' }); // voltou: reconcilia
    await waitFor(() => expect(server.count('GET', '/api/projects/demo/workspace')).toBeGreaterThan(again));
    expect(await screen.findByText('Conectado ao servidor local')).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('mudança rápida de perfil: a resposta atrasada do perfil anterior é ignorada', async () => {
    let releaseDefault!: () => void;
    const slow = new Promise<void>((r) => (releaseDefault = r));
    setup('uiux', { packDelay: { default: slow } });
    renderWs();
    const select = await screen.findByLabelText('Perfil de contexto');
    await userEvent.selectOptions(select, 'frontend');
    expect(await screen.findByText(/^1 arquivos no perfil/)).toBeInTheDocument(); // pacote do "frontend" chegou
    releaseDefault(); // a resposta do "default" chega depois
    await flush();
    await flush();
    const writeText = installClipboard();
    await userEvent.click(screen.getByRole('button', { name: /^Copiar pacote/ }));
    expect(writeText).toHaveBeenCalledWith('PACOTE:uiux:frontend'); // nunca o do perfil anterior
  });

  it('sem tarefa: cria a primeira tarefa', async () => {
    const { world, server } = setup('uiux');
    world.ws = makeWs({ task: null, stage: null, pipeline: null, tasks: [], last_handoff: null, next_stage: null });
    server.on('POST', '/api/projects/demo/tasks', () => {
      world.ws = makeWs({ stageId: 'previa' });
      return { task: { id: 'T-001' }, workspace: world.ws };
    });
    renderWs();
    await userEvent.type(await screen.findByLabelText('Título *'), 'Minha tarefa');
    await userEvent.click(screen.getByRole('button', { name: 'Criar tarefa' }));
    await copyBtn();
    expect(server.last('POST', '/api/projects/demo/tasks')!.body).toEqual({ title: 'Minha tarefa' });
  });

  it('stepper: etapa atual com aria-current, sem clique para avançar', async () => {
    setup('uiux');
    renderWs();
    await copyBtn();
    const current = document.querySelector('[aria-current="step"]')!;
    expect(current).toHaveTextContent('UI/UX');
    expect(document.querySelectorAll('ol li button')).toHaveLength(0);
    expect(screen.getByText(/3 de 4/)).toBeInTheDocument();
  });
});

describe('Workspace — conteúdo longo e troca de tarefa', () => {
  it('retorno muito longo (≈300 kB) é enviado inteiro, uma vez, e aceito', async () => {
    const { server } = setup('previa');
    renderWs();
    await copyBtn();
    const big = ENVELOPE.replace('x', 'linha longa de conteúdo '.repeat(12000));
    expect(big.length).toBeGreaterThan(250_000);
    pasteText(big);
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/ingest')).toBe(1));
    expect(server.last('POST', '/api/projects/demo/ingest')!.body.text).toBe(big);
  });

  it('troca rápida de tarefa: resposta atrasada da tarefa anterior não aparece nem é copiada', async () => {
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    const { world, writeText } = setup('uiux');
    // o pacote da T-001 demora; a tarefa em foco muda para T-002 antes de chegar
    (globalThis.fetch as any).mockImplementation(async (input: any) => {
      const url = new URL(String(input), 'http://x');
      if (url.pathname.endsWith('/workspace')) return new Response(JSON.stringify(world.ws), { status: 200 });
      if (url.pathname.endsWith('/pack')) {
        const t = world.ws.task!.id;
        if (t === 'T-001') await slow;
        return new Response(JSON.stringify(makePack({ task: t, text: `PACOTE-${t}` })), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });
    renderWs();
    const es = FakeEventSource.current;
    world.ws = makeWs({ stageId: 'uiux', task: { id: 'T-002', title: 'Outra', status: 'open', current_stage: 'uiux', pipeline_version: 1 } });
    es.emit('changed', { kinds: ['task'] });
    await userEvent.click(await copyBtn());
    expect(writeText).toHaveBeenCalledWith('PACOTE-T-002');
    release();
    await flush(); await flush();
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});
