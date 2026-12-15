import { useEffect, useId, useState } from 'react';
import type { Profiles, StackPlan, StackPresetInfo } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/misc';

/**
 * Seletor de preset de stack (D-061): escolher mostra a prévia dos perfis (nomes e padrões) antes de aplicar. Quem usa decide
 * o que "aplicar" significa (Hub: servidor com confirmação; Wizard: rascunho local). Presets embutidos não usam chaves {a,b}.
 */
export function StackPresetPicker({ presets, loadPreview, onApply, applyLabel = 'Aplicar preset', busy, disabled, noneLabel }: {
  presets: StackPresetInfo[];
  /** Obtém o conteúdo do preset (e, no Hub, o plano de mesclagem). */
  loadPreview: (name: string) => Promise<{ profiles: Profiles; plan?: StackPlan }>;
  onApply: (name: string, preview: { profiles: Profiles; plan?: StackPlan }) => void;
  applyLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  /** Se informado, a primeira opção é "manter" (valor vazio). */
  noneLabel?: string;
}) {
  const id = useId();
  const [name, setName] = useState('');
  const [preview, setPreview] = useState<{ profiles: Profiles; plan?: StackPlan } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPreview(null);
    setError(null);
    if (!name) return;
    let live = true;
    loadPreview(name).then((p) => live && setPreview(p)).catch((e) => live && setError((e as Error).message));
    return () => { live = false; };
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps

  const info = presets.find((p) => p.name === name);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">Preset de stack</label>
      <Select id={id} value={name} disabled={disabled} onChange={(e) => setName(e.target.value)}>
        <option value="">{noneLabel ?? 'Escolha um preset…'}</option>
        {presets.map((p) => <option key={p.name} value={p.name}>{p.label}</option>)}
      </Select>
      {info && <p className="text-xs text-muted">{info.description}</p>}
      {error && <p role="alert" className="text-xs font-medium text-danger">Não foi possível carregar a prévia: {error}</p>}
      {preview && info && (
        <div className="flex flex-col gap-2 rounded-md border border-line p-2" aria-label={`Prévia do preset ${info.label}`} role="group">
          {preview.plan && (
            <p className="text-xs">
              Serão adicionados: <strong>{preview.plan.added.join(', ') || '—'}</strong>. Serão substituídos: <strong>{preview.plan.replaced.join(', ') || '—'}</strong>. Já iguais: {preview.plan.unchanged.join(', ') || '—'}. Outros perfis são preservados.
            </p>
          )}
          {Object.entries(preview.profiles).map(([key, def]) => (
            <details key={key} className="text-sm">
              <summary className="min-h-11 cursor-pointer py-2 font-medium">{key}{preview.plan?.replaced.includes(key) ? ' · substitui o atual' : preview.plan?.added.includes(key) ? ' · novo' : ''}</summary>
              <div className="break-anywhere pb-2 font-mono text-xs">
                <p>incluir: {def.include.join('  ') || '—'}</p>
                <p>excluir: {(def.exclude ?? []).join('  ') || '—'}</p>
                <p>diff: {def.diff ? 'sim' : 'não'}</p>
              </div>
            </details>
          ))}
          <Button variant="primary" loading={busy} disabled={disabled} onClick={() => onApply(name, preview)}>{applyLabel}</Button>
        </div>
      )}
    </div>
  );
}
