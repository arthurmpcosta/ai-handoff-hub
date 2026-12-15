import type { ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Overlay';

/**
 * Proteção de rascunho (D-077): "Salvar e continuar" (quando válido), "Descartar e continuar" ou "Continuar editando".
 * Foco inicial em "Continuar editando"; Esc também continua editando. Durante o salvamento nada fecha.
 */
export function UnsavedDialog({ title = 'Alterações não salvas', message, canSave = true, saving = false, error, onSave, onDiscard, onKeep }: {
  title?: string; message: ReactNode; canSave?: boolean; saving?: boolean; error?: string | null;
  onSave: () => void; onDiscard: () => void; onKeep: () => void;
}) {
  const guard = () => { if (!saving) onKeep(); };
  return (
    <Dialog
      title={title}
      onRequestClose={guard}
      footer={
        <div className="flex flex-col gap-2">
          <Button variant="primary" data-autofocus disabled={saving} onClick={guard}>Continuar editando</Button>
          {canSave && <Button loading={saving} onClick={onSave}>Salvar e continuar</Button>}
          <Button variant="ghost" disabled={saving} onClick={onDiscard}>Descartar e continuar</Button>
        </div>
      }
    >
      <div className="text-sm">{message}</div>
      {!canSave && <p className="mt-2 text-xs text-muted">O rascunho tem erros e não pode ser salvo como está.</p>}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p>}
    </Dialog>
  );
}
