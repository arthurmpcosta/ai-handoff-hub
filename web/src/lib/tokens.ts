export type Band = 'ok' | 'warn' | 'over' | 'unavailable' | 'unlimited';

export interface TokenView {
  band: Band;
  percent: number | null; // valor real (pode passar de 100)
  barPercent: number; // limitado visualmente a 100%
  label: string;
}

/** Faixas de D-030: <80% verde; 80–100% (inclusive) amarelo; >100% vermelho. Sem dado válido: indisponível. */
export function tokenView(tokens: number | null | undefined, limit: number | null | undefined): TokenView {
  if (tokens == null || !Number.isFinite(tokens) || tokens < 0) {
    return { band: 'unavailable', percent: null, barPercent: 0, label: 'Estimativa indisponível' };
  }
  if (limit == null) return { band: 'unlimited', percent: null, barPercent: 0, label: 'Sem limite definido' };
  if (!Number.isInteger(limit) || limit <= 0) return { band: 'unavailable', percent: null, barPercent: 0, label: 'Limite inválido' };
  const ratio = tokens / limit;
  const percent = Math.round(ratio * 100);
  const band: Band = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
  const label = band === 'over' ? 'Acima do limite' : band === 'warn' ? 'Perto do limite' : 'Dentro do limite';
  return { band, percent, barPercent: Math.min(100, percent), label };
}

export const fmtInt = (n: number) => new Intl.NumberFormat('pt-BR').format(n);
