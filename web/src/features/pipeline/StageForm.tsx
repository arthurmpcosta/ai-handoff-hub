import { useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { Field, Select, TextInput } from '../../components/ui/misc';
import { TOOLS, TOOL_LABEL, type StageDef, type Tool } from '../../api/types';
import { parseLimit, type StageErrors } from './draft';

export function StageForm({ stage, profiles, errors, onChange }: { stage: StageDef; profiles: string[]; errors: StageErrors; onChange: (patch: Partial<StageDef>) => void }) {
  const [limit, setLimit] = useState(stage.token_limit == null ? '' : String(stage.token_limit));
  const [limitError, setLimitError] = useState<string | undefined>();
  const setSection = (i: number, v: string) => onChange({ required_sections: stage.required_sections.map((s, j) => (j === i ? v : s)) });
  return (
    <div className="flex flex-col gap-3 rounded-md border border-line bg-raised p-3" data-testid={`stage-form-${stage.id}`}>
      <Field label="Nome" error={errors.label}>
        {(p) => <TextInput id={p.id} invalid={p.invalid} value={stage.label} onChange={(e) => onChange({ label: e.target.value })} />}
      </Field>
      <Field label="Ferramenta" error={errors.tool}>
        {(p) => (
          <Select id={p.id} invalid={p.invalid} value={stage.tool} onChange={(e) => onChange({ tool: e.target.value as Tool })}>
            {TOOLS.map((t) => <option key={t} value={t}>{TOOL_LABEL[t]}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Papel" hint="O que esta etapa faz.">
        {(p) => <TextInput id={p.id} value={stage.role} onChange={(e) => onChange({ role: e.target.value })} />}
      </Field>
      <fieldset className="flex flex-col gap-2" aria-describedby={errors.sections ? 'sections-err' : undefined}>
        <legend className="mb-1 text-sm font-medium">Seções obrigatórias</legend>
        {stage.required_sections.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <TextInput aria-label={`Seção obrigatória ${i + 1}`} invalid={!s.trim()} value={s} onChange={(e) => setSection(i, e.target.value)} />
            <IconButton label={`Remover seção ${s || i + 1}`} onClick={() => onChange({ required_sections: stage.required_sections.filter((_, j) => j !== i) })}>
              <span aria-hidden="true">×</span>
            </IconButton>
          </div>
        ))}
        {errors.sections && <p id="sections-err" role="alert" className="text-xs font-medium text-danger">{errors.sections}</p>}
        <Button variant="secondary" onClick={() => onChange({ required_sections: [...stage.required_sections, ''] })}>+ Adicionar seção</Button>
      </fieldset>
      <Field label="Perfil de contexto" error={errors.context_profile}>
        {(p) => (
          <Select id={p.id} invalid={p.invalid} value={stage.context_profile} onChange={(e) => onChange({ context_profile: e.target.value })}>
            {!profiles.includes(stage.context_profile) && <option value={stage.context_profile}>{stage.context_profile} (inexistente)</option>}
            {profiles.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Limite de tokens" hint="Vazio = sem limite." error={errors.token_limit ?? limitError}>
        {(p) => (
          <TextInput
            id={p.id}
            invalid={p.invalid}
            inputMode="numeric"
            value={limit}
            onChange={(e) => {
              setLimit(e.target.value);
              const r = parseLimit(e.target.value);
              setLimitError(r.error);
              // valor inválido mantém o último válido no rascunho, mas a validação final bloqueia (campo permanece sinalizado)
              onChange({ token_limit: r.error ? -1 : r.value });
            }}
          />
        )}
      </Field>
    </div>
  );
}
