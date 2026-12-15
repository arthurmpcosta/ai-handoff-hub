import { useEffect, useId, useRef, useState } from 'react';
import { IconButton } from './Button';

export interface MenuAction { id: string; label: string; onSelect: () => void; disabled?: boolean }

// No máximo um menu de ações aberto por vez (projeto e tarefa são menus independentes, mas nunca simultâneos).
let closeActive: (() => void) | null = null;

/**
 * Menu de ações discreto (⋯): Enter/Espaço/↓ abrem; ↑↓ Home End percorrem; Enter executa; Esc fecha e devolve o foco;
 * clique fora e Tab fecham. As teclas do menu não "vazam" para atalhos globais (Enter não seleciona tarefa, etc.).
 */
export function ActionMenu({ label, actions, disabled, trigger }: { label: string; actions: MenuAction[]; disabled?: boolean; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId();
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    closeActive?.();
    closeActive = close;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    items.current.find((el) => el && !el.disabled)?.focus();
    return () => {
      document.removeEventListener('mousedown', away);
      if (closeActive === close) closeActive = null;
    };
  }, [open]);

  const focusAt = (i: number) => {
    const enabled = items.current.filter((el): el is HTMLButtonElement => Boolean(el) && !el!.disabled);
    if (!enabled.length) return;
    enabled[(i + enabled.length) % enabled.length].focus();
  };
  const onMenuKey = (e: React.KeyboardEvent) => {
    const enabled = items.current.filter((el): el is HTMLButtonElement => Boolean(el) && !el!.disabled);
    const cur = enabled.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(cur + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(cur - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(enabled.length - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
    if (e.key !== 'Tab') e.stopPropagation(); // Enter/setas: só o menu reage
  };

  return (
    <div ref={wrap} className="relative shrink-0">
      <IconButton
        ref={btn}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? uid : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}
      >
        {trigger ?? <span aria-hidden="true" className="text-lg">⋯</span>}
      </IconButton>
      {open && (
        <div id={uid} role="menu" aria-label={label} onKeyDown={onMenuKey} className="absolute right-0 z-20 mt-1 w-max min-w-48 max-w-[min(20rem,calc(100vw-1.5rem))] rounded-md border border-line bg-surface p-1 shadow-lg">
          {actions.map((a, i) => (
            <button
              key={a.id}
              ref={(el) => { items.current[i] = el; }}
              type="button"
              role="menuitem"
              disabled={a.disabled}
              className="flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-raised disabled:opacity-50"
              onClick={() => { setOpen(false); btn.current?.focus(); a.onSelect(); }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
