import type { PackFile, PackFilters, PackResult } from '../../api/types';

/** Filtros efêmeros do Raio-X (D-056). Estado de UI: nunca vai para disco, localStorage nem project.json. */
export const EMPTY_FILTERS: PackFilters = { excludedFiles: [], diffOff: false };

/** Mesma normalização do core (D-072); a autoridade da comparação continua sendo o servidor. */
export const normalizePath = (p: string) => p.trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '');

/** Ordena e deduplica os caminhos: a assinatura (chave do pacote) não depende da ordem dos cliques. */
export function normalizeFilters(f: PackFilters): PackFilters {
  return { excludedFiles: [...new Set(f.excludedFiles.map(normalizePath).filter(Boolean))].sort(), diffOff: f.diffOff };
}
export const filtersSig = (f: PackFilters) => JSON.stringify(normalizeFilters(f));
export const hasFilters = (f: PackFilters) => f.excludedFiles.length > 0 || f.diffOff;

export interface CatalogItem { path: string; tokens: number; included: boolean }

/**
 * Catálogo do contexto atual (D-075): arquivos incluídos + excluídos temporariamente, com a estimativa REAL mais
 * recente do servidor para ambos. Ordem: tokens decrescente, empate por caminho. Não muda a ordem da API.
 */
export function buildCatalog(data: PackResult | null, filters: PackFilters): CatalogItem[] {
  if (!data) return [];
  const excluded = new Set(normalizeFilters(filters).excludedFiles);
  const byPath = new Map<string, CatalogItem>();
  for (const f of data.files) byPath.set(f.path, { ...f, included: !excluded.has(f.path) });
  for (const f of data.excluded ?? []) if (!byPath.has(f.path)) byPath.set(f.path, { ...f, included: false });
  return [...byPath.values()].sort((a, b) => b.tokens - a.tokens || a.path.localeCompare(b.path));
}

/** Soma da estimativa dos arquivos excluídos: o que dá para atribuir com segurança aos filtros (sem comparar totais). */
export const savedByExclusions = (excluded: PackFile[] | undefined) => (excluded ?? []).reduce((s, f) => s + f.tokens, 0);

/**
 * Padrão literal e seguro para "Tornar permanente" (D-078): o caminho exato, com escape dos caracteres que o
 * glob interpretaria. Caminhos com `*`, `?`, `\` ou controle não têm conversão segura → null (edição manual).
 */
export function literalPattern(path: string): string | null {
  const p = normalizePath(path);
  if (!p || p.startsWith('/') || p.split('/').includes('..') || /[*?\\\u0000-\u001f]/.test(p)) return null;
  return p.replace(/[[\]{}()!+@]/g, (m) => `\\${m}`);
}
