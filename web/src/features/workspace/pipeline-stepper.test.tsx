import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { PipelineStepper, centerCurrent } from './PipelineStepper';
import { makeWs } from '../../test/fake';
import type { Workspace } from '../../api/types';

const ITEM = 84;
const TRAIL = 'Etapas da pipeline (rolável)';
let scrollTo: ReturnType<typeof vi.fn>;
let clientWidth = 400;
let scrollWidth = 1000;
const orig = { rect: HTMLElement.prototype.getBoundingClientRect, cw: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'), sw: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth') };

beforeEach(() => {
  clientWidth = 400;
  scrollWidth = 1000;
  scrollTo = vi.fn();
  (Element.prototype as any).scrollTo = scrollTo;
  Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get() { return this.getAttribute?.('aria-label') === TRAIL ? clientWidth : 0; } });
  Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get() { return this.getAttribute?.('aria-label') === TRAIL ? scrollWidth : 0; } });
  // geometria simulada: trilha em x=0; cada item ocupa 84px, deslocado pelo scrollLeft atual
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.getAttribute('aria-label') === TRAIL) return { left: 0, top: 0, right: clientWidth, bottom: 50, width: clientWidth, height: 50, x: 0, y: 0, toJSON() {} };
    if (this.tagName === 'LI' && this.parentElement?.tagName === 'OL') {
      const i = [...this.parentElement.children].indexOf(this);
      const left = i * ITEM - ((this.closest(`[aria-label="${TRAIL}"]`) as HTMLElement | null)?.scrollLeft ?? 0);
      return { left, top: 0, right: left + ITEM, bottom: 50, width: ITEM, height: 50, x: left, y: 0, toJSON() {} };
    }
    return orig.rect.call(this);
  };
});
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = orig.rect;
  if (orig.cw) Object.defineProperty(Element.prototype, 'clientWidth', orig.cw);
  if (orig.sw) Object.defineProperty(Element.prototype, 'scrollWidth', orig.sw);
  delete (Element.prototype as any).scrollTo;
  vi.restoreAllMocks();
});

const at = (stageId: string, over: Partial<Workspace> = {}) => makeWs({ stageId, ...over });
const target = (i: number) => Math.min(scrollWidth - clientWidth, Math.max(0, i * ITEM + ITEM / 2 - clientWidth / 2));

describe('PipelineStepper — centralização (D-039/D-051)', () => {
  it('primeira renderização: scrollTo calculado, sem animação, só no contêiner', () => {
    const intoView = vi.spyOn(Element.prototype, 'scrollIntoView' as any);
    const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(<PipelineStepper ws={at('implementacao')} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ left: target(3), behavior: 'instant' });
    expect(target(3)).toBe(94);
    expect(intoView).not.toHaveBeenCalled(); // nunca scrollIntoView (rolaria a página)
    expect(windowScroll).not.toHaveBeenCalled();
  });

  it('troca de etapa anima suavemente; mesma identidade (atualização SSE sem mudança) não recentraliza', () => {
    const { rerender } = render(<PipelineStepper ws={at('uiux')} />);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: target(2), behavior: 'instant' });
    scrollTo.mockClear();
    rerender(<PipelineStepper ws={at('uiux', { generated_at: 'outro instante', decisions_count: 99 })} />); // SSE sem mudança relevante
    expect(scrollTo).not.toHaveBeenCalled();
    rerender(<PipelineStepper ws={at('implementacao')} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ left: target(3), behavior: 'smooth' });
  });

  it('troca de tarefa com o MESMO índice ativo e a mesma quantidade de etapas também recentraliza', () => {
    const { rerender } = render(<PipelineStepper ws={at('uiux')} />);
    scrollTo.mockClear();
    const other = at('uiux');
    other.task = { ...other.task!, id: 'T-002', title: 'Outra' };
    rerender(<PipelineStepper ws={other} />);
    // mesma geometria de destino: o cálculo é igual, mas a decisão de recentralizar vem da identidade da tarefa
    const el = document.querySelector(`[aria-label="${TRAIL}"]`) as HTMLElement;
    el.scrollLeft = 300; // usuário rolou manualmente; a troca de tarefa traz a etapa atual de volta
    rerender(<PipelineStepper ws={{ ...other, task: { ...other.task!, id: 'T-003' } }} />);
    expect(scrollTo).toHaveBeenCalled();
    expect(scrollTo.mock.calls.at(-1)![0].behavior).toBe('smooth');
  });

  it('prefers-reduced-motion: sempre instantâneo', () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} })) as any;
    try {
      const { rerender } = render(<PipelineStepper ws={at('uiux')} />);
      rerender(<PipelineStepper ws={at('implementacao')} />);
      expect(scrollTo.mock.calls.map((c) => c[0].behavior)).toEqual(['instant', 'instant']);
    } finally { window.matchMedia = real; }
  });

  it('respeita os limites da rolagem: etapa inicial e final ficam visíveis (alvo dentro de [0, max])', () => {
    expect(target(0)).toBe(0);
    expect(target(12)).toBe(600); // max = scrollWidth - clientWidth
    const box = document.createElement('div');
    box.innerHTML = '<ol><li aria-current="step"></li></ol>';
    document.body.append(box);
    expect(centerCurrent(box, 'auto')).toBe(true);
    box.remove();
  });

  it('sem etapa atual (concluída/encerrada sem etapa): não tenta centralizar nem quebra', () => {
    const done = at('fim');
    expect(() => render(<PipelineStepper ws={done} />)).not.toThrow();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
  });

  it('redimensionamento recalcula a centralização sem animação', () => {
    let cb: () => void = () => {};
    (globalThis as any).ResizeObserver = class { constructor(f: () => void) { cb = f; } observe() {} disconnect() {} };
    render(<PipelineStepper ws={at('implementacao')} />);
    scrollTo.mockClear();
    clientWidth = 300;
    cb();
    expect(scrollTo).toHaveBeenCalledWith({ left: target(3), behavior: 'instant' });
    delete (globalThis as any).ResizeObserver;
  });

  it('aria-current só na etapa atual; rótulos longos quebram por palavra (sem quebrar no meio) e a largura-base é de 84px', () => {
    const { container } = render(<PipelineStepper ws={at('implementacao')} />);
    const current = container.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Implementação');
    const li = container.querySelector('li')!;
    expect(li.className).toContain('min-w-[84px]');
    const label = [...container.querySelectorAll('li span')].find((s) => s.textContent === 'Implementação')!;
    expect(label.className).not.toContain('break-anywhere'); // overflow-wrap:anywhere quebrava "Implementaç/ão"
    expect(label.className).toContain('[word-break:normal]');
    expect(label.className).toContain('[overflow-wrap:break-word]');
  });

  it('a trilha é o único contêiner rolável e a posição vem do próprio contêiner', () => {
    const { container } = render(<PipelineStepper ws={at('uiux')} />);
    const trail = container.querySelector(`[aria-label="${TRAIL}"]`) as HTMLElement;
    expect(trail.className).toContain('overflow-x-auto');
    expect(trail.className).toContain('relative'); // contém os sr-only absolutos (senão a página ganha overflow)
    expect(container.querySelector('section')!.className).not.toContain('overflow-x-auto');
  });
});
