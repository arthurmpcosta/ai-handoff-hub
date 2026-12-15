import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { TOOL_LABEL, type HistoryItem } from '../../api/types';
import { Badge, EmptyState, Notice } from '../../components/ui/misc';
import { fmtTime } from '../../lib/handoff';
import { HandoffViewer } from './HandoffViewer';

/** Linha do tempo da tarefa em foco, mais recente primeiro; abre o conteúdo inline. Sem escrita. */
export function TaskHistory({ slug, taskId, refreshKey }: { slug: string; taskId: string; refreshKey?: unknown }) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [content, setContent] = useState<Record<string, string | Error>>({});

  useEffect(() => {
    let live = true;
    setItems(null);
    api.handoffs(slug, taskId).then((r) => live && setItems(r.handoffs)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [slug, taskId, refreshKey]);

  const toggle = (file: string) => {
    setOpen((o) => (o === file ? null : file));
    if (!content[file]) {
      api.handoff(slug, taskId, file).then((r) => setContent((c) => ({ ...c, [file]: r.content }))).catch((e) => setContent((c) => ({ ...c, [file]: e })));
    }
  };

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!items) return <div className="skeleton h-24" aria-busy="true" />;
  if (!items.length) return <EmptyState title="Nenhum handoff ainda">Quando uma etapa for salva, ela aparece aqui.</EmptyState>;
  return (
    <ol className="flex flex-col gap-2" aria-label="Handoffs da tarefa, do mais recente ao mais antigo">
      {items.map((h) => {
        const c = content[h.file];
        return (
          <li key={h.file} className="rounded-md border border-line">
            <button type="button" aria-expanded={open === h.file} onClick={() => toggle(h.file)} className="flex min-h-11 w-full flex-col items-start gap-1 p-2 text-left hover:bg-raised">
              <span className="break-anywhere font-mono text-sm font-semibold">{h.file}</span>
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                {h.stage && <Badge>{h.stage}</Badge>}
                {h.tool && <span>{TOOL_LABEL[h.tool]}</span>}
                <span className="tabular">{fmtTime(h.mtime)}</span>
                {h.legacy && <Badge tone="warning">legado</Badge>}
              </span>
            </button>
            {open === h.file && (
              <div className="border-t border-line p-2">
                {c === undefined ? <div className="skeleton h-16" aria-busy="true" /> : c instanceof Error ? <Notice tone="danger">{c.message}</Notice> : <HandoffViewer content={c} name={h.file} />}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
