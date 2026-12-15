import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from './AppShell';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs, netError, res, flush } from '../test/fake';
import type { TaskSummary, Workspace as Ws } from '../api/types';

const T = (id: string, title: string, status: TaskSummary['status'], stage: string | null, v = 1): TaskSummary => ({ id, title, status, current_stage: stage, pipeline_version: v });

/** Workspace coerente com a lista de tarefas e a tarefa em foco (como o servidor monta). */
function taskWs(tasks: TaskSummary[], activeId: string | null): Ws {
  const t = tasks.find((x) => x.id === activeId) ?? null;
  const stageId = !t ? 'fim' : t.status === 'done' ? 'fim' : t.current_stage ?? 'fim';
  const base = makeWs({ stageId });
  const list = tasks.map((x) => ({ ...x, active: x.id === activeId }));
  if (!t) return { ...base, tasks: list, task: null, stage: null, pipeline: null, next_stage: null, claude_code: null, last_handoff: null };
  return { ...base, tasks: list, task: { id: t.id, title: t.title, status: t.status, current_stage: t.current_stage, pipeline_version: t.pipeline_version ?? 1 } };
}

interface World { tasks: TaskSummary[]; active: string | null; gate?: Promise<void> }

function setup(init: Partial<World> = {}) {
  const world: World = { tasks: [T('T-001', 'MVP', 'closed', 'implementacao'), T('T-002', 'Ajustes', 'open', 'uiux'), T('T-004', 'Antiga', 'done', null)], active: 'T-002', ...init };
  const ws = () => taskWs(world.tasks, world.active);
  const server = new FakeServer()
    .on('GET', '/api/projects', { projects: [{ slug: 'demo', name: 'Demo', path: '/w/demo', available: true, last_access: new Date().toISOString(), active_task: null }, { slug: 'outro', name: 'Outro', path: '/w/outro', available: true, last_access: new Date().toISOString(), active_task: null }], last: 'demo' })
    .on('GET', '/api/projects/demo/workspace', () => ws())
    .on('POST', '/api/projects/demo/pack', () => makePack())
    .on('POST', '/api/projects/demo/tasks', async ({ body }) => {
      await world.gate;
      const id = `T-${String(world.tasks.length + 10)}`;
      world.tasks = [...world.tasks, T(id, body.title, 'open', 'previa')];
      world.active = id;
      return res(201, { task: { id }, workspace: ws() });
    })
    .on('POST', /\/api\/projects\/demo\/tasks\/(T-\d+)\/close/, async ({ match }) => {
      await world.gate;
      world.tasks = world.tasks.map((x) => (x.id === match[1] ? { ...x, status: 'closed' as const } : x));
      world.active = world.tasks.find((x) => x.status === 'open')?.id ?? null;
      return ws();
    })
    .on('POST', /\/api\/projects\/demo\/tasks\/(T-\d+)\/reopen/, async ({ match }) => {
      await world.gate;
      world.tasks = world.tasks.map((x) => (x.id === match[1] ? { ...x, status: 'open' as const, current_stage: x.current_stage ?? 'implementacao' } : x));
      world.active = match[1];
      return ws();
    })
    .on('POST', /\/api\/projects\/demo\/tasks\/(T-\d+)\/focus/, ({ match }) => { world.active = match[1]; return ws(); })
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  const writeText = installClipboard();
  window.history.replaceState({}, '', '/?project=demo');
  render(<AppShell />);
  return { world, server, writeText };
}
const openSwitcher = async () => {
  await screen.findByRole('region', { name: 'Ação da etapa' });
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  return screen.findByRole('dialog');
};
const gate = () => { let open!: () => void; const p = new Promise<void>((r) => (open = r)); return { p, open }; };

beforeEach(() => FakeEventSource.reset());

