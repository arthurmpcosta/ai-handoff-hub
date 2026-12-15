import { useEffect } from 'react';

/** Ctrl+K / Cmd+K abre o seletor quando o evento chega à aplicação (o botão visível cobre conflitos do navegador). */
export function useQuickSwitcherShortcut(open: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, enabled]);
}
