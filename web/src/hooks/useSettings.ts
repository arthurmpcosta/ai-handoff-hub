import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { SettingsDoc } from '../api/types';

export interface SettingsState {
  doc: SettingsDoc | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  /** Resposta autoritativa de um PUT: vira o estado conhecido (o eco SSE do mesmo hash é ignorado). */
  accept: (doc: SettingsDoc) => void;
}

/**
 * Estado persistido das configurações globais (D-179), de propriedade do AppShell. Carrega quando `active` (drawer aberto)
 * e reconcilia pelo evento SSE `settings { sha256 }`: hash igual ao conhecido (eco da própria gravação) é ignorado.
 * Nunca inicializa com defaults graváveis: `doc` é null até o GET concluir.
 */
export function useSettings(active: boolean): SettingsState {
  const [doc, setDoc] = useState<SettingsDoc | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = useRef<string | null>(null);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await api.settings();
      if (my !== seq.current) return;
      known.current = d.sha256;
      setDoc(d);
    } catch (e) {
      if (my === seq.current) setError((e as Error).message);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);

  const accept = useCallback((d: SettingsDoc) => { seq.current++; known.current = d.sha256; setDoc(d); setError(null); setLoading(false); }, []);

  useEffect(() => {
    if (!active) return;
    void reload();
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events?project=*');
    es.addEventListener('settings', (ev) => {
      let sha: string | undefined;
      try { sha = JSON.parse((ev as MessageEvent).data)?.sha256; } catch { /* payload inválido: reconcilia mesmo assim */ }
      if (sha !== undefined && sha === known.current) return;
      void reload();
    });
    return () => { es.close(); seq.current++; known.current = null; setDoc(null); };
  }, [active, reload]);

  return { doc, loading, error, reload, accept };
}
