import { useEffect, useRef } from 'react';
import type { Workspace } from '../../api/types';

/** Trilha informativa: não avança nem retrocede por clique (D-027). Só ela rola na horizontal. */
export function PipelineStepper({ ws }: { ws: Workspace }) {
  const box = useRef<HTMLDivElement>(null);
  const stages = ws.pipeline?.stages ?? [];
  const idx = stages.findIndex((s) => s.state === 'current');
  const doneCount = stages.filter((s) => s.state === 'done').length;

  useEffect(() => {
    // centraliza a etapa ativa só dentro da trilha (sem rolar a página)
    const el = box.current?.querySelector<HTMLElement>('[aria-current="step"]');
    if (box.current && el && box.current.scrollWidth > box.current.clientWidth) {
      box.current.scrollLeft = el.offsetLeft - box.current.clientWidth / 2 + el.offsetWidth / 2;
    }
  }, [idx, stages.length]);

  if (!stages.length) return null;
  return (
    <section aria-labelledby="pipeline-title" className="rounded-lg border border-line bg-surface p-3">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="pipeline-title" className="text-xs font-semibold tracking-wide text-muted">PIPELINE</h2>
        <span className="tabular text-xs text-muted">{idx >= 0 ? `${idx + 1} de ${stages.length}` : `${doneCount} de ${stages.length}`}</span>
      </div>
      <div ref={box} className="relative overflow-x-auto pb-1" tabIndex={0} aria-label="Etapas da pipeline (rolável)">
        <ol className="flex min-w-max items-start gap-0">
          {stages.map((s, i) => {
            const current = s.state === 'current';
            return (
              <li key={s.id} aria-current={current ? 'step' : undefined} className="flex w-[84px] flex-col items-center text-center">
                <div className="flex w-full items-center">
                  <span className={`h-0.5 flex-1 ${i === 0 ? 'bg-transparent' : s.state === 'pending' ? 'bg-line' : 'bg-primary'}`} />
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                      s.state === 'done' ? 'border-primary bg-primary text-on-primary' : current ? 'border-primary bg-surface text-primary ring-4 ring-primary/25' : 'border-control bg-surface text-muted'
                    }`}
                  >
                    {s.state === 'done' ? '✓' : current ? '●' : '○'}
                  </span>
                  <span className={`h-0.5 flex-1 ${i === stages.length - 1 ? 'bg-transparent' : s.state === 'done' ? 'bg-primary' : 'bg-line'}`} />
                </div>
                <span className={`mt-1 break-anywhere px-0.5 text-xs leading-tight ${current ? 'font-bold text-fg' : 'text-muted'}`}>{s.label}</span>
                <span className="sr-only">{s.state === 'done' ? 'concluída' : current ? 'etapa atual' : 'pendente'}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mt-1 break-anywhere text-xs text-muted">
        {ws.stage ? <>Atual: <strong className="text-fg">{ws.stage.label}</strong>. </> : 'Pipeline concluída. '}
        {ws.next_stage ? <>Próxima: {ws.next_stage.label}</> : ws.stage ? 'Última etapa.' : null}
      </p>
    </section>
  );
}
