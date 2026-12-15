import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Workspace } from './Workspace';
import { PackXRay } from './PackXRay';
import { ToastProvider } from '../../components/ui/Toast';
import { FakeEventSource, FakeServer, installClipboard, makePack, makeWs } from '../../test/fake';
import { EMPTY_FILTERS, buildCatalog, filtersSig, literalPattern, normalizeFilters } from './packFilters';
import type { PackResult } from '../../api/types';

const BREAKDOWN = { state: 10, decisions: 20, last_handoff: 30, diff: 0, files: 300, template: 5 };
const FILES = Array.from({ length: 30 }, (_, i) => ({ path: `src/f${String(i).padStart(2, '0')}.js`, tokens: 100 - i }));
const rich = (over: Partial<PackResult> = {}) => makePack({ files: FILES, breakdown: BREAKDOWN, omitted: [{ path: 'big.bin', reason: 'binary' }, { path: 'huge.log', reason: 'size' }], excluded: [], unknown_excludes: [], diff: { profile: true, included: true }, tokens: 400, ...over });

describe('packFilters (puro)', () => {
  it('assinatura independe da ordem, duplicatas, barras e ./', () => {
    const a = filtersSig({ excludedFiles: ['b/x.js', './a\\y.js', 'b/x.js'], diffOff: false });
    const b = filtersSig({ excludedFiles: ['a/y.js', 'b/x.js'], diffOff: false });
    expect(a).toBe(b);
    expect(normalizeFilters({ excludedFiles: [' '], diffOff: true }).excludedFiles).toEqual([]);
  });
  it('literalPattern escapa metacaracteres e recusa caminhos sem conversão segura', () => {
    expect(literalPattern('web/src/[id]/page(1).tsx')).toBe('web/src/\\[id\\]/page\\(1\\).tsx');
    expect(literalPattern('a/*.js')).toBeNull();
    expect(literalPattern('../x')).toBeNull();
    expect(literalPattern('/abs')).toBeNull();
  });
  it('catálogo mantém excluídos com a estimativa real e ordena por tokens', () => {
    const p = rich({ files: [{ path: 'a', tokens: 5 }, { path: 'b', tokens: 9 }], excluded: [{ path: 'c', tokens: 50 }] });
    expect(buildCatalog(p, { excludedFiles: ['c'], diffOff: false }).map((i) => [i.path, i.included])).toEqual([['c', false], ['b', true], ['a', true]]);
  });
});

function xray(pack: PackResult | null, over: Partial<Parameters<typeof PackXRay>[0]> = {}) {
  const props = { pack, filters: EMPTY_FILTERS, fresh: true, disabled: false, profile: 'default', onToggleFile: vi.fn(), onDiffOff: vi.fn(), onRestore: vi.fn(), onMakePermanent: vi.fn(), ...over };
  render(<PackXRay {...props} />);
  return props;
}

describe('PackXRay', () => {
  it('nasce recolhido e expande com 6 linhas de composição', async () => {
    xray(rich());
    const btn = screen.getByRole('button', { name: /Raio-X do pacote/ });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Composição do pacote')).toBeNull();
    await userEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelectorAll('[data-block]')).toHaveLength(6);
  });
  it('lista inicial limitada, "Mostrar mais" e busca', async () => {
    xray(rich());
    await userEvent.click(screen.getByRole('button', { name: /Raio-X do pacote/ }));
    expect(screen.getAllByRole('checkbox').filter((c) => c.getAttribute('role') !== 'switch')).toHaveLength(8);
    await userEvent.click(screen.getByRole('button', { name: /Mostrar mais/ }));
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(9);
    await userEvent.type(screen.getByRole('searchbox'), 'f07');
    expect(screen.getByText(/f07\.js/)).toBeInTheDocument();
    expect(screen.queryByText(/f08\.js/)).toBeNull();
  });
  it('omitidos por tamanho e binário aparecem; sem breakdown → "Composição indisponível"', async () => {
    xray(rich());
    await userEvent.click(screen.getByRole('button', { name: /Raio-X do pacote/ }));
    await userEvent.click(screen.getByRole('button', { name: /Arquivos omitidos \(2\)/ }));
    expect(screen.getByText(/big\.bin/)).toBeInTheDocument();
    expect(screen.getByText('arquivo binário')).toBeInTheDocument();
    expect(screen.getByText(/huge\.log/)).toBeInTheDocument();
  });
  it('sem dado do servidor não inventa zeros', async () => {
    xray(makePack());
    await userEvent.click(screen.getByRole('button', { name: /Raio-X do pacote/ }));
    expect(screen.getByText('Composição indisponível.')).toBeInTheDocument();
  });
  it('diff desabilitado quando o perfil não inclui diff', async () => {
    xray(rich({ diff: { profile: false, included: false } }));
    await userEvent.click(screen.getByRole('button', { name: /Raio-X do pacote/ }));
    expect(screen.getByRole('switch', { name: /Incluir alterações Git/ })).toBeDisabled();
  });
  it('exclusões sem correspondência são sinalizadas e "Tornar permanente" entrega proposta literal', async () => {
    const p = xray(rich({ excluded: [{ path: 'src/x[1].js', tokens: 7 }] }), { filters: { excludedFiles: ['src/x[1].js', 'sumiu.js'], diffOff: true } });
    await userEvent.click(screen.getByRole('button', { name: /Raio-X do pacote/ }));
    expect(screen.getByText(/não casam com nenhum arquivo atual/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tornar permanente' }));
    expect(p.onMakePermanent).toHaveBeenCalledWith({ profile: 'default', diffOff: true, items: [{ path: 'src/x[1].js', pattern: 'src/x\\[1\\].js' }, { path: 'sumiu.js', pattern: 'sumiu.js' }] });
    await userEvent.click(screen.getByRole('button', { name: 'Restaurar padrão' }));
    expect(p.onRestore).toHaveBeenCalled();
  });
});

beforeEach(() => FakeEventSource.reset());

function setupWs() {
  const ws = makeWs({ stageId: 'uiux' });
  const packs: ((b: any) => PackResult)[] = [];
  const server = new FakeServer()
    .on('GET', '/api/projects/demo/workspace', () => ws)
    .on('POST', '/api/projects/demo/pack', ({ body }) => {
      const ex: string[] = body?.exclude_files ?? [];
      return rich({ files: FILES.filter((f) => !ex.includes(f.path)), excluded: FILES.filter((f) => ex.includes(f.path)), tokens: 1500 - ex.length * 10, text: `PACOTE-${ex.length}` });
    })
    .on('POST', '/api/projects/demo/dropzone', ({ body }) => ({ path: '/dz/demo.md', prompt: 'PROMPT', tokens: 1, exclude_files: body?.exclude_files }))
    .install();
  FakeEventSource.reset();
  (globalThis as any).EventSource = FakeEventSource;
  const writeText = installClipboard();
  render(<ToastProvider><Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} /></ToastProvider>);
  return { server, writeText, packs };
}

