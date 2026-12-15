import { useId, useState } from 'react';
import type { OmittedFile } from '../../api/types';

const REASON = { size: 'arquivo acima do limite de tamanho', binary: 'arquivo binário' } as const;

/**
 * Arquivos que casaram com o perfil mas não entraram (D-065): tamanho ou binário. É uma área independente das exclusões
 * pontuais do usuário, sem checkbox: omissão automática não pode ser forçada, e segredos nunca aparecem aqui.
 */
export function OmittedFileList({ omitted }: { omitted: OmittedFile[] | undefined }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const count = omitted?.length ?? 0;
  return (
    <section aria-label="Arquivos omitidos" className="flex flex-col gap-1">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex min-h-11 items-center justify-between gap-2 rounded-md px-1 text-left text-sm font-semibold">
        <span>Arquivos omitidos{omitted ? ` (${count})` : ''}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div id={id}>
          {!omitted ? <p className="text-sm text-muted">Informação indisponível.</p> : count === 0 ? <p className="text-sm text-muted">Nenhum arquivo omitido.</p> : (
            <ul className="flex flex-col gap-1">
              {omitted.map((o) => (
                <li key={o.path} className="text-sm">
                  <span className="break-anywhere font-mono text-xs">{o.path}</span>
                  <span className="block text-xs text-muted">{REASON[o.reason]}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-muted">Arquivos sensíveis (.env, chaves, credenciais) são sempre excluídos e não aparecem aqui.</p>
        </div>
      )}
    </section>
  );
}
