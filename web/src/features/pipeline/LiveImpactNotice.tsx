import { useState } from 'react';
import type { Usage, UsageTask } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';

/**
 * Impacto de configuração VIVA (D-063/D-079): perfis e templates não entram no snapshot, então salvar afeta as próximas
 * gerações de pacote das tarefas abertas que os referenciam em QUALQUER etapa do snapshot. O dado vem do servidor
 * (autoridade); falha de consulta ou snapshot ilegível nunca vira "nenhuma tarefa afetada".
 */
export function LiveImpactNotice({ kind, name, usage, error, onRetry, showPipeline = false }: {
  kind: 'perfil' | 'template';
  name: string;
  usage: Pick<Usage, 'tasks' | 'unreadable'> & { pipeline?: Usage['pipeline'] } | null;
  error?: string | null;
  onRetry?: () => void;
  showPipeline?: boolean;
}) {
  const [all, setAll] = useState(false);
  if (error || !usage) {
    return (
      <Notice tone="warning" title="Impacto do salvamento" actions={onRetry && <Button onClick={onRetry}>Tentar novamente</Button>}>
        {error ?? 'Não foi possível verificar quais tarefas usam este item.'} Até conseguir, não trate isto como “nenhuma tarefa afetada”.
      </Notice>
    );
  }
  const tasks: UsageTask[] = usage.tasks;
  const shown = all || tasks.length <= 3 ? tasks : tasks.slice(0, 3);
  const noun = kind === 'perfil' ? 'este perfil' : 'este template';
  return (
    <div className="flex flex-col gap-2" aria-label="Impacto do salvamento" role="group">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Impacto do salvamento</h3>
      {usage.unreadable.length > 0 && (
        <Notice tone="warning" title="Snapshot ilegível">
          {usage.unreadable.map((u) => <span key={u.id} className="block break-anywhere">{u.id} · {u.title}: não foi possível ler a pipeline congelada.</span>)}
          Não dá para garantir que {noun} não seja usado por elas.
        </Notice>
      )}
      {showPipeline && usage.pipeline && usage.pipeline.length > 0 && (
        <p className="text-sm">Usado pela pipeline atual em: {usage.pipeline.map((s) => s.label).join(', ')}.</p>
      )}
      {tasks.length === 0 ? (
        usage.unreadable.length === 0 && <p className="text-sm text-muted">Nenhuma tarefa aberta referencia {noun}.</p>
      ) : (
        <Notice tone="info">
          <ul className="flex flex-col gap-1" aria-label="Tarefas abertas afetadas">
            {shown.map((t) => (
              <li key={t.id} className="break-anywhere">
                <span className="font-medium">{t.id} · {t.title}</span>
                <span className="block text-xs">v{t.pipeline_version} · {t.stages.map((s) => s.label).join(', ')} {t.stages.length === 1 ? 'utiliza' : 'utilizam'} {name}{t.active ? ' · Em foco' : ''}</span>
              </li>
            ))}
          </ul>
          {tasks.length > 3 && (
            <Button variant="ghost" className="mt-1 !px-2" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? 'Mostrar menos' : `Ver todas as tarefas (${tasks.length})`}</Button>
          )}
          <p className="mt-2">
            {kind === 'perfil'
              ? 'Esta alteração afeta as próximas gerações de pacote das tarefas listadas. A estrutura da pipeline de cada tarefa permanece intacta.'
              : 'O próximo pacote gerado por essas tarefas usará o conteúdo atualizado. A estrutura da pipeline de cada tarefa (snapshot) permanece intacta.'}
          </p>
        </Notice>
      )}
    </div>
  );
}
