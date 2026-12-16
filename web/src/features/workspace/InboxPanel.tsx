import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';
import type { Workspace } from '../../api/types';
import type { useWorkspaceState } from '../../hooks/useWorkspaceState';
import { InboxItem } from './InboxItem';

type Ctrl = ReturnType<typeof useWorkspaceState>;

/**
 * Inbox assistida (D-162/D-163): região inline abaixo do ActionCard. Só inspeciona; a ingestão é individual, por clique
 * explícito, e toda a autoridade de mutação vem do controlador (guards síncronos). Falha de consulta ≠ Inbox vazia.
 */
export function InboxPanel({ ctrl, ws }: { ctrl: Ctrl; ws: Workspace }) {
  const { inboxRemote: r, inboxOutcome: out, inboxIngesting: ingesting, inboxReconcile } = ctrl;
  const files = r.data?.files ?? [];
  const stageLabel = (id: string | null) => (id ? ws.pipeline?.stages.find((x) => x.id === id)?.label ?? id : '—');
  const loading = r.status === 'loading' && !r.data;
  const failed = r.status === 'error';
  const contextOk = r.data?.context.task === (ws.task?.id ?? null) && r.data?.context.stage === (ws.stage?.id ?? null);

  // Por que a ingestão está bloqueada AGORA (null = liberada). O botão e o handler do hook aplicam as mesmas regras.
  let blocked: string | null = null;
  if (ingesting) blocked = 'Há uma ingestão em andamento.';
  else if (ctrl.contextBusy) blocked = 'Há outra operação em andamento. Aguarde terminar.';
  else if (failed) blocked = 'A consulta falhou; reconsulte antes de ingerir.';
  else if (inboxReconcile) blocked = 'Reconsultando o estado antes de liberar novas ingestões.';
  else if (r.status !== 'ok' || r.ctxSig === null) blocked = 'Consultando a Inbox…';
  else if (!contextOk) blocked = 'O contexto mudou desde a consulta; atualize a Inbox.';

  const count = files.length;
  return (
    <section aria-label="Inbox" aria-busy={loading || undefined} className="rounded-lg border border-line bg-surface p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Inbox {r.data && !failed && <span className="tabular text-muted">· {count} {count === 1 ? 'arquivo' : 'arquivos'}</span>}</h2>
        <Button variant="ghost" onClick={ctrl.refreshInbox} disabled={ctrl.contextBusy}>Atualizar Inbox</Button>
      </div>
      <div className="flex flex-col gap-2">
        {out && (
          <Notice
            tone={out.kind === 'ok' ? 'success' : out.kind === 'archive_failed' || out.kind === 'rejected' ? 'warning' : out.kind === 'conflict' ? 'warning' : 'danger'}
            title={{ ok: 'Handoff ingerido', archive_failed: 'Handoff salvo, arquivo não movido', rejected: 'Arquivo rejeitado', conflict: 'Conflito: nada foi gravado', unknown: 'Resultado desconhecido', failed: 'Não foi possível ingerir' }[out.kind]}
            actions={<Button variant="ghost" onClick={ctrl.dismissInboxOutcome}>Dispensar</Button>}
          >
            <p className="break-anywhere"><span className="font-mono">{out.file}</span> — {out.message}</p>
            {out.errors && out.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs">{out.errors.map((e, i) => <li key={`${e.code}-${i}`} className="break-anywhere">{e.message}</li>)}</ul>
            )}
            {out.kind === 'archive_failed' && <p className="mt-1 text-xs">Não ingira de novo: o conteúdo já foi registrado. Mova ou apague o arquivo em inbox/.</p>}
          </Notice>
        )}
        {loading && <div className="skeleton h-12" />}
        {failed && (
          <p role="status" className="text-sm text-danger">
            Não foi possível consultar a Inbox{r.error ? `: ${r.error}` : '.'} {r.data ? 'Os dados abaixo não foram verificados e não podem ser ingeridos.' : 'Isso não significa que ela esteja vazia.'}
          </p>
        )}
        {r.status === 'ok' && count === 0 && <p className="text-sm text-muted">Inbox vazia. Coloque um arquivo .md com o handoff em <span className="font-mono">.ai-pipeline/inbox/</span>.</p>}
        {count > 0 && (
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <InboxItem
                key={f.file}
                file={f}
                stageLabel={stageLabel}
                canIngest={blocked === null && failed === false && Boolean(f.sha256)}
                blockedReason={blocked}
                ingesting={ingesting === f.file}
                onIngest={() => void ctrl.ingestInboxFile(f)}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
