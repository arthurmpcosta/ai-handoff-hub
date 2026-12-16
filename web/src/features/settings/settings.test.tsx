import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from '../../app/AppShell';
import { FakeEventSource, FakeServer, installClipboard, makeSettings, makeWs, makePack, res, netError } from '../../test/fake';
import { buildSet, draftFromDoc, rebase, validate } from './draft';

const P = (slug: string, name: string) => ({ slug, name, path: `/w/${slug}`, available: true, last_access: new Date().toISOString(), active_task: null });

function setup(url: string, doc = makeSettings(), put?: (b: any) => any) {
  window.history.replaceState({}, '', url);
  const server = new FakeServer()
    .on('GET', '/api/projects', { projects: [P('alpha', 'Alpha'), P('demo', 'Demo')], last: 'demo' })
    .on('GET', '/api/projects/demo/workspace', () => makeWs({ stageId: 'uiux' }))
    .on('POST', '/api/projects/demo/pack', () => makePack())
    .on('GET', '/api/projects/demo/tasks', { tasks: [], active: null })
    .on('GET', '/api/settings', () => doc)
    .on('PUT', '/api/settings', ({ body }) => (put ? put(body) : makeSettings({ ...doc, sha256: 'h2' })))
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  installClipboard();
  render(<AppShell />);
  return server;
}
const openGear = async () => { await userEvent.click(await screen.findByRole('button', { name: 'Configurações globais' })); return screen.findByRole('dialog', { name: 'Configurações globais' }); };
const save = () => screen.getByRole('button', { name: 'Salvar configurações' });
beforeEach(() => { FakeEventSource.reset(); });

describe('draft (puro)', () => {
  it('buildSet envia só seções alteradas; editor auto → null; tool_urls completo e sem vazios', () => {
    const base = makeSettings({ tool_urls: { default: { gemini: 'https://g.example/' }, projects: { outro: { chatgpt: 'https://c.example/' } } } });
    const d = draftFromDoc(base);
    d.editorMode = 'auto'; d.projects.demo = { gemini: 'https://p.example/', 'claude-web': '  ' };
    expect(buildSet(base, d)).toEqual({ tool_urls: { default: { gemini: 'https://g.example/' }, projects: { outro: { chatgpt: 'https://c.example/' }, demo: { gemini: 'https://p.example/' } } } });
    const b2 = makeSettings({ editor: ['code'] }); const d2 = draftFromDoc(b2); d2.editorMode = 'auto';
    expect(buildSet(b2, d2)).toEqual({ editor: null });
  });
  it('validate: https, executável .cmd no Windows, argumento vazio; argumentos com espaço intactos', () => {
    const d = draftFromDoc(makeSettings()); d.editorMode = 'custom'; d.editorArgs = ['C:\\x\\e.cmd', 'a b', ''];
    d.global = { gemini: 'http://x.example' };
    const e = validate(d, 'Win32');
    expect(e.fields['editor:0']).toMatch(/\.cmd/); expect(e.fields['editor:2']).toBeTruthy(); expect(e.fields['url:g:gemini']).toBeTruthy();
    expect(draftFromDoc(makeSettings({ editor: ['e.exe', 'a b'] })).editorArgs).toEqual(['e.exe', 'a b']);
  });
  it('rebase mantém só minhas seções sobre o disco novo', () => {
    const base = makeSettings(); const d = draftFromDoc(base); d.webEnabled = true;
    const cur = makeSettings({ sha256: 'h9', notifications: { external_ingest: false, inbox_ready: true } });
    const r = rebase(base, d, cur);
    expect(r.webEnabled).toBe(true); expect(r.notifications.external_ingest).toBe(false);
  });
});

