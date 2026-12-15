import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { registerOverlay } from './overlayStore';
import { Button, IconButton } from './Button';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

interface Props {
  title: string;
  onRequestClose: () => void; // quem decide se confirma descarte
  /** Esc (padrão: onRequestClose). Permite "voltar" em vez de fechar, ou ignorar enquanto há operação em voo. */
  onEscape?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  variant: 'drawer' | 'dialog';
  maxWidth?: number;
  initialFocus?: 'first' | 'container';
}

/**
 * Base de Drawer/Dialog: contém o foco, fecha com Esc, devolve o foco ao disparador e
 * deixa o fundo `inert`.
 */
function Overlay({ title, onRequestClose, onEscape, children, footer, variant, maxWidth, initialFocus = 'first' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onRequestClose);
  closeRef.current = onRequestClose;
  const escRef = useRef(onEscape);
  escRef.current = onEscape;

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const unregister = registerOverlay();
    const el = ref.current!;
    const body = el.querySelector<HTMLElement>('[data-body]');
    const first = initialFocus === 'first' ? (el.querySelector<HTMLElement>('[data-autofocus]') ?? body?.querySelector<HTMLElement>(FOCUSABLE) ?? null) : null;
    (first ?? el).focus();
    return () => {
      unregister();
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, [initialFocus]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      (escRef.current ?? closeRef.current)();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...ref.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!items.length) return e.preventDefault();
    const a = items[0], z = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };

  const drawer = variant === 'drawer';
  return createPortal(
    <div className="fixed inset-0 z-50 flex" data-overlay={variant}>
      <div className="absolute inset-0 bg-black/40" onClick={() => closeRef.current()} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        style={{ maxWidth: maxWidth ?? (drawer ? 640 : 480) }}
        className={`relative flex max-h-full w-full flex-col bg-surface text-fg shadow-2xl ${
          drawer ? 'ml-auto h-full border-l border-line' : 'm-auto rounded-lg border border-line mx-3 sm:mx-auto'
        }`}
      >
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
          <h2 id={titleId} className="min-w-0 break-anywhere text-xl font-semibold">{title}</h2>
          <IconButton label="Fechar" data-close onClick={() => closeRef.current()}>
            <span aria-hidden="true" className="text-lg">✕</span>
          </IconButton>
        </header>
        <div data-body className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4">{children}</div>
        {footer && <footer className="border-t border-line p-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** Drawer lateral (até 640px; 100% em viewport estreito). */
export const Drawer = (p: Omit<Props, 'variant'>) => <Overlay variant="drawer" {...p} />;
export const Dialog = (p: Omit<Props, 'variant'>) => <Overlay variant="dialog" {...p} />;

/** Confirmação simples (remover etapa, descartar alterações). */
/**
 * Confirmação simples. Foco inicial em Cancelar. `busy`: operação em voo — bloqueia confirmação repetida e
 * impede fechar por Esc/backdrop/✕. `caution`: ação reversível (não é exclusão).
 */
export function ConfirmDialog({
  title, message, confirmLabel, cancelLabel = 'Cancelar', danger, caution, busy, error, onConfirm, onCancel,
}: { title: string; message: ReactNode; confirmLabel: string; cancelLabel?: string; danger?: boolean; caution?: boolean; busy?: boolean; error?: string | null; onConfirm: () => void; onCancel: () => void }) {
  const guard = () => { if (!busy) onCancel(); };
  return (
    <Dialog
      title={title}
      onRequestClose={guard}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" data-autofocus disabled={busy} onClick={guard}>{cancelLabel}</Button>
          <Button
            variant={danger ? 'danger' : caution ? 'secondary' : 'primary'}
            className={caution ? '!border-warning !text-warning' : ''}
            loading={busy}
            onClick={() => { if (!busy) onConfirm(); }}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="text-sm">{message}</div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p>}
    </Dialog>
  );
}
