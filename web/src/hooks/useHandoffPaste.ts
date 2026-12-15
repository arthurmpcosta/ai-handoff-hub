import { useEffect, useRef } from 'react';
import { hasEnvelope, isEditable } from '../lib/handoff';
import { overlayCount } from '../components/ui/overlayStore';

interface Options {
  /** O modo atual aceita colagem (ver PASTE_ELIGIBLE). */
  eligible: boolean;
  /** Há uma zona de colagem visível: colagem sem envelope recebe orientação. */
  zoneVisible: boolean;
  onHandoff: (text: string) => void;
  onNoEnvelope: () => void;
}

/**
 * Listener de `paste` do Workspace (D-025). Lê SÓ o `clipboardData` do evento — nunca
 * `navigator.clipboard.read*`, nunca polling — e jamais escreve no clipboard.
 * Ignora campos editáveis, overlays abertos e modos não elegíveis; não intercepta texto comum
 * fora da zona de colagem.
 */
export function useHandoffPaste(opts: Options) {
  const ref = useRef(opts);
  ref.current = opts;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const o = ref.current;
      if (!o.eligible) return;
      if (isEditable(e.target) || isEditable(document.activeElement)) return;
      if (overlayCount() > 0) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (hasEnvelope(text)) {
        e.preventDefault();
        o.onHandoff(text);
      } else if (o.zoneVisible && text.trim()) {
        e.preventDefault();
        o.onNoEnvelope();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
}
