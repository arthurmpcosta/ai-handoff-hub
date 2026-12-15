import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';
import type { Workspace } from '../../api/types';

export interface AlertHandlers {
  contractReady: boolean;
  onCopyContract: () => void;
  onTerminalDetails: () => void;
  onGitDetails: () => void;
}

/** Faixa compacta antes do card. Só mostra sinais confirmados pelo backend. */
export function AlertStrip({ ws, h }: { ws: Workspace; h: AlertHandlers }) {
  const items: React.ReactNode[] = [];
  if (ws.contract.outdated) {
    items.push(
      <Notice key="contract" tone="warning" title="Contrato desatualizado" actions={<Button onClick={h.onCopyContract} disabled={!h.contractReady}>Copiar novo contrato</Button>}>
        A pipeline mudou desde o último contrato. Cole o novo nas instruções fixas de cada chat.
      </Notice>,
    );
  }
  if (ws.terminal?.diverges) {
    items.push(
      <Notice key="term" tone="warning" title="Terminal em outro projeto" actions={<Button onClick={h.onTerminalDetails}>Ver detalhes</Button>}>
        O terminal está em “{ws.terminal.slug}”, não em “{ws.project.slug}”.
      </Notice>,
    );
  }
  if (ws.git.available && (ws.git.ahead ?? 0) > 0) {
    items.push(
      <Notice key="git" tone="info" title={`${ws.git.ahead} commit(s) não enviado(s)`} actions={<Button onClick={h.onGitDetails}>Ver status</Button>}>
        O GitHub dos chats não vê esses commits. O pacote colado continua sendo a fonte da verdade.
      </Notice>,
    );
  }
  if (!items.length) return null;
  return <div className="flex flex-col gap-2" aria-label="Alertas">{items}</div>;
}
