import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type Kind = 'success' | 'info';
interface Item { id: number; message: string; kind: Kind }
const Ctx = createContext<(message: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(Ctx);

/** Toasts não modais, ~3 s, `aria-live=polite`. Erros importantes ficam inline, não aqui. */
export function ToastProvider({ children, duration = 3000 }: { children: ReactNode; duration?: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const push = useCallback(
    (message: string, kind: Kind = 'success') => {
      const id = ++seq.current;
      setItems((l) => [...l, { id, message, kind }]);
      setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), duration);
    },
    [duration],
  );
  const value = useMemo(() => push, [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-3 z-[60] flex flex-col items-center gap-2 px-3">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto max-w-md rounded-md px-4 py-2 text-sm font-medium shadow-lg ${t.kind === 'success' ? 'bg-success-bg text-success' : 'bg-info-bg text-info'}`}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
