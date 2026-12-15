import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { BrowseResult } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Overlay';
import { Badge, Notice } from '../../components/ui/misc';

/** Navegador de pastas do SERVIDOR (o navegador não entrega caminhos reais). Só diretórios. */
export function FolderBrowser({ start, onPick, onClose }: { start?: string; onPick: (path: string) => void; onClose: () => void }) {
  const [data, setData] = useState<BrowseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const go = (path?: string) => {
    setLoading(true);
    setError(null);
    api.browse(path).then((r) => { setData(r); setLoading(false); }).catch((e) => { setError(e.message); setLoading(false); });
  };
  useEffect(() => go(start && /^([a-zA-Z]:[\\/]|\/)/.test(start) ? start : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog
      title="Procurar pasta"
      onRequestClose={onClose}
      footer={<div className="flex gap-2"><Button block onClick={onClose}>Cancelar</Button><Button block variant="primary" disabled={!data?.path} onClick={() => data && onPick(data.path)}>Usar esta pasta</Button></div>}
    >
      <div className="flex flex-col gap-2">
        {error && <Notice tone="danger" title="Não foi possível listar">{error} Digite o caminho manualmente no campo do assistente.</Notice>}
        <p className="break-anywhere rounded-md bg-raised p-2 font-mono text-xs" aria-live="polite">{data?.path || 'Unidades'}</p>
        <div className="flex gap-2">
          <Button disabled={!data || data.parent === null} onClick={() => data && go(data.parent ?? undefined)}>↑ Subir</Button>
          <Button onClick={() => go(data?.home)}>Início</Button>
          {data?.is_project && <Badge tone="success">já é um projeto</Badge>}
        </div>
        {loading ? <div className="skeleton h-32" aria-busy="true" /> : (
          <ul className="flex max-h-[40vh] flex-col gap-1 overflow-y-auto" aria-label="Subpastas">
            {data?.entries.map((e) => (
              <li key={e.path}>
                <button type="button" onClick={() => go(e.path)} className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left hover:bg-raised ${e.hidden ? 'text-muted' : ''}`}>
                  <span className="break-anywhere">📁 {e.name}</span>
                  {e.is_project && <Badge tone="success">projeto</Badge>}
                </button>
              </li>
            ))}
            {data && !data.entries.length && <li className="p-2 text-sm text-muted">Sem subpastas.</li>}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
