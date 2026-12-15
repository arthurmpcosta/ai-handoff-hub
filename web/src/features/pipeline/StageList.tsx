import { useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { TOOL_LABEL, type Pipeline } from '../../api/types';
import { StageForm } from './StageForm';
import { addStage, duplicateStage, moveStage, removeStage, updateStage, type DraftErrors } from './draft';

/** Lista de etapas (cards empilhados), uma expandida por vez; reordenar por botões acessíveis. */
export function StageList({ draft, onChange, profiles, errors, lockedIds = [] }: { draft: Pipeline; onChange: (p: Pipeline) => void; profiles: string[]; errors: DraftErrors; lockedIds?: string[] }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [announce, setAnnounce] = useState('');

  const move = (i: number, d: -1 | 1) => {
    onChange(moveStage(draft, i, d));
    setExpanded((e) => (e === i ? i + d : e === i + d ? i : e));
    setAnnounce(`${draft.stages[i].label} movida para a posição ${i + d + 1}`);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      <ol className="flex flex-col gap-2">
        {draft.stages.map((s, i) => {
          const open = expanded === i;
          const err = errors.stages[i];
          return (
            <li key={s.id} className={`rounded-md border ${err ? 'border-danger' : 'border-line'} bg-surface`}>
              <div className="flex items-center gap-1 p-1">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? null : i)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left hover:bg-raised"
                >
                  <span className="tabular text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{s.label || '(sem nome)'}</span>
                  <span className="shrink-0 text-xs text-muted">{TOOL_LABEL[s.tool]}</span>
                  {err && <span role="img" aria-label="Etapa com erros" className="text-danger">!</span>}
                </button>
                <IconButton label={`Subir ${s.label}`} disabled={i === 0} onClick={() => move(i, -1)}><span aria-hidden="true">↑</span></IconButton>
                <IconButton label={`Descer ${s.label}`} disabled={i === draft.stages.length - 1} onClick={() => move(i, 1)}><span aria-hidden="true">↓</span></IconButton>
                <IconButton label={`Mais ações de ${s.label}`} aria-expanded={menu === i} onClick={() => setMenu(menu === i ? null : i)}><span aria-hidden="true">⋯</span></IconButton>
              </div>
              {menu === i && (
                <div className="flex flex-wrap gap-2 border-t border-line p-2">
                  <Button onClick={() => { onChange(duplicateStage(draft, i)); setMenu(null); }}>Duplicar</Button>
                  <Button variant="danger" onClick={() => { setConfirm(i); setMenu(null); }}>Remover</Button>
                </div>
              )}
              {open && (
                <div className="border-t border-line p-2">
                  {lockedIds.includes(s.id) && <p className="mb-2 text-xs text-muted">Tarefas em andamento continuam com a versão antiga desta etapa.</p>}
                  <StageForm stage={s} profiles={profiles} errors={err ?? {}} onChange={(patch) => onChange(updateStage(draft, i, patch))} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Button onClick={() => { const next = addStage(draft, profiles[0] ?? 'default'); onChange(next); setExpanded(next.stages.length - 1); }}>+ Adicionar etapa</Button>
      {confirm != null && draft.stages[confirm] && (
        <ConfirmDialog
          title="Remover etapa"
          danger
          confirmLabel="Remover etapa"
          message={<>Remover a etapa <strong>{draft.stages[confirm].label}</strong>? A mudança só vale depois de salvar.</>}
          onCancel={() => setConfirm(null)}
          onConfirm={() => { onChange(removeStage(draft, confirm)); setConfirm(null); setExpanded(null); }}
        />
      )}
    </div>
  );
}
