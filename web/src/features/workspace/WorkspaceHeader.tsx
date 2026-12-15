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

/** Marca + projeto + tarefa + git, em no máximo duas linhas de contexto. */
export function WorkspaceHeader({ ws, themePref, onCycleTheme, onOpenSwitcher }: { ws: Workspace; themePref: ThemePref; onCycleTheme: () => void; onOpenSwitcher: () => void }) {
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
          title={`${ws.project.name} — ${ws.project.path}`}
          aria-label={`Trocar projeto ou tarefa. Projeto atual: ${ws.project.name}`}
          className="flex min-h-11 min-w-0 items-center gap-1 rounded-md px-2 text-left text-base font-semibold hover:bg-raised"
        >
          <span className="truncate">{ws.project.name}</span>
          <span aria-hidden="true">▾</span>
        </button>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted" aria-hidden="true"><Kbd>Ctrl K</Kbd></span>
      </div>
      <p className="truncate px-2 text-sm text-muted" title={ws.task ? `${ws.task.id} · ${ws.task.title}` : undefined}>
        {ws.task ? `${ws.task.id} · ${ws.task.title}` : 'Nenhuma tarefa em foco'}
      </p>
      {gitText && <p className="truncate px-2 text-xs text-muted">{gitText}</p>}
    </header>
  );
}
