import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { ProjectListItem } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Badge, EmptyState, Kbd, Notice, TextInput } from '../../components/ui/misc';
import { fmtTime } from '../../lib/handoff';
import { ThemeToggle } from '../workspace/WorkspaceHeader';
import type { ThemePref } from '../../hooks/useTheme';

/** Raiz: recentes, último pré-selecionado, setas + Enter abrem (sem disparo duplicado). */
export function ProjectPicker({ error, themePref, onCycleTheme, onOpen, onNew }: { error?: string | null; themePref: ThemePref; onCycleTheme: () => void; onOpen: (slug: string) => void; onNew: () => void }) {
  const [items, setItems] = useState<ProjectListItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let live = true;
    api.projects().then((r) => { if (!live) return; setItems(r.projects); setSel(r.last ?? r.projects[0]?.slug ?? null); }).catch((e) => live && setLoadError(e.message));
    return () => { live = false; };
  }, []);

  const shown = useMemo(() => (items ?? []).filter((p) => `${p.name} ${p.slug} ${p.path}`.toLowerCase().includes(q.toLowerCase())), [items, q]);
  useEffect(() => { if (shown.length && !shown.some((p) => p.slug === sel)) setSel(shown[0].slug); }, [shown, sel]);
  const selected = shown.find((p) => p.slug === sel);

  const move = (d: number) => {
    if (!shown.length) return;
    const i = Math.max(0, shown.findIndex((p) => p.slug === sel));
    setSel(shown[(i + d + shown.length) % shown.length].slug);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' && e.target === e.currentTarget && selected?.available) { e.preventDefault(); onOpen(selected.slug); }
  };

  return (
    <main className="mx-auto flex w-full max-w-[560px] flex-col gap-4 p-3 lg:p-6">
      <header className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-bold"><span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-on-primary">⇄</span>AI Handoff Hub</h1>
        <ThemeToggle pref={themePref} onCycle={onCycleTheme} />
      </header>
      <h2 className="text-base font-semibold">Escolher projeto</h2>
      {error && <Notice tone="danger" title="Não foi possível abrir o projeto">{error}</Notice>}
      {loadError && <Notice tone="danger" title="Servidor local indisponível">{loadError}</Notice>}
      {!items && !loadError ? <div className="skeleton h-40" aria-busy="true" /> : items && (
        <>
          <TextInput aria-label="Buscar projeto" placeholder="Buscar por nome, slug ou pasta…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} data-autofocus autoFocus />
          {!items.length ? (
            <EmptyState title="Nenhum projeto ainda" action={<Button variant="primary" onClick={onNew}>+ Novo / Abrir pasta</Button>}>Crie um projeto ou abra uma pasta que já tenha .ai-pipeline/.</EmptyState>
          ) : (
            <ul ref={list} role="listbox" aria-label="Projetos recentes" tabIndex={0} aria-activedescendant={selected ? `proj-${selected.slug}` : undefined} onKeyDown={onKey} className="flex flex-col gap-2 outline-offset-2">
              {shown.map((p) => (
                <li key={p.slug} id={`proj-${p.slug}`} role="option" aria-selected={p.slug === sel} aria-disabled={!p.available}
                  onClick={() => setSel(p.slug)} onDoubleClick={() => p.available && onOpen(p.slug)}
                  className={`min-h-11 cursor-pointer rounded-md border p-3 ${p.slug === sel ? 'border-primary bg-raised ring-2 ring-primary' : 'border-line bg-surface'} ${p.available ? '' : 'opacity-60'}`}>
                  <p className="flex items-center justify-between gap-2"><span className="break-anywhere font-semibold">{p.name}</span>{!p.available && <Badge tone="danger">pasta indisponível</Badge>}</p>
                  <p className="break-anywhere font-mono text-xs text-muted">{p.path}</p>
                  <p className="mt-1 text-xs text-muted">{p.active_task ? `${p.active_task.id} · ${p.active_task.title}` : 'Sem tarefa em foco'} · {fmtTime(p.last_access)}</p>
                </li>
              ))}
              {!shown.length && <li className="p-2 text-sm text-muted">Nenhum projeto para “{q}”.</li>}
            </ul>
          )}
          <Button variant="primary" size="lg" block disabled={!selected?.available} onClick={() => selected && onOpen(selected.slug)}>Abrir projeto <span aria-hidden="true" className="opacity-80">Enter ↵</span></Button>
          <Button block onClick={onNew}>+ Novo / Abrir pasta</Button>
          <p className="text-xs text-muted"><Kbd>↑</Kbd> <Kbd>↓</Kbd> escolhem · <Kbd>Enter</Kbd> abre</p>
        </>
      )}
    </main>
  );
}
