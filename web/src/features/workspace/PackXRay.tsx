import { useId, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';
import { fmtInt } from '../../lib/tokens';
import type { PackResult } from '../../api/types';
import type { PackFilters } from '../../api/types';
import { PackBreakdown } from './PackBreakdown';
import { PackFileList } from './PackFileList';
import { OmittedFileList } from './OmittedFileList';
import { buildCatalog, hasFilters, literalPattern, normalizeFilters, savedByExclusions } from './packFilters';

/** Proposta de "Tornar permanente" (D-078): vira rascunho do perfil, nunca é salva sozinha. */
export interface PermanentProposal {
  profile: string;
  items: { path: string; pattern: string | null }[];
  diffOff: boolean;
}

/**
 * Raio-X do pacote (D-071/D-075): seção expansível INLINE a partir da barra de tokens, sem modal. Os filtros são
 * efêmeros (D-056); a UI só os repassa ao servidor, que é a autoridade da normalização e da comparação.
 */
export function PackXRay({ pack, filters, fresh, disabled, profile, onToggleFile, onDiffOff, onRestore, onMakePermanent }: {
  pack: PackResult | null;
  filters: PackFilters;
  /** O pacote exibido corresponde aos filtros atuais (D-076). */
  fresh: boolean;
  /** Contexto ocupado (gravação/ingestão): não altera a configuração. */
  disabled: boolean;
  profile: string;
  onToggleFile: (path: string, included: boolean) => void;
  onDiffOff: (off: boolean) => void;
  onRestore: () => void;
  onMakePermanent: (p: PermanentProposal) => void;
}) {
  const [open, setOpen] = useState(false); // estado inicial: recolhido
  const panelId = useId();
  const f = normalizeFilters(filters);
  const catalog = buildCatalog(pack, f);
  const excludedNow = catalog.filter((i) => !i.included);
  const unknown = f.excludedFiles.filter((p) => !catalog.some((c) => c.path === p));
  const active = hasFilters(f);
  const profileDiff = pack?.diff?.profile;
  const saved = savedByExclusions(pack?.excluded);

  const makePermanent = () => onMakePermanent({
    profile,
    items: f.excludedFiles.map((path) => ({ path, pattern: literalPattern(path) })),
    diffOff: f.diffOff,
  });

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-control bg-surface px-3 text-left text-sm font-medium"
      >
        <span>Raio-X do pacote{active && <span className="ml-2 text-xs font-normal text-warning">· filtros ativos</span>}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div id={panelId} className="flex flex-col gap-4 rounded-md bg-raised p-3" data-xray>
          <PackBreakdown breakdown={pack?.breakdown} total={pack?.tokens ?? null} stale={!fresh} />

          <PackFileList items={catalog} onToggle={onToggleFile} disabled={disabled} />

          {unknown.length > 0 && (
            <Notice tone="warning" title="Exclusões que não casam com nenhum arquivo atual">
              <ul className="break-anywhere font-mono text-xs">{unknown.map((u) => <li key={u}>{u}</li>)}</ul>
              <p className="mt-1">O servidor ignorou esses caminhos. Eles podem ter sido removidos ou renomeados.</p>
              <div className="mt-2"><Button disabled={disabled} onClick={() => unknown.forEach((u) => onToggleFile(u, true))}>Remover estas exclusões</Button></div>
            </Notice>
          )}

          <div className="flex flex-col gap-1">
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
              <span>Incluir alterações Git (diff)</span>
              <input
                type="checkbox"
                role="switch"
                checked={profileDiff === false ? false : !f.diffOff}
                disabled={disabled || profileDiff === false || !pack?.diff}
                onChange={(e) => onDiffOff(!e.target.checked)}
                className="h-5 w-5 accent-primary"
              />
            </label>
            {profileDiff === false && <p className="text-xs text-muted">O perfil atual não inclui o diff; a ativação pontual não é suportada.</p>}
            {profileDiff && f.diffOff && <p className="text-xs text-muted">Diff desativado só nesta montagem. O perfil não foi alterado.</p>}
          </div>

          <OmittedFileList omitted={pack?.omitted} />

          {active && (
            <div className="flex flex-col gap-2 rounded-md border border-line bg-surface p-3" aria-label="Resumo das exclusões temporárias" role="group">
              <p className="text-sm font-medium">
                {excludedNow.length > 0 && `${excludedNow.length} ${excludedNow.length === 1 ? 'arquivo excluído temporariamente' : 'arquivos excluídos temporariamente'}`}
                {excludedNow.length > 0 && f.diffOff && ' · '}
                {f.diffOff && 'diff desativado'}
                {excludedNow.length === 0 && !f.diffOff && `${unknown.length} exclusão sem efeito`}
              </p>
              {saved > 0 && fresh && <p className="text-xs text-muted">≈ {fmtInt(saved)} tokens a menos só pela soma dos arquivos excluídos (estimativa). Mudanças no repositório entre cálculos não são atribuídas aos filtros.</p>}
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button block disabled={disabled} onClick={onRestore}>Restaurar padrão</Button>
                <Button block disabled={disabled || !pack} onClick={makePermanent}>Tornar permanente</Button>
              </div>
              <p className="text-xs text-muted">“Tornar permanente” só abre o perfil <strong>{profile}</strong> com uma proposta; nada é salvo sem a sua confirmação.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
