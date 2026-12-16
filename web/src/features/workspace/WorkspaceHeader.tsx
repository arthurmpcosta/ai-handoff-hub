import type { Workspace } from '../../api/types';
import { IconButton } from '../../components/ui/Button';
import { ActionMenu } from '../../components/ui/ActionMenu';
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

export function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <IconButton label="Configurações globais" onClick={onClick}>
      <span aria-hidden="true" className="text-lg">⚙</span>
    </IconButton>
  );
}

/** Resumo do git para o cabeçalho (D-106): árvore de trabalho e sincronização são dimensões distintas; desconhecido nunca vira zero. */
export function gitSummary(g: Workspace['git']): string | null {
  if (!g.available) return null;
  const parts = [`git: ${g.branch ?? 'sem branch'}`];
  const dirty = g.changed_files;
  const toPush = g.ahead != null && g.ahead > 0 ? g.ahead : null;
  if (dirty === 0) parts.push('Sem alterações');
  else if (dirty != null) parts.push(toPush ? `${dirty} alterado(s)` : `${dirty} arquivo(s) alterado(s)`);
  if (toPush) parts.push(dirty != null && dirty > 0 ? `${toPush} a enviar` : `${toPush} commit(s) a enviar`);
  else if (g.upstream == null) parts.push('Sem upstream'); // sem upstream não é "sincronizado"; ahead=0 sozinho também não autoriza essa afirmação
  return parts.join(' · ');
}

/** Marca + projeto + tarefa + git, em no máximo duas linhas de contexto. */
export function WorkspaceHeader({ ws, themePref, onCycleTheme, onOpenSwitcher, onCloseTask, onOpenIn, onOpenGit, onOpenSettings, busy }: {
  ws: Workspace; themePref: ThemePref; onCycleTheme: () => void; onOpenSwitcher: () => void;
  /** Encerrar a tarefa em foco (só para tarefa aberta). */
  onCloseTask?: () => void;
  /** Ações locais do projeto (D-105): pasta e editor. Secundárias, não mudam tarefa nem etapa. */
  onOpenIn?: (target: 'folder' | 'vscode') => void;
  onOpenGit?: () => void;
  onOpenSettings?: () => void;
  /** Operação de contexto em voo: seletor e menu ficam indisponíveis. */
  busy?: boolean;
}) {
  const gitText = gitSummary(ws.git);
  return (
    <header className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-base font-bold">
          <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-on-primary">⇄</span>
          AI Handoff Hub
        </p>
        <span className="flex items-center">
          {onOpenSettings && <SettingsButton onClick={onOpenSettings} />}
          <ThemeToggle pref={themePref} onCycle={onCycleTheme} />
        </span>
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
        <span className="flex shrink-0 items-center gap-1">
          {/* Só a dica visual some em largura estreita; o atalho Ctrl+K continua funcionando (D-105). */}
          <span className="hidden items-center text-xs text-muted min-[420px]:flex" aria-hidden="true"><Kbd>Ctrl K</Kbd></span>
          {onOpenIn && (
            <ActionMenu
              label="Ações do projeto"
              actions={[
                { id: 'folder', label: 'Abrir pasta', onSelect: () => onOpenIn('folder') },
                { id: 'vscode', label: 'Abrir no VS Code', onSelect: () => onOpenIn('vscode') },
              ]}
            />
          )}
        </span>
      </div>
      <div className="flex items-center justify-between gap-1">
        <p className="min-w-0 truncate px-2 text-sm text-muted" title={ws.task ? `${ws.task.id} · ${ws.task.title}` : undefined}>
          {ws.task ? `${ws.task.id} · ${ws.task.title}` : 'Nenhuma tarefa em foco'}
        </p>
        {ws.task?.status === 'open' && onCloseTask && <ActionMenu label="Ações da tarefa" actions={[{ id: 'close', label: 'Encerrar tarefa', onSelect: onCloseTask }]} disabled={busy} />}
      </div>
      {gitText && (
        onOpenGit ? (
          <button type="button" aria-label="Ver status do Git" onClick={onOpenGit} title={gitText} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-xs text-muted hover:bg-raised">
            <span className="truncate">{gitText}</span>
            <span aria-hidden="true">›</span>
          </button>
        ) : <p className="truncate px-2 text-xs text-muted">{gitText}</p>
      )}
    </header>
  );
}
