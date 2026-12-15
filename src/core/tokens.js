/** Estimativa grosseira (~4 caracteres/token). Não é a contagem exata de nenhum provedor. */
export function estimateTokens(text) {
  return Math.ceil((text ?? '').length / 4);
}

/**
 * Faixas de D-030: ok < 80%, warn 80–100% (inclusive), over > 100%.
 * Retorna null se estimativa ou limite forem inválidos (nunca "zero fictício").
 */
export function tokenLevel(tokens, limit) {
  if (!Number.isFinite(tokens) || tokens < 0) return null;
  if (limit == null) return { percent: null, level: 'ok' }; // etapa sem limite
  if (!Number.isInteger(limit) || limit <= 0) return null;
  const ratio = tokens / limit;
  const level = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
  return { percent: Math.round(ratio * 100), level };
}
