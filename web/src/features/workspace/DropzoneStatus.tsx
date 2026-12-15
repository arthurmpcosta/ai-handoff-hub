import { useState } from 'react';
import type { DropzoneRemote } from '../../hooks/useWorkspaceState';
import type { Workspace } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';
import { copyText } from '../../lib/clipboard';
import { useToast } from '../../components/ui/Toast';

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};
const fmtBytes = (n: number | null) => (n == null ? '—' : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);

type Kind = 'verified' | 'stale' | 'modified' | 'legacy';

/**
 * Indicador PERSISTENTE da Dropzone do projeto (D-107). A origem vem de GET /dropzone (metadados em ~/.ai-hub, cruzados com o
 * arquivo real), não da memória da aba, então sobrevive a F5, a outro navegador e a reiniciar o servidor.
 *  - verificado: origem conferida (NÃO prova que o conteúdo é idêntico ao pacote que seria montado agora — D-108);
 *  - defasado: gravado para outra tarefa/etapa/pasta; modificado externamente: origem não confirmável (sem tarefa/etapa);
 *  - legado: arquivo sem metadados. Nunca restaura prompt, filtros, clipboard nem "aguardando".
 */
export function DropzoneStatus({ remote, ws, onShowInFolder, onRetry, opening }: {
  remote: DropzoneRemote; ws: Workspace; onShowInFolder: () => void; onRetry: () => void; opening?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const d = remote.data;
  if (!d) {
    if (remote.status === 'error') {
      return (
        <section aria-label="Dropzone">
          <Notice tone="warning" title="Não foi possível verificar a Dropzone" actions={<Button onClick={onRetry}>Tentar novamente</Button>}>{remote.error}</Notice>
        </section>
      );
    }
    return null; // carregando
  }
  if (!d.exists) {
    // ausência não é falha do servidor; sem arquivo não há cartão permanente (a menos que a verificação tenha falhado agora)
    return remote.status === 'error' ? (
      <section aria-label="Dropzone"><Notice tone="warning" title="Não foi possível verificar a Dropzone" actions={<Button onClick={onRetry}>Tentar novamente</Button>}>{remote.error}</Notice></section>
    ) : null;
  }
  const m = d.meta;
  const kind: Kind = d.modified_externally ? 'modified' : !m ? 'legacy' : d.stale ? 'stale' : 'verified';
  const stageLabel = (id: string) => ws.pipeline?.stages.find((s) => s.id === id)?.label ?? id;
  const unverified = remote.status === 'error';

  const head: Record<Kind, { icon: string; title: string; tone: string }> = {
    verified: { icon: '▤', title: 'Arquivo da etapa atual', tone: 'text-success' },
    stale: { icon: '⚠', title: 'Arquivo de outro contexto', tone: 'text-warning' },
    modified: { icon: '⚠', title: 'Dropzone modificada externamente', tone: 'text-warning' },
    legacy: { icon: '▤', title: 'Arquivo sem metadados', tone: 'text-info' },
  };
  const h = head[kind];
  const samePath = m && m.project_path.toLowerCase() === ws.project.path.toLowerCase();

  return (
    <section aria-label="Dropzone" className="rounded-md border border-line bg-surface p-3 text-sm">
      <div role="status" aria-live="polite" className="flex flex-col gap-0.5">
        <p className={`font-medium ${h.tone}`}><span aria-hidden="true">{h.icon} </span>{h.title}</p>

        {kind === 'verified' && m && (
          <>
            <p className="break-anywhere">{m.task} · {stageLabel(m.stage)}</p>
            <p className="text-xs text-muted">Perfil: {m.profile}</p>
            <p className="text-xs text-muted">Gravado em: {fmtWhen(m.saved_at)}</p>
            <p className="text-xs text-muted">{m.excluded_count > 0 ? `${m.excluded_count} exclusão(ões) temporária(s)` : 'Sem exclusões temporárias'} · diff {m.include_diff ? 'incluído' : 'desativado'}</p>
            <p className="text-xs text-success">Integridade verificada</p>
          </>
        )}
        {kind === 'stale' && m && (
          <>
            <p className="break-anywhere">Gravado para {m.task} · {stageLabel(m.stage)}</p>
            <p className="text-xs text-muted">Perfil: {m.profile}</p>
            <p className="text-xs">{samePath ? 'Não corresponde à tarefa ou etapa atual.' : 'Foi gravado a partir de outra pasta de projeto com o mesmo identificador.'} Gere um novo pacote antes de usá-lo nesta etapa.</p>
          </>
        )}
        {kind === 'modified' && (
          <p className="text-xs">O conteúdo do arquivo não coincide com a última gravação registrada. A origem não pode ser confirmada.</p>
        )}
        {kind === 'legacy' && (
          <p className="text-xs">Há um arquivo na Dropzone, mas a tarefa e a etapa de origem não são conhecidas. Uma nova gravação pelo Hub passa a registrá-las.</p>
        )}
        {unverified && <p className="text-xs font-medium text-warning">Não foi possível verificar o estado atual; esta é a última informação conhecida. <button type="button" className="underline" onClick={onRetry}>Tentar novamente</button></p>}
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        <Button loading={opening} onClick={onShowInFolder}>Mostrar na pasta</Button>
        <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Ocultar detalhes' : 'Ver detalhes'}</Button>
      </div>

      {open && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" aria-label="Detalhes da Dropzone">
          <dt className="text-muted">Arquivo</dt><dd className="break-all font-mono" data-testid="dz-path">{d.path}</dd>
          {m && <><dt className="text-muted">Origem</dt><dd className="break-all font-mono">{m.project_path}</dd></>}
          {m && <><dt className="text-muted">Tarefa</dt><dd>{m.task}</dd></>}
          {m && <><dt className="text-muted">Etapa</dt><dd>{stageLabel(m.stage)}</dd></>}
          {m && <><dt className="text-muted">Perfil</dt><dd>{m.profile}</dd></>}
          {m && <><dt className="text-muted">Gravado em</dt><dd>{fmtWhen(m.saved_at)}</dd></>}
          <dt className="text-muted">Tamanho</dt><dd>{fmtBytes(d.bytes ?? m?.bytes ?? null)}</dd>
          {m && <><dt className="text-muted">Exclusões</dt><dd>{m.excluded_count}</dd></>}
          {m && <><dt className="text-muted">Diff</dt><dd>{m.include_diff ? 'incluído' : 'desativado'}</dd></>}
          {m && <><dt className="text-muted">SHA-256</dt><dd className="break-all font-mono">{m.sha256}</dd></>}
        </dl>
      )}
      {open && <Button className="mt-2" onClick={() => void copyText(d.path).then((ok) => toast(ok ? 'Caminho copiado' : 'Não foi possível copiar o caminho', 'info'))}>Copiar caminho</Button>}
    </section>
  );
}