describe('SettingsDrawer', () => {
  it('abre pelo Picker e pelo Workspace; rascunho compartilhado entre abas; salvar envia só o alterado', async () => {
    const server = setup('/');
    await openGear();
    await userEvent.click(screen.getByRole('tab', { name: 'Avisos' }));
    await userEvent.click(screen.getByLabelText('Novo handoff válido na Inbox'));
    await userEvent.click(screen.getByRole('tab', { name: 'Web' }));
    await userEvent.click(screen.getByLabelText(/Permitir envio de handoffs/));
    await userEvent.click(screen.getByRole('tab', { name: 'Avisos' }));
    expect(screen.getByLabelText('Novo handoff válido na Inbox')).not.toBeChecked();
    await userEvent.click(save());
    await waitFor(() => expect(server.last('PUT', '/api/settings')?.body).toEqual({ base_sha256: 'h1', set: { notifications: { external_ingest: true, inbox_ready: false }, web_integration: { enabled: true } } }));
    expect(await screen.findByText('Configurações salvas.')).toBeInTheDocument();
  });

  it('Workspace: engrenagem abre; sem URL mostra "Configurar link" que abre na aba Links com escopo do projeto', async () => {
    setup('/?project=demo');
    await screen.findByRole('region', { name: 'Ação da etapa' });
    await userEvent.click(await screen.findByRole('button', { name: 'Configurar link' }));
    await screen.findByRole('dialog', { name: 'Configurações globais' });
    expect(await screen.findByRole('tab', { name: 'Links', selected: true })).toBeInTheDocument();
    expect(await screen.findByLabelText('Escopo')).toHaveValue('p:demo');
  });

  it('URL inválida bloqueia salvar e marca a aba; override removido volta a herdar', async () => {
    const doc = makeSettings({ tool_urls: { default: { gemini: 'https://g.example/' }, projects: { demo: { gemini: 'https://p.example/' } } } });
    const server = setup('/?project=demo', doc);
    await screen.findByRole('region', { name: 'Ação da etapa' });
    await userEvent.click(screen.getByRole('button', { name: 'Configurações globais' }));
    await userEvent.click(await screen.findByRole('tab', { name: 'Links' }));
    await userEvent.selectOptions(await screen.findByLabelText('Escopo'), 'p:demo');
    await userEvent.type(screen.getByLabelText('ChatGPT'), 'http://inseguro.example');
    expect(await screen.findByText('Use uma URL https:// válida.')).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('ChatGPT'));
    await userEvent.click(screen.getAllByRole('button', { name: 'Remover configuração específica' })[0]);
    expect(screen.getByText('Herdando o padrão global.')).toBeInTheDocument();
    await userEvent.click(save());
    await waitFor(() => expect(server.last('PUT', '/api/settings')?.body.set).toEqual({ tool_urls: { default: { gemini: 'https://g.example/' }, projects: {} } }));
  });

  it('conflito 409 preserva o rascunho e oferece comparar/reaplicar sem trocar o hash sozinho', async () => {
    const cur = makeSettings({ sha256: 'h5', notifications: { external_ingest: false, inbox_ready: true } });
    const server = setup('/', makeSettings(), () => res(409, { error: { code: 'settings_changed', message: 'mudou', details: { current: cur } } }));
    await openGear();
    await userEvent.click(screen.getByRole('tab', { name: 'Web' }));
    await userEvent.click(screen.getByLabelText(/Permitir envio de handoffs/));
    await userEvent.click(save());
    expect(await screen.findByRole('button', { name: 'Ocultar comparação' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Permitir envio de handoffs/)).toBeChecked();
    expect(server.count('PUT', '/api/settings')).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Reaplicar minhas alterações sobre a versão atual' }));
    await userEvent.click(save());
    await waitFor(() => expect(server.count('PUT', '/api/settings')).toBe(2));
    expect(server.last('PUT', '/api/settings')?.body.base_sha256).toBe('h5');
  });

  it('JSON inválido: somente leitura, sem salvar, com tentar novamente', async () => {
    setup('/', makeSettings({ parse_error: 'inválido' }));
    await openGear();
    expect(await screen.findByText(/contém JSON inválido/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar configurações' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument();
  });

  it('falha de rede no PUT mantém o rascunho e avisa', async () => {
    setup('/', makeSettings(), () => netError());
    await openGear();
    await userEvent.click(screen.getByRole('tab', { name: 'Web' }));
    await userEvent.click(screen.getByLabelText(/Permitir envio de handoffs/));
    await userEvent.click(save());
    expect(await screen.findByText(/Sem resposta do servidor/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Permitir envio de handoffs/)).toBeChecked();
  });

  it('SSE: eco com o mesmo hash é ignorado; externo com rascunho limpo recarrega; sujo mostra conflito', async () => {
    let doc = makeSettings();
    const server = setup('/', doc);
    server.on('GET', '/api/settings', () => doc);
    await openGear();
    await screen.findByRole('tab', { name: 'Geral' });
    const n = server.count('GET', '/api/settings');
    FakeEventSource.current.emit('settings', { sha256: 'h1' });
    await new Promise((r) => setTimeout(r, 20));
    expect(server.count('GET', '/api/settings')).toBe(n);
    doc = makeSettings({ sha256: 'h7', web_integration: { enabled: true } });
    FakeEventSource.current.emit('settings', { sha256: 'h7' });
    await userEvent.click(screen.getByRole('tab', { name: 'Web' }));
    await waitFor(() => expect(screen.getByLabelText(/Permitir envio de handoffs/)).toBeChecked());
    // sujo
    await userEvent.click(screen.getByRole('tab', { name: 'Avisos' }));
    await userEvent.click(screen.getByLabelText('Handoff ingerido externamente'));
    doc = makeSettings({ sha256: 'h8', web_integration: { enabled: true }, notifications: { external_ingest: true, inbox_ready: false } });
    FakeEventSource.current.emit('settings', { sha256: 'h8' });
    expect(await screen.findByRole('button', { name: 'Comparar alterações' })).toBeInTheDocument();
  });

  it('fechar com alterações pede confirmação; permissão só é pedida por clique explícito', async () => {
    const req = vi.fn(async () => 'granted');
    (globalThis as any).Notification = Object.assign(function () {}, { permission: 'default', requestPermission: req });
    setup('/');
    const dlg = await openGear();
    await userEvent.click(screen.getByRole('tab', { name: 'Avisos' }));
    await userEvent.click(screen.getByLabelText('Handoff ingerido externamente'));
    await userEvent.click(screen.getByLabelText('Novo handoff válido na Inbox'));
    expect(req).not.toHaveBeenCalled();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Fechar' }));
    expect(await screen.findByText('Alterações não salvas', { selector: 'h2' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    await userEvent.click(screen.getByRole('button', { name: 'Permitir notificações' }));
    expect(req).toHaveBeenCalledTimes(1);
    delete (globalThis as any).Notification;
  });
});
