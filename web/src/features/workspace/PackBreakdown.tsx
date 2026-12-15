import type { PackBreakdown as Breakdown } from '../../api/types';
import { fmtInt } from '../../lib/tokens';

const ROWS: { key: keyof Breakdown; label: string }[] = [
  { key: 'state', label: 'Estado da tarefa' },
  { key: 'decisions', label: 'Decisões travadas' },
  { key: 'last_handoff', label: 'Último handoff' },
  { key: 'diff', label: 'Alterações Git' },
  { key: 'files', label: 'Arquivos' },
  { key: 'template', label: 'Template e estrutura' },
];

/**
 * Composição aproximada do pacote (D-065). Mostra os seis blocos mesmo quando zero. Não exige que a soma das estimativas
 * arredondadas seja igual ao total. Sem dado do servidor: "Composição indisponível", nunca zeros fictícios.
 */
export function PackBreakdown({ breakdown, total, stale }: { breakdown: Breakdown | undefined; total: number | null; stale: boolean }) {
  if (!breakdown) return <p className="text-sm text-muted">Composição indisponível.</p>;
  const sum = ROWS.reduce((s, r) => s + breakdown[r.key], 0);
  const base = Math.max(sum, 1);
  return (
    <section aria-label="Composição do pacote" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Composição do pacote{stale && <span className="ml-1 font-normal text-muted">(estimativa anterior)</span>}</h3>
      <ul className="flex flex-col gap-2">
        {ROWS.map(({ key, label }) => {
          const v = breakdown[key];
          const pct = total ? Math.round((v / total) * 100) : null;
          return (
            <li key={key} data-block={key} className="text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span>{label}</span>
                <span className="tabular text-muted">{fmtInt(v)}{pct != null && <span className="ml-1 text-xs">({pct}%)</span>}</span>
              </div>
              <div aria-hidden="true" className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-raised">
                <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.round((v / base) * 100))}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">Valores aproximados (~4 caracteres por token); a soma pode diferir do total. Estado, decisões, último handoff e a estrutura do template fazem parte do contrato e não podem ser removidos.</p>
    </section>
  );
}
