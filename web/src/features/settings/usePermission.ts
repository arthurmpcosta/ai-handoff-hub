import { useCallback, useState } from 'react';

export type PermState = 'default' | 'granted' | 'denied' | 'unsupported' | 'requesting' | 'error';

const read = (): PermState => (typeof Notification === 'undefined' ? 'unsupported' : (Notification.permission as PermState));

/** Permissão do navegador (não persistida). `request` só deve ser chamado direto do handler de clique. */
export function usePermission() {
  const [state, setState] = useState<PermState>(read);
  const request = useCallback(() => {
    if (typeof Notification === 'undefined') return setState('unsupported');
    setState('requesting');
    try {
      const r = Notification.requestPermission();
      void Promise.resolve(r).then((p) => setState(p as PermState), () => setState('error'));
    } catch { setState('error'); }
  }, []);
  return { state, request };
}
