import { useId, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select, TextInput } from '../../components/ui/misc';
import { fmtInt } from '../../lib/tokens';
import type { CatalogItem } from './packFilters';

const FIRST = 8;
const STEP = 20;
type View = 'all' | 'included' | 'excluded';

function split(path: string) {
  const i = path.lastIndexOf('/');
  return i < 0 ? { name: path, dir: '' } : { name: path.slice(i + 1), dir: path.slice(0, i + 1) };
}

/**
 * Lista do Raio-X (D-075): ordenada por tokens (o chamador entrega o catálogo ordenado). Checkbox marcado = incluído;
 * desmarcado = exclusão temporária — o item continua na lista para poder ser reincluído. A busca e a paginação só
 * mudam a visualização, nunca o pacote.
 */
export function PackFileList({ items, onToggle, disabled }: { items: CatalogItem[]; onToggle: (path: string, included: boolean) => void; disabled: boolean }) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('all');
  const [shown, setShown] = useState(FIRST);
  const searchId = useId();
  const viewId = useId();
  const includedCount = items.filter((i) => i.included).length;
  const excludedCount = items.length - includedCount;
  const q = query.trim().toLowerCase();
  const filtered = items.filter((i) => (view === 'all' || (view === 'included') === i.included) && (!q || i.path.toLowerCase().includes(q)));
  const visible = filtered.slice(0, shown);
  const max = Math.max(1, ...items.map((i) => i.tokens));

  return (
    <section aria-label="Arquivos do pacote" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Arquivos · {includedCount} incluídos{excludedCount > 0 && <span className="font-normal text-muted"> · {excludedCount} excluídos nesta sessão</span>}</h3>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="min-w-0 flex-1">
          <label htmlFor={searchId} className="sr-only">Buscar arquivo por nome ou caminho</label>
          <TextInput id={searchId} type="search" placeholder="Buscar arquivo…" value={query} onChange={(e) => { setQuery(e.target.value); setShown(FIRST); }} />
        </div>
        <div className="sm:w-48">
          <label htmlFor={viewId} className="sr-only">Mostrar</label>
          <Select id={viewId} value={view} onChange={(e) => { setView(e.target.value as View); setShown(FIRST); }}>
            <option value="all">Todos</option>
            <option value="included">Incluídos</option>
            <option value="excluded">Excluídos nesta sessão</option>
          </Select>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted">Nenhum arquivo casou com o perfil.</p>
      ) : includedCount === 0 && view !== 'excluded' && !q ? (
        <p role="status" className="text-sm font-medium text-warning">Nenhum arquivo incluído: o pacote só terá o contexto da tarefa.</p>
      ) : null}
      {items.length > 0 && filtered.length === 0 && <p role="status" className="text-sm text-muted">Nenhum resultado para essa busca.</p>}

      <ul aria-label="Arquivos" className="flex flex-col divide-y divide-line">
        {visible.map((f) => {
          const { name, dir } = split(f.path);
          const id = `${searchId}-${f.path}`;
          return (
            <li key={f.path} className="py-1">
              <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-2 py-1">
                <input
                  id={id}
                  type="checkbox"
                  checked={f.included}
                  disabled={disabled}
                  aria-label={`${f.path}, ${fmtInt(f.tokens)} tokens${f.included ? '' : ', excluído nesta sessão'}`}
                  onChange={(e) => onToggle(f.path, e.target.checked)}
                  className="mt-1 h-5 w-5 shrink-0 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="break-anywhere block text-sm font-medium">{name}</span>
                  {dir && <span className="break-anywhere block font-mono text-xs text-muted">{dir}</span>}
                  <span aria-hidden="true" className="mt-1 block h-1 w-full overflow-hidden rounded-sm bg-raised"><span className="block h-full bg-primary" style={{ width: `${Math.max(2, Math.round((f.tokens / max) * 100))}%` }} /></span>
                  {!f.included && <span className="block text-xs font-medium text-warning">Excluído nesta sessão (não está no pacote atual)</span>}
                </span>
                <span className="tabular shrink-0 text-sm text-muted">{fmtInt(f.tokens)}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {filtered.length > shown && (
        <Button block onClick={() => setShown((n) => n + STEP)}>Mostrar mais arquivos ({filtered.length - shown} restantes)</Button>
      )}
    </section>
  );
}
