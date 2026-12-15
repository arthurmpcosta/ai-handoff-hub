import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { ProjectListItem, TaskSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Overlay';
import { Notice, TextInput } from '../../components/ui/misc';
import { TaskCreateForm, type TaskDraft } from './TaskCreateForm';

type Kind = 'new-task' | 'task-focus' | 'task-reopen' | 'task-current' | 'project';
interface Entry { id: string; kind: Kind; group: 'new' | 'open' | 'closed' | 'projects'; label: string; meta: string; action: string | null; disabled: boolean; run: () => void }

export const TASK_STATUS_LABEL = { open: 'Aberta', closed: 'Encerrada', done: 'Concluída' } as const;
const GROUP_LABEL = { new: '', open: 'Abertas', closed: 'Encerradas / concluídas', projects: 'Projetos' } as const;

export interface QuickSwitcherProps {
  /** null = fora de um projeto (Picker): só troca de projeto. */
  current: { slug: string; name: string; pipelineVersion?: number | null } | null;
  tasks: TaskSummary[];
  stageLabel: (id: string | null) => string;
  /** Há ingestão/Dropzone/mutação em voo: ações de contexto ficam indisponíveis. */
  contextBusy?: boolean;
  onClose: () => void;
  onOpenProject: (slug: string) => void;
  onFocusTask: (id: string) => Promise<unknown>;
  onReopenTask: (id: string) => Promise<unknown>;
  onCreateTask: (title: string, goal?: string) => Promise<unknown>;
}

/**
 * Ctrl+K: projeto e tarefa, ciclo completo (D-048/D-049). Grupos: Nova tarefa, Abertas, Encerradas/concluídas, Projetos.
 * Combobox + listbox; cada opção é uma única ação (sem botões aninhados). "Nova tarefa" troca o conteúdo do MESMO diálogo.
 */
export function QuickSwitcher({ current, tasks, stageLabel, contextBusy, onClose, onOpenProject, onFocusTask, onReopenTask, onCreateTask }: QuickSwitcherProps) {
  const [view, setView] = useState<'list' | 'create'>('list');
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TaskDraft>({ title: '', goal: '' });
  const [projects, setProjects] = useState<{ status: 'loading' | 'ready' | 'error'; items: ProjectListItem[]; error?: string }>({ status: 'loading', items: [] });
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadProjects = useCallback(() => {
    let live = true;
    setProjects((p) => ({ status: 'loading', items: p.items }));
    api.projects().then((r) => live && setProjects({ status: 'ready', items: r.projects })).catch((e) => live && setProjects({ status: 'error', items: [], error: (e as Error).message }));
    return () => { live = false; };
  }, []);
  useEffect(() => loadProjects(), [loadProjects]);

  // ao voltar do formulário, o foco retorna à busca (o rascunho fica guardado)
  useEffect(() => { if (view === 'list') searchRef.current?.focus(); }, [view]);

  const run = useCallback(async (id: string, fn: () => Promise<unknown> | void, closeAfter = true) => {
    if (busy.current || contextBusy) return;
    busy.current = true;
    setPending(id);
    setError(null);
    try {
      await fn();
      if (closeAfter) onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      setPending(null);
    }
  }, [contextBusy, onClose]);

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    if (current) {
      out.push({ id: 'qs-new', kind: 'new-task', group: 'new', label: '+ Nova tarefa', meta: `neste projeto · ${current.name}`, action: null, disabled: false, run: () => setView('create') });
    }
    // abertas primeiro, depois encerradas/concluídas: cada grupo contíguo, com um único cabeçalho
    const ordered = [...tasks.filter((x) => x.status === 'open'), ...tasks.filter((x) => x.status !== 'open')];
    for (const t of ordered) {
      const label = `${t.id} · ${t.title}`;
      if (t.status === 'open') {
        const stage = stageLabel(t.current_stage);
        out.push(t.active
          ? { id: `qs-task-${t.id}`, kind: 'task-current', group: 'open', label, meta: `● Em foco · ${stage}`, action: null, disabled: true, run: () => {} }
          : { id: `qs-task-${t.id}`, kind: 'task-focus', group: 'open', label, meta: `Aberta · ${stage}`, action: 'Colocar em foco', disabled: false, run: () => void run(t.id, () => onFocusTask(t.id)) });
      } else {
        const reopen = t.status === 'done' ? 'Reabrir última etapa' : 'Reabrir tarefa';
        const meta = t.status === 'done' ? 'Concluída' : `Encerrada · ${stageLabel(t.current_stage)}`;
        out.push({ id: `qs-task-${t.id}`, kind: 'task-reopen', group: 'closed', label, meta, action: reopen, disabled: false, run: () => void run(t.id, () => onReopenTask(t.id)) });
      }
    }
    for (const p of projects.items) {
      const isCurrent = p.slug === current?.slug;
      out.push({
        id: `qs-proj-${p.slug}`, kind: 'project', group: 'projects', label: p.name,
        meta: isCurrent ? 'Projeto atual' : p.available ? p.path : `${p.path} · pasta indisponível`, action: null,
        disabled: !p.available || isCurrent, run: () => { onOpenProject(p.slug); onClose(); },
      });
    }
    const n = q.trim().toLowerCase();
    if (!n) return out;
    // "Nova tarefa" permanece acessível mesmo com busca ativa
    return out.filter((e) => e.kind === 'new-task' || `${e.label} ${e.meta} ${e.action ?? ''}`.toLowerCase().includes(n));
  }, [current, tasks, projects.items, q, stageLabel, run, onFocusTask, onReopenTask, onOpenProject, onClose]);

  const actionable = useMemo(() => entries.filter((e) => !e.disabled), [entries]);
  // seleção sempre válida: nunca índice negativo nem aria-activedescendant para item inexistente
  const active = actionable.find((e) => e.id === selId) ?? actionable[0] ?? null;

  const move = (d: 1 | -1) => {
    if (!actionable.length) return;
    const i = Math.max(0, actionable.findIndex((e) => e === active));
    setSelId(actionable[Math.min(actionable.length - 1, Math.max(0, i + d))].id);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || busy.current) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' && active) { e.preventDefault(); active.run(); }
  };

  const blocked = Boolean(contextBusy) || pending !== null;
  const goList = () => { if (!busy.current) setView('list'); };
  const close = () => { if (!busy.current) onClose(); };

  if (view === 'create' && current) {
    return (
      <Dialog title="Nova tarefa" onRequestClose={close} onEscape={goList}>
        <div className="flex flex-col gap-3">
          <Button variant="ghost" className="self-start !px-2" onClick={goList}><span aria-hidden="true">←</span> Voltar</Button>
          <TaskCreateForm
            projectName={current.name}
            pipelineVersion={current.pipelineVersion}
            initial={draft}
            onDraftChange={setDraft}
            blocked={contextBusy}
            cancelLabel="Cancelar"
            onCancel={goList}
            onSubmit={async (title, goal) => {
              if (busy.current) return;
              busy.current = true;
              try { await onCreateTask(title, goal); } finally { busy.current = false; }
              onClose();
            }}
          />
        </div>
      </Dialog>
    );
  }

  let lastGroup = '';
  return (
    <Dialog title="Trocar projeto ou tarefa" onRequestClose={close}>
      <div className="flex flex-col gap-2" onKeyDown={onKey}>
        <TextInput
          ref={searchRef}
          role="combobox"
          aria-expanded="true"
          aria-controls="qs-list"
          aria-autocomplete="list"
          aria-activedescendant={active?.id}
          aria-label="Buscar projeto ou tarefa"
          placeholder="Buscar projeto, ID, nome ou estado…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-autofocus
        />
        {blocked && contextBusy && <p role="status" className="text-xs text-warning">Há uma operação em andamento. Ações de contexto ficam indisponíveis até terminar.</p>}
        {pending && <p role="status" className="text-sm text-muted">Aplicando…</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {projects.status === 'error' && (
          <Notice tone="danger" title="Não foi possível carregar os projetos" actions={<Button onClick={() => void loadProjects()}>Tentar novamente</Button>}>{projects.error}</Notice>
        )}
        {projects.status === 'loading' && <p role="status" className="text-xs text-muted">Carregando projetos…</p>}
        <ul id="qs-list" role="listbox" aria-label="Resultados" aria-busy={pending !== null || undefined} className="flex max-h-[55vh] flex-col gap-1 overflow-y-auto">
          {entries.map((e) => {
            const prevGroup = lastGroup;
            lastGroup = e.group;
            const header = e.group !== prevGroup ? GROUP_LABEL[e.group] : '';
            return (
              <li key={e.id} role="presentation" className="flex flex-col gap-1">
                {header && <span aria-hidden="true" className="mt-2 px-3 text-xs font-semibold tracking-wide text-muted">{header.toUpperCase()}</span>}
                <div
                  id={e.id}
                  role="option"
                  aria-selected={e === active}
                  aria-disabled={e.disabled || blocked || undefined}
                  onClick={() => { if (!e.disabled) { setSelId(e.id); e.run(); } }}
                  onMouseMove={() => { if (!e.disabled && active !== e) setSelId(e.id); }}
                  className={`flex min-h-11 flex-col justify-center rounded-md border px-3 py-1 ${e.disabled ? 'cursor-default border-transparent' : 'cursor-pointer border-transparent'} ${e === active ? 'bg-raised ring-2 ring-primary' : ''} ${e.disabled && e.kind !== 'task-current' ? 'opacity-60' : ''} ${e.kind === 'task-current' ? 'border-primary/40' : ''}`}
                >
                  <span className="break-anywhere text-sm font-medium">{e.label}</span>
                  <span className="break-anywhere text-xs text-muted">{e.meta}</span>
                  {e.action && <span className="text-xs font-medium text-primary">{e.action}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        {q.trim() && !entries.some((e) => e.kind !== 'new-task') && projects.status !== 'loading' && <p className="p-2 text-sm text-muted">Nada encontrado para “{q.trim()}”.</p>}
        <p className="text-xs text-muted"><span aria-hidden="true">↑↓</span> navegar · Enter executa · Esc fecha</p>
      </div>
    </Dialog>
  );
}
