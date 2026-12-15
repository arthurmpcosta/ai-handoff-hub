import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { Decision } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { EmptyState, Notice, TextInput } from '../../components/ui/misc';
import { copyText } from '../../lib/clipboard';
import { useToast } from '../../components/ui/Toast';

/** DECISIONS.md em modo somente leitura (D-032). `refreshKey` recarrega quando o servidor avisa mudança. */
export function DecisionsViewer({ slug, refreshKey }: { slug: string; refreshKey?: unknown }) {
  const toast = useToast();
  const [items, setItems] = useState<Decision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let live = true;
    api.decisions(slug).then((r) => live && setItems(r.decisions)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [slug, refreshKey]);

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!items) return <div className="skeleton h-24" aria-busy="true" />;
  if (!items.length) return <EmptyState title="Nenhuma decisão registrada">As decisões entram pelos handoffs (D-NEW) e são numeradas pelo Hub.</EmptyState>;
  const shown = items.filter((d) => `${d.id} ${d.text} ${d.origin}`.toLowerCase().includes(q.toLowerCase()));
  const all = items.map((d) => `- ${d.id} — ${d.date} — ${d.origin} — ${d.text}`).join('\n');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <TextInput aria-label="Filtrar decisões" placeholder="Filtrar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button onClick={() => void copyText(all).then((ok) => toast(ok ? 'Decisões copiadas' : 'Não foi possível copiar', 'info'))}>Copiar</Button>
      </div>
      <ul className="flex flex-col gap-2">
        {shown.map((d) => (
          <li key={d.id} className="rounded-md border border-line p-2">
            <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted"><strong className="font-mono text-sm text-fg">{d.id}</strong><span>{d.date}</span><span className="break-anywhere">{d.origin}</span></p>
            <p className="break-anywhere text-sm">{d.text}</p>
          </li>
        ))}
        {!shown.length && <li className="text-sm text-muted">Nada encontrado para “{q}”.</li>}
      </ul>
    </div>
  );
}
