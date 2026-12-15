import { useId } from 'react';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';

/**
 * Conflito por base_sha256 (D-069/D-073/D-080): o disco mudou desde a leitura. O rascunho é preservado e NUNCA há retry
 * automático. Comparação simples (dois blocos empilhados), sem editor de merge.
 */
export function TemplateConflict({ what, disk, showDisk, draft, onToggleDisk, onCopyDraft, onUseDisk, onUseAsReference, busy }: {
  what: 'salvar' | 'restaurar';
  disk: string;
  showDisk: boolean;
  draft: string;
  onToggleDisk: () => void;
  onCopyDraft: () => void;
  onUseDisk: () => void;
  onUseAsReference: () => void;
  busy?: boolean;
}) {
  const diskId = useId();
  const draftId = useId();
  return (
    <Notice tone="warning" title="A versão deste template mudou no disco">
      <p>Seu rascunho foi preservado. Nada foi {what === 'salvar' ? 'salvo' : 'restaurado'} e nenhuma nova tentativa foi feita.</p>
      <div className="mt-2 flex flex-col gap-2">
        <Button disabled={busy} aria-expanded={showDisk} onClick={onToggleDisk}>{showDisk ? 'Ocultar versão do disco' : 'Ver versão do disco'}</Button>
        <Button disabled={busy} onClick={onCopyDraft}>Copiar meu rascunho</Button>
        <Button disabled={busy} onClick={onUseAsReference}>Usar versão do disco como nova referência</Button>
        <Button variant="danger" disabled={busy} onClick={onUseDisk}>Usar versão do disco (descarta meu rascunho)</Button>
      </div>
      {showDisk && (
        <div className="mt-3 flex flex-col gap-2 text-fg">
          <div>
            <label htmlFor={diskId} className="text-xs font-semibold">Versão do disco</label>
            <textarea id={diskId} readOnly value={disk} rows={8} onFocus={(e) => e.currentTarget.select()} className="mt-1 w-full rounded-md border border-control bg-surface p-2 font-mono text-xs" />
          </div>
          <div>
            <label htmlFor={draftId} className="text-xs font-semibold">Seu rascunho</label>
            <textarea id={draftId} readOnly value={draft} rows={8} className="mt-1 w-full rounded-md border border-control bg-surface p-2 font-mono text-xs" />
          </div>
        </div>
      )}
      <p className="mt-2 text-xs">“Nova referência” mantém o seu texto e atualiza só a base de comparação: revise e salve de novo; se o disco mudar outra vez, o conflito volta.</p>
    </Notice>
  );
}
