import { useEffect, useRef } from 'react';

/**
 * Evento global `projects` (registro mudou: cadastro, remoção, limpeza). Usado por Picker e QuickSwitcher para recarregar a
 * lista. Reconexão automática do EventSource; se o servidor estiver fora, nada acontece (a lista continua como está).
 * A CLI não gera esse evento: nesse caso a lista é reconciliada ao voltar para a aba.
 */
export function useProjectsEvents(onChange: () => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events?project=*');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => { clearTimeout(timer); timer = setTimeout(() => cb.current(), 100); };
    es.addEventListener('projects', fire);
    const onVisible = () => { if (document.visibilityState === 'visible') fire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(timer); es.close(); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
}
