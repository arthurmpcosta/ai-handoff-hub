import { useId, useState } from 'react';
import type { TemplateVariable } from '../../api/types';
import { Button } from '../../components/ui/Button';

/**
 * Referência das variáveis que o renderer REALMENTE substitui (catálogo do core, D-069): a UI não inventa nem interpreta
 * variáveis. Clicar insere `{{nome}}` na posição do cursor do textarea (nada vai para o clipboard).
 */
export function TemplateVariables({ variables, onInsert, disabled }: { variables: TemplateVariable[]; onInsert: (token: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section aria-label="Variáveis disponíveis" className="flex flex-col gap-1">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex min-h-11 items-center justify-between gap-2 rounded-md px-1 text-left text-sm font-semibold">
        <span>Variáveis disponíveis ({variables.length})</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ul id={id} className="flex flex-col divide-y divide-line">
          {variables.map((v) => (
            <li key={v.name} className="flex items-start justify-between gap-2 py-1">
              <div className="min-w-0">
                <p className="break-anywhere font-mono text-sm">{`{{${v.name}}}`}</p>
                <p className="text-xs text-muted">{v.description}</p>
              </div>
              <Button disabled={disabled} aria-label={`Inserir {{${v.name}}} no cursor`} onClick={() => onInsert(`{{${v.name}}}`)}>Inserir</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
