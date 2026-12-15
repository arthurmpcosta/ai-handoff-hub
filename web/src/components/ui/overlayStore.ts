import { useSyncExternalStore } from 'react';

/** Camadas modais abertas (Drawer/Dialog). Usado pelo paste (ignorar com overlay) e para `inert` no fundo. */
let count = 0;
const listeners = new Set<() => void>();

function apply() {
  const root = document.getElementById('root');
  if (root) {
    if (count > 0) root.setAttribute('inert', '');
    else root.removeAttribute('inert');
  }
  listeners.forEach((l) => l());
}
export function registerOverlay(): () => void {
  count++;
  apply();
  return () => {
    count = Math.max(0, count - 1);
    apply();
  };
}
export const overlayCount = () => count;
export function useOverlayCount() {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => count,
  );
}