describe('QuickSwitcher — ciclo completo de tarefas', () => {
  it('grupos corretos; opção única por ação; sem botões aninhados; aria-activedescendant válido; em foco não acionável', async () => {
    setup();
    const dlg = await openSwitcher();
    const list = within(dlg).getByRole('listbox');
    const opts = within(list).getAllByRole('option');
    expect(opts.map((o) => o.id)).toEqual(['qs-new', 'qs-task-T-002', 'qs-task-T-001', 'qs-task-T-004', 'qs-proj-demo', 'qs-proj-outro']);
    expect(within(dlg).getByText('ABERTAS')).toBeInTheDocument();
    expect(within(dlg).getByText('ENCERRADAS / CONCLUÍDAS')).toBeInTheDocument();
    expect(within(dlg).getByText('PROJETOS')).toBeInTheDocument();
    expect(opts.every((o) => o.querySelector('button') === null)).toBe(true);
    const em = opts[1];
    expect(em).toHaveAttribute('aria-disabled', 'true');
    expect(em).toHaveTextContent('Em foco');
    expect(opts[2]).toHaveTextContent('Encerrada');
    expect(opts[2]).toHaveTextContent('Reabrir tarefa');
    expect(opts[3]).toHaveTextContent('Concluída');
    expect(opts[3]).toHaveTextContent('Reabrir última etapa');
    const input = within(dlg).getByRole('combobox');
    expect(input).toHaveFocus();
    expect(document.getElementById(input.getAttribute('aria-activedescendant')!)).not.toBeNull();
    expect(opts[0]).toHaveAttribute('aria-selected', 'true'); // primeira opção acionável
    // setas ignoram desabilitadas: ↓ pula a tarefa em foco
    await userEvent.keyboard('{ArrowDown}');
    expect(input.getAttribute('aria-activedescendant')).toBe('qs-task-T-001');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(input.getAttribute('aria-activedescendant')).toBe('qs-new'); // sem índice negativo
  });

  it('busca por ID, título e estado; "Nova tarefa" continua acessível; sem resultados mostra estado vazio', async () => {
    setup();
    const dlg = await openSwitcher();
    const input = within(dlg).getByRole('combobox');
    await userEvent.type(input, 'T-004');
    expect(within(dlg).getAllByRole('option').map((o) => o.id)).toEqual(['qs-new', 'qs-task-T-004']);
    await userEvent.clear(input);
    await userEvent.type(input, 'encerrada');
    expect(within(dlg).getAllByRole('option').map((o) => o.id)).toEqual(['qs-new', 'qs-task-T-001']);
    await userEvent.clear(input);
    await userEvent.type(input, 'ajustes');
    expect(within(dlg).getAllByRole('option').map((o) => o.id)).toEqual(['qs-new', 'qs-task-T-002']);
    await userEvent.clear(input);
    await userEvent.type(input, 'zzzz');
    expect(within(dlg).getByText(/Nada encontrado/)).toBeInTheDocument();
    expect(within(dlg).getByRole('option', { name: /Nova tarefa/ })).toBeInTheDocument();
  });

  it('reabrir tarefa encerrada e concluída chama o endpoint da tarefa selecionada, fecha o seletor e avisa com a etapa real', async () => {
    const { server, writeText } = setup();
    let dlg = await openSwitcher();
    await userEvent.click(within(dlg).getByRole('option', { name: /T-001/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls.filter((c) => /\/reopen$/.test(c.path)).map((c) => c.path)).toEqual(['/api/projects/demo/tasks/T-001/reopen']);
    expect(await screen.findByText(/T-001 reaberta · /)).toBeInTheDocument();
    expect(screen.getAllByText(/T-001 · MVP/).length).toBeGreaterThan(0);

    dlg = await openSwitcher();
    await userEvent.click(within(dlg).getByRole('option', { name: /T-004/ }));
    expect(await screen.findByText('T-004 reaberta na última etapa.')).toBeInTheDocument();
    expect(server.calls.filter((c) => /\/reopen$/.test(c.path)).map((c) => c.path.split('/')[5])).toEqual(['T-001', 'T-004']);
    expect(writeText).not.toHaveBeenCalled(); // nunca copia sozinho
  });

  it('colocar outra tarefa aberta em foco usa /focus, sem remount que apague o estado', async () => {
    const { server } = setup({ tasks: [T('T-001', 'A', 'open', 'previa'), T('T-002', 'B', 'open', 'uiux')], active: 'T-002' });
    const dlg = await openSwitcher();
    await userEvent.click(within(dlg).getByRole('option', { name: /T-001/ }));
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/tasks/T-001/focus')).toBe(1));
    expect(await screen.findByText('T-001 em foco.')).toBeInTheDocument();
  });

  it('erro ao carregar projetos não parece lista vazia e oferece tentar de novo', async () => {
    const { server } = setup();
    server.on('GET', '/api/projects', () => res(500, { error: { code: 'internal', message: 'falhou feio' } }));
    const dlg = await openSwitcher();
    expect(await within(dlg).findByText('Não foi possível carregar os projetos')).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
    expect(within(dlg).queryByRole('option', { name: /Outro/ })).not.toBeInTheDocument();
  });
});

describe('TaskCreateForm — criação de tarefa', () => {
  const openForm = async () => {
    const dlg = await openSwitcher();
    await userEvent.click(within(dlg).getByRole('option', { name: /Nova tarefa/ }));
    return screen.findByRole('form', { name: 'Nova tarefa' });
  };

  it('abre no MESMO diálogo (nenhum segundo modal), foca o título; vazio/espaços não envia', async () => {
    setup();
    const form = await openForm();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByLabelText('Título *')).toHaveFocus();
    const submit = within(form).getByRole('button', { name: 'Criar tarefa' });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Título *'), '   ');
    expect(submit).toBeDisabled();
  });

  it('Enter no objetivo insere linha; Enter no título cria; objetivo multilinha chega ao backend; nova tarefa em foco; outras preservadas', async () => {
    const { server, writeText } = setup();
    await openForm();
    await userEvent.type(screen.getByLabelText('Objetivo (opcional)'), 'Linha 1{Enter}Linha 2');
    expect(screen.getByLabelText('Objetivo (opcional)')).toHaveValue('Linha 1\nLinha 2');
    expect(server.count('POST', '/api/projects/demo/tasks')).toBe(0); // Enter no objetivo não submete
    await userEvent.type(screen.getByLabelText('Título *'), '  Nova coisa  {Enter}');
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/tasks')).toBe(1));
    expect(server.last('POST', '/api/projects/demo/tasks')!.body).toEqual({ title: 'Nova coisa', goal: 'Linha 1\nLinha 2' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText(/T-13 criada e em foco\./)).toBeInTheDocument();
    expect(screen.getAllByText(/T-13 · Nova coisa/).length).toBeGreaterThan(0);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('sem objetivo o campo é omitido do corpo', async () => {
    const { server } = setup();
    await openForm();
    await userEvent.type(screen.getByLabelText('Título *'), 'Só título{Enter}');
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/tasks')).toBe(1));
    expect(server.last('POST', '/api/projects/demo/tasks')!.body).toEqual({ title: 'Só título' });
  });

  it('Voltar/Esc retornam à lista preservando a busca e o rascunho', async () => {
    setup();
    let dlg = await openSwitcher();
    await userEvent.type(within(dlg).getByRole('combobox'), 'T-0');
    await userEvent.click(within(dlg).getByRole('option', { name: /Nova tarefa/ }));
    await userEvent.type(screen.getByLabelText('Título *'), 'Rascunho');
    await userEvent.keyboard('{Escape}'); // volta à lista, não fecha o seletor
    dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByRole('combobox')).toHaveValue('T-0');
    expect(within(dlg).getByRole('combobox')).toHaveFocus();
    await userEvent.click(within(dlg).getByRole('option', { name: /Nova tarefa/ }));
    expect(screen.getByLabelText('Título *')).toHaveValue('Rascunho');
  });

  it('cancelar não cria tarefa', async () => {
    const { server } = setup();
    await openForm();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(server.count('POST', '/api/projects/demo/tasks')).toBe(0);
    expect(within(await screen.findByRole('dialog')).getByRole('combobox')).toBeInTheDocument();
  });

  it('Enter e clique repetidos geram uma única criação', async () => {
    const g = gate();
    const { server } = setup({ gate: g.p });
    await openForm();
    await userEvent.type(screen.getByLabelText('Título *'), 'Uma vez');
    await userEvent.keyboard('{Enter}{Enter}');
    fireEvent.submit(screen.getByRole('form', { name: 'Nova tarefa' }));
    await flush();
    expect(server.count('POST', '/api/projects/demo/tasks')).toBe(1);
    act(() => g.open());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.count('POST', '/api/projects/demo/tasks')).toBe(1);
  });

  it('erro definitivo mantém título e objetivo, mostra mensagem inline e permite corrigir', async () => {
    const { server } = setup();
    server.on('POST', '/api/projects/demo/tasks', () => res(422, { error: { code: 'bad_args', message: 'Título inválido.' } }));
    await openForm();
    await userEvent.type(screen.getByLabelText('Objetivo (opcional)'), 'Meu objetivo');
    await userEvent.type(screen.getByLabelText('Título *'), 'Ruim{Enter}');
    expect(await screen.findByText('Título inválido.')).toBeInTheDocument();
    expect(screen.getByLabelText('Título *')).toHaveValue('Ruim');
    expect(screen.getByLabelText('Objetivo (opcional)')).toHaveValue('Meu objetivo');
  });

  it('resposta perdida: não repete o POST, recarrega o estado e orienta conferir', async () => {
    const { server } = setup();
    server.on('POST', '/api/projects/demo/tasks', () => netError());
    await openForm();
    const before = server.count('GET', '/api/projects/demo/workspace');
    await userEvent.type(screen.getByLabelText('Título *'), 'Sem resposta{Enter}');
    expect(await screen.findByText(/Não repeti o envio/)).toBeInTheDocument();
    expect(server.count('POST', '/api/projects/demo/tasks')).toBe(1);
    await waitFor(() => expect(server.count('GET', '/api/projects/demo/workspace')).toBeGreaterThan(before));
    expect(screen.getByLabelText('Título *')).toHaveValue('Sem resposta');
  });

  it('Ctrl+V no título/objetivo é colagem normal: HANDOFF não é ingerido e o evento não é cancelado', async () => {
    const { server } = setup({ tasks: [T('T-002', 'Ajustes', 'open', 'uiux')], active: 'T-002' });
    server.on('POST', '/api/projects/demo/ingest', () => ({ ok: true }));
    await openForm();
    const env = '<!-- HANDOFF:START -->\n---\nproject: demo\n---\n## A\nx\n<!-- HANDOFF:END -->';
    for (const el of [screen.getByLabelText('Título *'), screen.getByLabelText('Objetivo (opcional)')]) {
      el.focus();
      const notCancelled = fireEvent.paste(el, { clipboardData: { getData: () => env } });
      expect(notCancelled).toBe(true); // sem preventDefault: colagem nativa
    }
    await flush();
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(0);
  });
});

describe('Encerrar tarefa', () => {
  const openMenu = async () => {
    await screen.findByRole('region', { name: 'Ação da etapa' });
    await userEvent.click(screen.getByRole('button', { name: 'Ações da tarefa' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Encerrar tarefa' }));
    return screen.findByRole('dialog');
  };

  it('menu só para tarefa aberta; confirmação identifica a tarefa, foca em Cancelar e cancelar mantém tudo', async () => {
    const { server } = setup();
    const dlg = await openMenu();
    expect(within(dlg).getByText('T-002 · Ajustes')).toBeInTheDocument();
    expect(within(dlg).getByText(/O progresso e o histórico serão preservados/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancelar' }));
    expect(server.count('POST', /\/close$/)).toBe(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('confirmar chama /close da tarefa mostrada; o toast só aparece depois da confirmação do servidor', async () => {
    const g = gate();
    const { server } = setup({ gate: g.p });
    const dlg = await openMenu();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Encerrar tarefa' }));
    expect(screen.queryByText(/T-002 encerrada/)).not.toBeInTheDocument(); // ainda não confirmou
    // em voo: Esc e segundo clique não fecham nem duplicam
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Encerrar tarefa' }));
    act(() => g.open());
    expect(await screen.findByText('T-002 encerrada. Você pode reabri-la pelo Ctrl+K.')).toBeInTheDocument();
    expect(server.calls.filter((c) => /\/close$/.test(c.path)).map((c) => c.path)).toEqual(['/api/projects/demo/tasks/T-002/close']);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('se a tarefa em foco mudar por fora antes de confirmar, a ação é invalidada (nunca encerra outra)', async () => {
    const { world, server } = setup({ tasks: [T('T-001', 'A', 'open', 'previa'), T('T-002', 'B', 'open', 'uiux')], active: 'T-002' });
    await openMenu();
    world.active = 'T-001';
    act(() => FakeEventSource.current.emit('changed', { kinds: ['task'] }));
    expect(await screen.findByText(/nada foi encerrado/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(server.count('POST', /\/close$/)).toBe(0);
  });
});

describe('Estados: sem tarefa, concluída e encerrada', () => {
  it('encerrada: "Tarefa encerrada" (nunca concluída), Reabrir tarefa é o CTA e colar HANDOFF é ignorado', async () => {
    const { server } = setup({ tasks: [T('T-001', 'MVP', 'closed', 'implementacao')], active: 'T-001' });
    const card = await screen.findByRole('region', { name: 'Ação da etapa' });
    expect(within(card).getByText('Tarefa encerrada')).toBeInTheDocument();
    expect(within(card).queryByText(/concluíd/i)).not.toBeInTheDocument();
    expect(within(card).getByText(/Última etapa: Implementação/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ações da tarefa' })).not.toBeInTheDocument(); // encerrar só para aberta
    fireEvent.paste(document.body, { clipboardData: { getData: () => '<!-- HANDOFF:START -->x<!-- HANDOFF:END -->' } });
    await flush();
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(0);
    await userEvent.click(within(card).getByRole('button', { name: 'Reabrir tarefa' }));
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/tasks/T-001/reopen')).toBe(1));
    expect(await screen.findByText(/T-001 reaberta · /)).toBeInTheDocument();
  });

  it('concluída: "+ Nova tarefa" é o CTA e expande o formulário DENTRO do card (sem modal); cancelar restaura', async () => {
    setup({ tasks: [T('T-004', 'Feita', 'done', null)], active: 'T-004' });
    const card = await screen.findByRole('region', { name: 'Ação da etapa' });
    expect(within(card).getByText(/Tarefa concluída/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: '+ Nova tarefa' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(card).getByLabelText('Título *')).toHaveFocus();
    await userEvent.click(within(card).getByRole('button', { name: 'Cancelar' }));
    expect(within(card).getByText(/Tarefa concluída/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Ver histórico' })).toBeInTheDocument();
  });

  it('sem tarefa em foco: usa "Nenhuma tarefa em foco" e oferece selecionar existente só quando há tarefas', async () => {
    setup({ tasks: [T('T-001', 'MVP', 'closed', 'implementacao')], active: null });
    const card = await screen.findByRole('region', { name: 'Ação da etapa' });
    expect(within(card).getByText('Nenhuma tarefa em foco')).toBeInTheDocument();
    expect(within(card).getByText(/Crie uma tarefa para continuar/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Selecionar tarefa existente/ })).toBeInTheDocument();
    expect(within(card).getByLabelText('Título *')).toBeInTheDocument();
  });

  it('sem nenhuma tarefa cadastrada: "primeira tarefa" e sem atalho para selecionar', async () => {
    setup({ tasks: [], active: null });
    const card = await screen.findByRole('region', { name: 'Ação da etapa' });
    expect(within(card).getByText(/Crie a primeira tarefa/)).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /Selecionar tarefa existente/ })).not.toBeInTheDocument();
  });
});

describe('Concorrência de contexto (D-050)', () => {
  it('durante criar em voo: Ctrl+K não abre outro seletor e colar HANDOFF não ingere', async () => {
    const g = gate();
    const { server } = setup({ gate: g.p });
    const dlg = await openSwitcher();
    await userEvent.click(within(dlg).getByRole('option', { name: /Nova tarefa/ }));
    await userEvent.type(screen.getByLabelText('Título *'), 'Em voo{Enter}');
    await waitFor(() => expect(server.count('POST', '/api/projects/demo/tasks')).toBe(1));
    server.on('POST', '/api/projects/demo/ingest', () => ({ ok: true }));
    fireEvent.paste(document.body, { clipboardData: { getData: () => '<!-- HANDOFF:START -->x<!-- HANDOFF:END -->' } });
    await flush();
    expect(server.count('POST', '/api/projects/demo/ingest')).toBe(0);
    act(() => g.open());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('com ingestão em voo: botão do cabeçalho desabilitado e Ctrl+K ignorado', async () => {
    const g = gate();
    const { server } = setup({ tasks: [T('T-002', 'Ajustes', 'open', 'uiux')], active: 'T-002' });
    server.on('POST', '/api/projects/demo/ingest', async () => { await g.p; return { ok: true, file: 'f', stage: 'uiux', to: 'implementacao', decisions: [], warnings: [], workspace: taskWs([T('T-002', 'Ajustes', 'open', 'implementacao')], 'T-002') }; });
    await screen.findByRole('button', { name: /^Copiar pacote/ });
    fireEvent.paste(document.body, { clipboardData: { getData: () => '<!-- HANDOFF:START -->\n---\nproject: demo\n---\n## A\nx\n<!-- HANDOFF:END -->' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /^Trocar projeto ou tarefa/ })).toBeDisabled());
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ações da tarefa' })).toBeDisabled();
    act(() => g.open());
    await waitFor(() => expect(screen.getByRole('button', { name: /^Trocar projeto ou tarefa/ })).toBeEnabled());
  });

  it('criar tarefa prepara o pacote e leva o foco ao CTA, sem copiar nada', async () => {
    const { writeText } = setup();
    const dlg = await openSwitcher();
    await userEvent.click(within(dlg).getByRole('option', { name: /Nova tarefa/ }));
    await userEvent.type(screen.getByLabelText('Título *'), 'Foco{Enter}');
    const cta = await screen.findByRole('button', { name: /^Copiar pacote/ });
    await waitFor(() => expect(cta).toHaveFocus());
    expect(writeText).not.toHaveBeenCalled();
  });
});
