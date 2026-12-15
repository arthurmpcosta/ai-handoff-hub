import { useEffect, useRef, useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { TextInput } from '../../components/ui/misc';

/**
 * Lista de padrões glob, um por linha (D-078/§5.4): editar, adicionar e remover. A UI NÃO interpreta globs nem
 * substitui nada em silêncio — a elegibilidade real e a validação são do core. Compartilhada com o Wizard.
 */
export function ProfilePatternList({ label, patterns, onChange, problems = {}, addLabel = '+ Adicionar padrão', disabled, hint }: {
  label: string;
  patterns: string[];
  onChange: (next: string[]) => void;
  /** Mensagem de erro do servidor por índice. */
  problems?: Record<number, string>;
  addLabel?: string;
  disabled?: boolean;
  hint?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusLast, setFocusLast] = useState(false);
  useEffect(() => {
    if (focusLast) { refs.current[patterns.length - 1]?.focus(); setFocusLast(false); }
  }, [focusLast, patterns.length]);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</legend>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {patterns.length === 0 && <p className="text-sm text-muted">Nenhum padrão.</p>}
      <ul className="flex flex-col gap-2">
        {patterns.map((p, i) => (
          <li key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <TextInput
                ref={(el) => { refs.current[i] = el; }}
                aria-label={`${label}: padrão ${i + 1}`}
                value={p}
                disabled={disabled}
                invalid={Boolean(problems[i])}
                spellCheck={false}
                autoComplete="off"
                className="font-mono"
                onChange={(e) => onChange(patterns.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <IconButton label={`Remover padrão ${i + 1} de ${label}${p ? `: ${p}` : ''}`} disabled={disabled} onClick={() => onChange(patterns.filter((_, j) => j !== i))}>
                <span aria-hidden="true">×</span>
              </IconButton>
            </div>
            {problems[i] && <p role="alert" className="text-xs font-medium text-danger">{problems[i]}</p>}
          </li>
        ))}
      </ul>
      <Button disabled={disabled} onClick={() => { onChange([...patterns, '']); setFocusLast(true); }}>{addLabel}</Button>
    </fieldset>
  );
}

export const PATTERN_HELP = 'Exemplos: web/src/**  ·  **/*.tsx  ·  web/dist/**. “**” casa qualquer pasta; “*” casa dentro de uma pasta. Caminhos relativos à raiz do projeto.';
