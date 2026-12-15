import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { ProjectListItem, TaskSummary } from '../../api/types';
import { Dialog } from '../../components/ui/Overlay';
import { TextInput } from '../../components/ui/misc';

interface Entry { id: string; kind: 'project' | 'task' | 'new-task'; label: string; detail: string; disabled?: boolean; run: () => void }

/** Ctrl+K: projeto e tarefa. Setas navegam, Enter seleciona, Esc fecha (e o foco volta ao disparador). */
export function QuickSwitcher({ currentSlug, tasks, onClose, onOpenProject, onFocusTask, onNewTask }: {
  currentSlug: string | null; tasks: TaskSummary[]; onClose: () => void; onOpenProject: (slug: string) => void; onFocusTask: (id: string) => Promise<void> | void; onNewTask: () => void;
}) {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => { let live = true; api.projects().then((r) => live && setProjects(r.projects)).catch(() => {}); return () => { live = false; }; }, []);

  const entries = useMemo<Entry[]>(() => {
    const t: Entry[] = tasks.map((x) => ({
      id: `task-${x.id}`, kind: 'task', label: `${x.id} · ${x.title}`, detail: x.active ? 'em foco' : x.status === 'open' ? (x.current_stage ?? '') : x.status,
      disabled: x.status !== 'open' || x.active,
      run: async () => { setBusy(true); try { await onFocusTask(x.id); onClose(); } catch (e) { setError((e as Error).message); setBusy(false); } },
    }));
    const p: Entry[] = projects.map((x) => ({ id: `proj-${x.slug}`, kind: 'project', label: x.name, detail: x.slug === currentSlug ? 'projeto atual' : x.path, disabled: !x.available || x.slug === currentSlug, run: () => { onOpenProject(x.slug); onClose(); } }));
    const all: Entry[] = [...(currentSlug ? [{ id: 'new-task', kind: 'new-task' as const, label: '+ Nova tarefa', detail: 'neste projeto', run: () => { onNewTask(); } }] : []), ...t, ...p];
    const n = q.trim().toLowerCase();
    return n ? all.filter((e) => `${e.label} ${e.detail}`.toLowerCase().includes(n)) : all;
  }, [tasks, projects, q, currentSlug, onClose, onFocusTask, onOpenProject, onNewTask]);

  useEffect(() => setIdx(0), [q]);
  const active = entries[Math.min(idx, entries.length - 1)];
  useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [idx]);

  const onKey = (e: React.KeyboardEvent) => {
    if (busy) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(entries.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && active && !active.disabled) { e.preventDefault(); active.run(); }
  };

  return (
    <Dialog title="Trocar projeto ou tarefa" onRequestClose={onClose}>
      <div className="flex flex-col gap-2" onKeyDown={onKey}>
        <TextInput role="combobox" aria-expanded="true" aria-controls="qs-list" aria-activedescendant={active ? active.id : undefined} aria-label="Buscar projeto ou tarefa" placeholder="Buscar projeto, ID ou nome da tarefa…" value={q} onChange={(e) => setQ(e.target.value)} data-autofocus />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <ul id="qs-list" ref={ref} role="listbox" aria-label="Resultados" className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
          {entries.map((e, i) => (
            <li key={e.id} id={e.id} role="option" aria-selected={e === active} aria-disabled={e.disabled || undefined}
              onClick={() => !e.disabled && e.run()}
              className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-md px-3 py-1 ${e === active ? 'bg-raised ring-2 ring-primary' : ''} ${e.disabled ? 'opacity-60' : ''}`}
              onMouseMove={() => setIdx(i)}>
              <span className="break-anywhere text-sm font-medium">{e.label}</span>
              <span className="break-anywhere text-xs text-muted">{e.kind === 'project' ? 'Projeto · ' : e.kind === 'task' ? 'Tarefa · ' : ''}{e.detail}</span>
            </li>
          ))}
          {!entries.length && <li className="p-2 text-sm text-muted">Nada encontrado.</li>}
        </ul>
      </div>
    </Dialog>
  );
}
