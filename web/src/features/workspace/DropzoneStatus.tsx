import { useState } from 'react';
import type { DropzoneSessionInfo } from '../../hooks/useWorkspaceState';
import type { Workspace } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { copyText } from '../../lib/clipboard';
import { useToast } from '../../components/ui/Toast';

/**
 * Última gravação conhecida da Dropzone do projeto (D-053). Fica fora do card da etapa: o arquivo é do projeto
 * e sobrevive à troca de tarefa. Só afirma sobrescrita com evidência; horário = confirmação recebida NESTA sessão.
 */
export function DropzoneStatus({ info, ws }: { info: DropzoneSessionInfo | null; ws: Workspace }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  if (!info) return null;
  const stageLabel = ws.pipeline?.stages.find((s) => s.id === info.stage)?.label ?? info.stage;
  const at = new Date(info.observedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return (
    <section aria-label="Dropzone" className="rounded-md border border-line bg-surface p-3 text-sm">
      <div role="status" aria-live="polite" className="flex flex-col gap-0.5">
        <p className="font-medium text-success"><span aria-hidden="true">▤ </span>Dropzone atualizada</p>
        <p className="break-anywhere">{info.task} · {stageLabel}</p>
        {info.overwrite === 'confirmed' && <p className="text-xs text-info">O arquivo anterior foi substituído.</p>}
        <p className="text-xs text-muted">Uma nova gravação substitui este arquivo. Confirmado nesta sessão às {at}.</p>
      </div>
      <Button variant="ghost" className="mt-1 !px-2" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Ocultar caminho' : 'Ver caminho'}</Button>
      {open && (
        <div className="mt-1 flex flex-col gap-2">
          <p className="break-all rounded-sm bg-raised p-2 font-mono text-xs" data-testid="dz-path">{info.path}</p>
          <Button onClick={() => void copyText(info.path).then((ok) => toast(ok ? 'Caminho copiado' : 'Não foi possível copiar o caminho', 'info'))}>Copiar caminho</Button>
        </div>
      )}
    </section>
  );
}
