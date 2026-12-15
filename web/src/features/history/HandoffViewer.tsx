import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { MarkdownViewer } from '../../components/ui/MarkdownViewer';
import { copyText } from '../../lib/clipboard';
import { useToast } from '../../components/ui/Toast';

/** Leitura somente. "Copiar" entrega o conteúdo ORIGINAL, sem reformatar e sem tocar no estado da tarefa. */
export function HandoffViewer({ content, name }: { content: string; name: string }) {
  const toast = useToast();
  const [raw, setRaw] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copyText(content).then((ok) => toast(ok ? `${name} copiado` : 'Não foi possível copiar', 'info'))}>Copiar conteúdo original</Button>
        <Button variant="ghost" aria-pressed={raw} onClick={() => setRaw((r) => !r)}>{raw ? 'Ver formatado' : 'Ver texto bruto'}</Button>
      </div>
      {raw ? (
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md bg-raised p-3 font-mono text-xs">{content}</pre>
      ) : (
        <MarkdownViewer source={content} />
      )}
    </div>
  );
}
