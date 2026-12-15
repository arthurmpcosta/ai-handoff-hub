import { useId } from 'react';
import { Select } from '../../components/ui/misc';

export function ContextProfileSelect({ profiles, value, defaultProfile, onChange, disabled }: { profiles: string[]; value: string; defaultProfile: string; onChange: (p: string) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">Perfil de contexto</label>
      <Select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {profiles.map((p) => (
          <option key={p} value={p}>{p}{p === defaultProfile ? ' (padrão da etapa)' : ''}</option>
        ))}
      </Select>
    </div>
  );
}
