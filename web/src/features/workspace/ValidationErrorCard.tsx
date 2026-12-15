import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';
import { copyText } from '../../lib/clipboard';
import { useToast } from '../../components/ui/Toast';
import type { IngestRejected } from '../../api/types';

export function ValidationErrorCard({ result, stageLabel, onDismiss }: { result: IngestRejected; stageLabel: string; onDismiss: () => void }) {
  const toast = useToast();
  // gesto explícito: a cópia é a primeira instrução do handler
  const copyRequest = () => {
    void copyText(result.reformatRequest).then((ok) => (ok ? toast('Pedido de reformatação copiado') : toast('Não foi possível copiar; selecione o texto abaixo.', 'info')));
  };
  return (
    <div className="flex flex-col gap-3" data-testid="validation-error">
      <Notice tone="danger" title="Handoff rejeitado — nada foi salvo">
        <p>A etapa continua <strong>{stageLabel}</strong>. Corrija e cole de novo.</p>
        <ul className="mt-2 list-disc pl-5">
          {result.errors.map((e, i) => (
            <li key={i} className="break-anywhere">
              {e.message}
              {e.expected != null && e.received != null && (
                <span className="block text-xs">Esperado: <code>{e.expected}</code> · Recebido: <code>{e.received}</code></span>
              )}
              {e.sections && <span className="block text-xs">Seções ausentes: {e.sections.join(', ')}</span>}
            </li>
          ))}
        </ul>
        {result.warnings.length > 0 && (
          <ul className="mt-2 list-disc pl-5 text-xs">{result.warnings.map((w, i) => <li key={i}>Aviso: {w.message}</li>)}</ul>
        )}
      </Notice>
      <Button variant="primary" size="lg" block onClick={copyRequest}>Copiar pedido de reformatação</Button>
      <p className="text-xs text-muted">Cole o pedido no mesmo chat (é um ajuste dentro da mesma etapa) e depois cole a resposta corrigida aqui.</p>
      <details className="text-xs">
        <summary className="min-h-11 cursor-pointer py-2">Ver o pedido</summary>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-raised p-2 font-mono">{result.reformatRequest}</pre>
      </details>
      <Button variant="ghost" onClick={onDismiss}>Fechar erros e colar de novo</Button>
    </div>
  );
}
