import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Kbd, Notice } from '../../components/ui/misc';
import { TOOL_LABEL, type Tool } from '../../api/types';

/** Zona tracejada de colagem (Ctrl+V). O listener é global ao Workspace; aqui só há orientação e um campo alternativo. */
export function PasteZone({ tool, stageLabel, hint, disabled, onManualSubmit }: { tool: Tool; stageLabel: string; hint?: boolean; disabled?: boolean; onManualSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <section aria-label="Zona de colagem" className="flex flex-col gap-2">
      <div className="rounded-lg border-2 border-dashed border-control bg-raised p-4 text-center">
        <p className="font-semibold">Cole o HANDOFF aqui (Ctrl+V)</p>
        <p className="mt-1 text-xs text-muted">
          Esperando retorno de {TOOL_LABEL[tool]} · {stageLabel}. Use o botão copiar do bloco no chat e pressione <Kbd>Ctrl</Kbd> + <Kbd>V</Kbd> aqui.
        </p>
      </div>
      {hint && (
        <Notice tone="warning">Não encontrei o bloco HANDOFF no texto colado (faltam os marcadores &lt;!-- HANDOFF:START --&gt; / END). Copie o bloco inteiro do chat.</Notice>
      )}
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer py-2 text-muted">Prefiro colar em um campo de texto</summary>
        <div className="flex flex-col gap-2 pt-1">
          <label htmlFor="manual-handoff" className="sr-only">Texto do handoff</label>
          <textarea
            id="manual-handoff"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="w-full rounded-md border border-control bg-surface p-2 font-mono text-xs"
            placeholder="Cole aqui o bloco HANDOFF"
          />
          <Button disabled={disabled || !text.trim()} onClick={() => onManualSubmit(text)}>Enviar handoff</Button>
        </div>
      </details>
    </section>
  );
}
