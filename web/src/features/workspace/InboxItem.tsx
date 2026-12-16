import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import type { InboxFile } from '../../api/types';

const fmtBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

/** Um arquivo da Inbox. Nomes e mensagens entram como TEXTO (nunca HTML); o conteúdo do handoff não é exibido. */
export function InboxItem({ file, stageLabel, canIngest, blockedReason, ingesting, onIngest }: {
  file: InboxFile;
  stageLabel: (id: string | null) => string;
  /** Todas as condições de D-163 satisfeitas (consulta atual, contexto confirmado, sem operação concorrente). */
  canIngest: boolean;
  blockedReason: string | null;
  ingesting: boolean;
  onIngest: () => void;
}) {
  const status = file.ok ? 'Validado' : 'Não pode ser ingerido';
  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-line bg-raised p-2.5" aria-label={`Arquivo ${file.file}: ${status}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="break-anywhere font-mono text-sm font-semibold">{file.file}</span>
        <span className="text-xs text-muted tabular">{fmtBytes(file.bytes)}</span>
        <Badge tone={file.ok ? 'success' : 'danger'}>{file.ok ? '✓ Validado' : '✕ Rejeitado'}</Badge>
      </div>
      {file.ok && (
        <p className="text-xs text-muted">
          {stageLabel(file.stage)} → {file.to ? stageLabel(file.to) : 'tarefa concluída'}
          {file.decisions.length > 0 && <> · {file.decisions.length} {file.decisions.length === 1 ? 'decisão proposta' : 'decisões propostas'}</>}
        </p>
      )}
      {file.errors.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-danger">
          {file.errors.map((e, i) => <li key={`${e.code}-${i}`} className="break-anywhere">{e.message}</li>)}
        </ul>
      )}
      {file.warnings.length > 0 && (
        <ul aria-label="Avisos" className="list-disc pl-5 text-xs text-warning">
          {file.warnings.map((w, i) => <li key={`${w.code}-${i}`} className="break-anywhere">Aviso: {w.message}</li>)}
        </ul>
      )}
      {file.ok && (
        <>
          <Button variant="primary" block disabled={!canIngest || ingesting} onClick={onIngest} aria-label={`Ingerir handoff ${file.file}`}>
            {ingesting ? 'Ingerindo…' : 'Ingerir handoff'}
          </Button>
          {!canIngest && !ingesting && blockedReason && <p className="text-xs text-muted">{blockedReason}</p>}
        </>
      )}
    </li>
  );
}
