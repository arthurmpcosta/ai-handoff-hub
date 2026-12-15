import { useState } from 'react';
import type { TaskSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';

/**
 * Impacto do salvamento (D-052), ANTES do PUT: lista as tarefas abertas que manterão o snapshot atual, cada uma com a
 * sua versão (D-043). Não bloqueia o salvamento nem migra tarefas. Falha ao obter a informação nunca vira "zero tarefas".
 */
export function PipelineImpactNotice({ tasks, dirty, onRetry }: { tasks: TaskSummary[] | null; dirty: boolean; onRetry: () => void }) {
  const [all, setAll] = useState(false);
  const open = (tasks ?? []).filter((t) => t.status === 'open');
  const unknown = tasks === null || open.some((t) => typeof t.pipeline_version !== 'number');
  if (unknown) {
    return (
      <Notice tone="warning" title="Impacto do salvamento" actions={<Button onClick={onRetry}>Tentar novamente</Button>}>
        Não foi possível verificar quais tarefas permanecerão na versão anterior.
      </Notice>
    );
  }
  if (!dirty) return <p className="text-sm text-muted">Alterações futuras serão aplicadas a novas tarefas.</p>;
  if (!open.length) {
    return (
      <Notice tone="info" title="Impacto do salvamento">
        Nenhuma tarefa aberta será afetada. Novas tarefas usarão a nova versão.
      </Notice>
    );
  }
  const shown = all || open.length <= 3 ? open : open.slice(0, 3);
  return (
    <Notice tone="info" title="Impacto do salvamento">
      <p>{open.length === 1 ? '1 tarefa aberta manterá seu snapshot atual.' : `${open.length} tarefas abertas manterão seus snapshots atuais.`}</p>
      <ul className="mt-2 flex flex-col gap-1" aria-label="Tarefas abertas que manterão o snapshot">
        {shown.map((t) => (
          <li key={t.id} className="break-anywhere">
            <span className="font-medium">{t.id} · {t.title}</span>
            <span className="block text-xs">Permanece na v{t.pipeline_version}{t.active ? ' · Em foco' : ''}</span>
          </li>
        ))}
      </ul>
      {open.length > 3 && (
        <Button variant="ghost" className="mt-1 !px-2" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? 'Mostrar menos' : `Ver todas as tarefas (${open.length})`}
        </Button>
      )}
      <p className="mt-2">Novas tarefas usarão a nova versão da pipeline.</p>
    </Notice>
  );
}
