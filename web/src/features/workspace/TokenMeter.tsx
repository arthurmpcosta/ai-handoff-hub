import { fmtInt, tokenView } from '../../lib/tokens';

const BAR = { ok: 'bg-success', warn: 'bg-warning', over: 'bg-danger', unavailable: 'bg-line', unlimited: 'bg-line' } as const;
const TEXT = { ok: 'text-success', warn: 'text-warning', over: 'text-danger', unavailable: 'text-muted', unlimited: 'text-muted' } as const;
const ICON = { ok: '✓', warn: '!', over: '✕', unavailable: '?', unlimited: '∞' } as const;

/** Estimativa N / limite L, percentual real, barra limitada a 100% e rótulo textual (nunca só cor). */
export function TokenMeter({ tokens, limit }: { tokens: number | null; limit: number | null }) {
  const v = tokenView(tokens, limit);
  const showNumbers = v.band !== 'unavailable';
  return (
    <div className="flex flex-col gap-1" data-band={v.band}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="tabular text-[28px] font-bold leading-tight" title="Estimativa (~4 caracteres por token); não é a contagem exata do provedor.">
          {showNumbers ? fmtInt(tokens!) : '—'}
          {v.band !== 'unavailable' && v.band !== 'unlimited' && <span className="text-base font-normal text-muted"> / {fmtInt(limit!)}</span>}
          <span className="ml-1 text-xs font-normal text-muted">tokens est.</span>
        </p>
        {v.percent != null && <span className={`tabular text-base font-semibold ${TEXT[v.band]}`}>{v.percent}%</span>}
      </div>
      <div
        role="progressbar"
        aria-label="Uso estimado do limite de tokens"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v.barPercent}
        aria-valuetext={`${v.label}${v.percent != null ? `, ${v.percent}%` : ''}`}
        className="h-2 w-full overflow-hidden rounded-sm bg-raised"
      >
        <div className={`h-full ${BAR[v.band]}`} style={{ width: `${v.barPercent}%` }} />
      </div>
      <p className={`text-xs font-medium ${TEXT[v.band]}`}>
        <span aria-hidden="true">{ICON[v.band]} </span>
        {v.label}
      </p>
    </div>
  );
}
