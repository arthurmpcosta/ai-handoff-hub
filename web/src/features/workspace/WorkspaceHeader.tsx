import { useEffect, useRef, useState } from 'react';
import type { Workspace } from '../../api/types';
import { IconButton } from '../../components/ui/Button';
import { Kbd } from '../../components/ui/misc';
import type { ThemePref } from '../../hooks/useTheme';

const THEME_ICON: Record<ThemePref, string> = { system: '◐', light: '☀', dark: '☾' };
const THEME_NAME: Record<ThemePref, string> = { system: 'sistema', light: 'claro', dark: 'escuro' };

export function ThemeToggle({ pref, onCycle }: { pref: ThemePref; onCycle: () => void }) {
  return (
    <IconButton label={`Tema: ${THEME_NAME[pref]}. Alternar tema`} onClick={onCycle}>
      <span aria-hidden="true" className="text-lg">{THEME_ICON[pref]}</span>
    </IconButton>
  );
}

/** Menu discreto da tarefa em foco (D-049): só "Encerrar tarefa", sem competir com o CTA principal. */
function TaskMenu({ onClose, disabled }: { onClose: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  return (
    <div ref={wrap} className="relative shrink-0" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); trigger.current?.focus(); } }}>
      <IconButton ref={trigger} label="Ações da tarefa" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true" className="text-lg">⋯</span>
      </IconButton>
      {open && (
        <div role="menu" aria-label="Ações da tarefa" className="absolute right-0 z-20 mt-1 min-w-48 rounded-md border border-line bg-surface p-1 shadow-lg">
          <button
            type="button"
            role="menuitem"
            autoFocus
            className="flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-raised"
            onClick={() => { setOpen(false); onClose(); }}
          >
            Encerrar tarefa
          </button>
        </div>
      )}
    </div>
  );
}

/** Marca + projeto + tarefa + git, em no máximo duas linhas de contexto. */
export function WorkspaceHeader({ ws, themePref, onCycleTheme, onOpenSwitcher, onCloseTask, busy }: {
  ws: Workspace; themePref: ThemePref; onCycleTheme: () => void; onOpenSwitcher: () => void;
  /** Encerrar a tarefa em foco (só para tarefa aberta). */
  onCloseTask?: () => void;
  /** Operação de contexto em voo: seletor e menu ficam indisponíveis. */
  busy?: boolean;
}) {
  const g = ws.git;
  const gitText = g.available
    ? [`git: ${g.branch ?? 'sem branch'}`, g.ahead === 0 ? 'Sincronizado' : g.ahead != null && g.ahead > 0 ? `${g.ahead} commit(s) não enviado(s)` : null].filter(Boolean).join(' · ')
    : null;
  return (
    <header className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-base font-bold">
          <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-on-primary">⇄</span>
          AI Handoff Hub
        </p>
        <ThemeToggle pref={themePref} onCycle={onCycleTheme} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenSwitcher}
          disabled={busy}
          title={`${ws.project.name} — ${ws.project.path}`}
          aria-label={`Trocar projeto ou tarefa. Projeto atual: ${ws.project.name}`}
          className="flex min-h-11 min-w-0 items-center gap-1 rounded-md px-2 text-left text-base font-semibold hover:bg-raised disabled:opacity-60"
        >
          <span className="truncate">{ws.project.name}</span>
          <span aria-hidden="true">▾</span>
        </button>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted" aria-hidden="true"><Kbd>Ctrl K</Kbd></span>
      </div>
      <div className="flex items-center justify-between gap-1">
        <p className="min-w-0 truncate px-2 text-sm text-muted" title={ws.task ? `${ws.task.id} · ${ws.task.title}` : undefined}>
          {ws.task ? `${ws.task.id} · ${ws.task.title}` : 'Nenhuma tarefa em foco'}
        </p>
        {ws.task?.status === 'open' && onCloseTask && <TaskMenu onClose={onCloseTask} disabled={busy} />}
      </div>
      {gitText && <p className="truncate px-2 text-xs text-muted">{gitText}</p>}
    </header>
  );
}
