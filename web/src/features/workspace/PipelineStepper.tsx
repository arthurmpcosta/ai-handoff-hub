import { useLayoutEffect, useRef } from 'react';
import type { Workspace } from '../../api/types';

/** Centraliza o item atual só dentro do contêiner (D-039/D-051): scrollTo calculado, nunca scrollIntoView. */
export function centerCurrent(container: HTMLElement, behavior: ScrollBehavior): boolean {
  const current = container.querySelector<HTMLElement>('[aria-current="step"]');
  if (!current) return false;
  const outer = container.getBoundingClientRect();
  const inner = current.getBoundingClientRect();
  const center = container.scrollLeft + inner.left - outer.left - container.clientLeft + inner.width / 2;
  const max = Math.max(0, container.scrollWidth - container.clientWidth);
  const target = Math.min(max, Math.max(0, center - container.clientWidth / 2));
  if (Math.abs(target - container.scrollLeft) < 1) return true;
  container.scrollTo({ left: target, behavior });
  return true;
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Trilha informativa: não avança nem retrocede por clique (D-027). Só ela rola na horizontal. */
export function PipelineStepper({ ws }: { ws: Workspace }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<string | null>(null);
  const stages = ws.pipeline?.stages ?? [];
  const idx = stages.findIndex((s) => s.state === 'current');
  const doneCount = stages.filter((s) => s.state === 'done').length;
  // identidade relevante: tarefa, etapa e a própria trilha (snapshot). Atualizações SSE sem mudança não recentralizam.
  const identity = `${ws.project.slug}|${ws.task?.id ?? ''}|${ws.stage?.id ?? ''}|${ws.pipeline?.version ?? ''}|${stages.map((s) => s.id).join(',')}`;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const first = seen.current === null;
    seen.current = identity;
    centerCurrent(el, first || reducedMotion() ? 'instant' : 'smooth');
  }, [identity]);

  // redimensionamento (rotação, zoom, aside): recalcula sem animação, sem brigar com rolagem manual contínua
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      centerCurrent(el, 'instant');
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
              <li key={s.id} aria-current={current ? 'step' : undefined} className="flex min-w-[84px] max-w-[120px] flex-col items-center text-center">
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
                <span className={`mt-1 hyphens-none px-0.5 text-xs [overflow-wrap:break-word] [word-break:normal] leading-tight ${current ? 'font-bold text-fg' : 'text-muted'}`}>{s.label}</span>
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
