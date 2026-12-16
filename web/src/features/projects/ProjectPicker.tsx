import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { ProjectListItem, RegistryEntry } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ActionMenu } from '../../components/ui/ActionMenu';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { Badge, EmptyState, Kbd, Notice, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { useProjectsEvents } from '../../hooks/useProjectsEvents';
import { fmtTime } from '../../lib/handoff';
import { SettingsButton, ThemeToggle } from '../workspace/WorkspaceHeader';
import type { ThemePref } from '../../hooks/useTheme';

const UNAVAILABLE: Record<string, string> = { missing: 'pasta indisponível', invalid: 'configuração inválida' };
const FILES_SAFE = 'Nenhum arquivo, tarefa, decisão, handoff ou Dropzone será apagado.';

/**
 * Raiz: recentes, último pré-selecionado, setas + Enter abrem. Cada linha tem um controle principal (selecionar/abrir) e, como
 * IRMÃO dele, o menu de ações (D-100): não há botão dentro de option. Remover da lista e Limpar indisponíveis só mexem no
 * registro global (D-086); a lista de candidatos a limpeza vem do servidor (D-090/D-109), nunca de `available:false`.
 */
export function ProjectPicker({ error, notice, themePref, onCycleTheme, onOpen, onNew, onOpenSettings }: {
  error?: string | null; notice?: string | null; themePref: ThemePref; onCycleTheme: () => void; onOpen: (slug: string) => void; onNew: () => void; onOpenSettings?: () => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<ProjectListItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ entry: ProjectListItem; busy: boolean; error: string | null } | null>(null);
  const [prune, setPrune] = useState<{ candidates: RegistryEntry[]; busy: boolean; error: string | null } | null>(null);
  const [pruneLoading, setPruneLoading] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'info' | 'warning'; text: string } | null>(null);
  const rows = useRef<Record<string, HTMLButtonElement | null>>({});
  const first = useRef(true);
  const inFlight = useRef(false);

  const reload = useCallback(async (): Promise<ProjectListItem[] | null> => {
    try {
      const r = await api.projects();
      setItems(r.projects);
      setLoadError(null);
      if (first.current) { first.current = false; setSel(r.last ?? r.projects[0]?.slug ?? null); }
      return r.projects;
    } catch (e) {
      if (first.current) setLoadError((e as Error).message); // listas já carregadas permanecem se um refresh falhar
      return null;
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useProjectsEvents(() => { void reload(); }); // outra aba ou a API alteraram o registro

  const shown = useMemo(() => (items ?? []).filter((p) => `${p.name} ${p.slug} ${p.path}`.toLowerCase().includes(q.toLowerCase())), [items, q]);
  useEffect(() => { if (shown.length && !shown.some((p) => p.slug === sel)) setSel((shown.find((p) => p.available) ?? shown[0]).slug); }, [shown, sel]);
  const selected = shown.find((p) => p.slug === sel);
  const pruneCount = (items ?? []).filter((p) => p.prune_candidate).length;

  const move = (d: number, focus = false) => {
    if (!shown.length) return;
    const i = Math.max(0, shown.findIndex((p) => p.slug === sel));
    const next = shown[(i + d + shown.length) % shown.length].slug;
    setSel(next);
    if (focus) rows.current[next]?.focus();
  };
  const onKey = (e: React.KeyboardEvent, fromRow = false) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1, fromRow); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1, fromRow); }
    else if (e.key === 'Enter' && selected?.available) { e.preventDefault(); onOpen(selected.slug); }
  };

  const confirmRemove = async () => {
    if (!removing || inFlight.current) return;
    inFlight.current = true;
    const { entry } = removing;
    setRemoving({ entry, busy: true, error: null });
    const finish = (list: ProjectListItem[] | null, text: string) => {
      setRemoving(null);
      toast(text);
      if (list) {
        // seleção reconciliada: próximo da lista filtrada (preferindo um disponível); nunca abre outro projeto sozinho
        const idx = shown.findIndex((p) => p.slug === entry.slug);
        const rest = shown.filter((p) => p.slug !== entry.slug && list.some((x) => x.slug === p.slug));
        const next = rest.slice(Math.max(0, idx)).find((p) => p.available) ?? rest.find((p) => p.available) ?? rest[Math.min(Math.max(0, idx), rest.length - 1)] ?? null;
        setSel(next?.slug ?? null);
      }
    };
    try {
      await api.removeProject(entry.slug);
      finish(await reload(), 'Projeto removido da lista. Seus arquivos foram preservados.');
    } catch (e) {
      if (e instanceof ApiError && e.isNetwork) {
        // resposta perdida: reconcilia pela lista real; nunca repete o DELETE sozinho
        const list = await reload();
        if (list && !list.some((p) => p.slug === entry.slug)) finish(list, 'Remoção confirmada depois de uma resposta perdida. Seus arquivos foram preservados.');
        else setRemoving({ entry, busy: false, error: list ? 'Sem resposta do servidor e o projeto ainda está na lista. Nada foi apagado; você pode tentar de novo.' : 'Sem resposta do servidor e não foi possível conferir a lista: o resultado é desconhecido. Atualize a página antes de repetir.' });
      } else if (e instanceof ApiError && e.code === 'unknown_project') {
        finish(await reload(), 'Este projeto já não estava na lista.');
      } else {
        setRemoving({ entry, busy: false, error: (e as Error).message });
      }
    } finally {
      inFlight.current = false;
    }
  };

  const openPrune = async () => {
    if (pruneLoading || inFlight.current) return;
    setPruneLoading(true);
    setResult(null);
    try {
      const r = await api.pruneProjects(); // prévia autoritativa: nada é alterado
      const list = r.candidates ?? [];
      if (!list.length) { setResult({ tone: 'info', text: 'Nada a limpar: nenhuma entrada está sem .ai-pipeline/project.json.' }); void reload(); }
      else setPrune({ candidates: list, busy: false, error: null });
    } catch (e) {
      setResult({ tone: 'warning', text: (e as Error).message });
    } finally {
      setPruneLoading(false);
    }
  };
  const confirmPrune = async () => {
    if (!prune || inFlight.current) return;
    inFlight.current = true;
    const shownSet = prune.candidates; // exatamente o conjunto que a pessoa viu e confirmou
    setPrune({ ...prune, busy: true, error: null });
    try {
      const r = await api.pruneProjects(shownSet.map((c) => c.slug));
      const removed = r.removed?.length ?? 0;
      const kept = r.skipped?.length ?? 0;
      const confirmed = new Set(shownSet.map((c) => c.slug));
      const fresh = (r.still_candidates ?? []).filter((c) => !confirmed.has(c.slug)).length;
      setPrune(null);
      setResult({
        tone: kept || fresh ? 'warning' : 'success',
        text: `${removed} entrada(s) removida(s) da lista; nenhum arquivo foi apagado.${kept ? ` ${kept} voltou(aram) a estar disponível(is) e foi(ram) mantida(s).` : ''}${fresh ? ` Há ${fresh} nova(s) entrada(s) indisponível(is): revise e confirme de novo para incluí-las.` : ''}`,
      });
      await reload();
    } catch (e) {
      setPrune({ ...prune, busy: false, error: e instanceof ApiError && e.isNetwork ? 'Sem resposta do servidor: a lista foi recarregada, confira o resultado antes de repetir.' : (e as Error).message });
      void reload();
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-[560px] flex-col gap-4 p-3 lg:p-6">
      <header className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-bold"><span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-on-primary">⇄</span>AI Handoff Hub</h1>
        <span className="flex items-center">
          {onOpenSettings && <SettingsButton onClick={onOpenSettings} />}
          <ThemeToggle pref={themePref} onCycle={onCycleTheme} />
        </span>
      </header>
      <h2 className="text-base font-semibold">Escolher projeto</h2>
      {error && <Notice tone="danger" title="Não foi possível abrir o projeto">{error}</Notice>}
      {notice && <Notice tone="info" title="Projeto removido da lista">{notice}</Notice>}
      {result && <Notice tone={result.tone} actions={<Button variant="ghost" onClick={() => setResult(null)}>Fechar aviso</Button>}>{result.text}</Notice>}
      {loadError && <Notice tone="danger" title="Servidor local indisponível">{loadError}</Notice>}
      {!items && !loadError ? <div className="skeleton h-40" aria-busy="true" /> : items && (
        <>
          <TextInput aria-label="Buscar projeto" placeholder="Buscar por nome, slug ou pasta…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => onKey(e)} data-autofocus autoFocus />
          {!items.length ? (
            <EmptyState title="Nenhum projeto cadastrado" action={<Button variant="primary" onClick={onNew}>+ Novo / Abrir pasta</Button>}>Crie um projeto ou abra uma pasta que já tenha .ai-pipeline/.</EmptyState>
          ) : (
            <ul aria-label="Projetos recentes" className="flex flex-col gap-2">
              {shown.map((p) => (
                <li key={p.slug} className={`flex items-stretch gap-1 rounded-md border ${p.slug === sel ? 'border-primary bg-raised ring-2 ring-primary' : 'border-line bg-surface'} ${p.available ? '' : 'opacity-70'}`}>
                  <button
                    type="button"
                    ref={(el) => { rows.current[p.slug] = el; }}
                    aria-current={p.slug === sel ? 'true' : undefined}
                    className="min-h-11 min-w-0 flex-1 rounded-md p-3 text-left"
                    onClick={() => setSel(p.slug)}
                    onDoubleClick={() => p.available && onOpen(p.slug)}
                    onFocus={() => setSel(p.slug)}
                    onKeyDown={(e) => onKey(e, true)}
                  >
                    <span className="flex items-center justify-between gap-2"><span className="break-anywhere font-semibold">{p.name}</span>{!p.available && <Badge tone={p.unavailable_reason === 'invalid' ? 'warning' : 'danger'}>{UNAVAILABLE[p.unavailable_reason ?? ''] ?? 'indisponível'}</Badge>}</span>
                    <span className="break-anywhere block font-mono text-xs text-muted">{p.path}</span>
                    <span className="mt-1 block text-xs text-muted">{p.active_task ? `${p.active_task.id} · ${p.active_task.title}` : 'Sem tarefa em foco'} · {fmtTime(p.last_access)}</span>
                  </button>
                  <ActionMenu label={`Ações de ${p.name}`} actions={[{ id: 'remove', label: 'Remover da lista', onSelect: () => setRemoving({ entry: p, busy: false, error: null }) }]} />
                </li>
              ))}
              {!shown.length && <li className="p-2 text-sm text-muted">Nenhum projeto para “{q}”.</li>}
            </ul>
          )}
          <Button variant="primary" size="lg" block disabled={!selected?.available} onClick={() => selected && onOpen(selected.slug)}>Abrir projeto <span aria-hidden="true" className="opacity-80">Enter ↵</span></Button>
          <Button block onClick={onNew}>+ Novo / Abrir pasta</Button>
          {pruneCount > 0 && <Button block variant="ghost" loading={pruneLoading} onClick={() => void openPrune()}>Limpar indisponíveis ({pruneCount})</Button>}
          <p className="text-xs text-muted"><Kbd>↑</Kbd> <Kbd>↓</Kbd> escolhem · <Kbd>Enter</Kbd> abre</p>
        </>
      )}

      {removing && (
        <ConfirmDialog
          title="Remover projeto da lista?"
          caution
          busy={removing.busy}
          error={removing.error}
          confirmLabel="Remover da lista"
          message={(
            <>
              <p className="break-anywhere font-semibold">{removing.entry.name}</p>
              <p className="break-all font-mono text-xs text-muted">{removing.entry.path}</p>
              <p className="mt-3">O projeto será removido somente do registro do Hub.</p>
              <p className="mt-1">{FILES_SAFE}</p>
              <p className="mt-1 text-muted">Você poderá cadastrá-lo novamente abrindo sua pasta.</p>
            </>
          )}
          onCancel={() => setRemoving(null)}
          onConfirm={() => void confirmRemove()}
        />
      )}
      {prune && (
        <ConfirmDialog
          title="Limpar projetos indisponíveis?"
          caution
          busy={prune.busy}
          error={prune.error}
          confirmLabel={`Remover ${prune.candidates.length} da lista`}
          message={(
            <>
              <p>{prune.candidates.length} {prune.candidates.length === 1 ? 'entrada poderá ser removida' : 'entradas poderão ser removidas'}, porque a pasta não tem .ai-pipeline/project.json:</p>
              <ul className="mt-2 max-h-[40vh] overflow-y-auto rounded-md border border-line p-2" aria-label="Entradas que serão removidas da lista">
                {prune.candidates.map((c) => (
                  <li key={c.slug} className="py-1"><span className="break-anywhere block font-semibold">{c.name}</span><span className="break-all block font-mono text-xs text-muted">{c.path}</span></li>
                ))}
              </ul>
              <p className="mt-3">{FILES_SAFE}</p>
              <p className="mt-1 text-muted">Se alguma pasta estiver em disco removível ou de rede, reconecte-a antes de confirmar.</p>
            </>
          )}
          onCancel={() => setPrune(null)}
          onConfirm={() => void confirmPrune()}
        />
      )}
    </main>
  );
}