describe('Raio-X no Workspace', () => {
  it('excluir arquivo refaz o pacote com exclude_files, nunca escreve no clipboard e restaura o padrão', async () => {
    const { server, writeText } = setupWs();
    await userEvent.click(await screen.findByRole('button', { name: /Raio-X do pacote/ }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /src\/f00\.js/ }));
    await waitFor(() => expect(server.last('POST', '/api/projects/demo/pack')!.body.exclude_files).toEqual(['src/f00.js']), { timeout: 2000 });
    expect(writeText).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Restaurar padrão' }));
    await waitFor(() => expect(server.last('POST', '/api/projects/demo/pack')!.body.exclude_files ?? []).toEqual([]), { timeout: 2000 });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('Dropzone usa exatamente os mesmos filtros do pacote', async () => {
    const { server } = setupWs();
    await userEvent.click(await screen.findByRole('button', { name: /Raio-X do pacote/ }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /src\/f01\.js/ }));
    await waitFor(() => expect(server.last('POST', '/api/projects/demo/pack')!.body.exclude_files).toEqual(['src/f01.js']), { timeout: 2000 });
    const save = await screen.findByRole('button', { name: /Salvar na Dropzone/ });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(server.last('POST', '/api/projects/demo/dropzone')!.body.exclude_files).toEqual(['src/f01.js']));
  });
});

describe('Recalculo e concorrência (D-076)', () => {
  it('ao mudar filtro o CTA desabilita na hora e resposta antiga é descartada', async () => {
    const ws = makeWs({ stageId: 'uiux' });
    let release: (() => void) | null = null;
    let n = 0;
    const server = new FakeServer()
      .on('GET', '/api/projects/demo/workspace', () => ws)
      .on('POST', '/api/projects/demo/pack', async ({ body }) => {
        const ex: string[] = body?.exclude_files ?? [];
        n++;
        if (ex.length === 1 && n === 2) await new Promise<void>((r) => { release = r; }); // 1ª exclusão: resposta lenta
        return rich({ tokens: 300, files: FILES.filter((f) => !ex.includes(f.path)), excluded: FILES.filter((f) => ex.includes(f.path)), text: `PACOTE-${ex.length}` });
      })
      .install();
    FakeEventSource.reset();
    (globalThis as any).EventSource = FakeEventSource;
    const writeText = installClipboard();
    render(<ToastProvider><Workspace slug="demo" themePref="system" onCycleTheme={() => {}} onOpenSwitcher={() => {}} onOpenProject={() => {}} onMissing={() => {}} /></ToastProvider>);
    await userEvent.click(await screen.findByRole('button', { name: /Raio-X do pacote/ }));
    await userEvent.click(await screen.findByRole('checkbox', { name: /src\/f00\.js/ }));
    await waitFor(() => expect(release).not.toBeNull(), { timeout: 2000 });
    expect(screen.getAllByText(/Preparando pacote/).length).toBeGreaterThan(0);
    expect(writeText).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('checkbox', { name: /src\/f01\.js/ })); // segundo filtro enquanto o primeiro está em voo
    await waitFor(() => expect(server.last('POST', '/api/projects/demo/pack')!.body.exclude_files).toEqual(['src/f00.js', 'src/f01.js']), { timeout: 2000 });
    release!(); // a resposta antiga chega por último e não pode vencer
    await waitFor(() => expect(screen.queryAllByText(/Preparando pacote/).length).toBe(0), { timeout: 2000 });
    expect(screen.getByRole('checkbox', { name: /src\/f00\.js/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /src\/f01\.js/ })).not.toBeChecked();
  });
});
