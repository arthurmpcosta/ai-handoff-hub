import { Button } from '../../components/ui/Button';
import type { Workspace } from '../../api/types';

export type ResourceKind = 'decisions' | 'lastHandoff' | 'history' | 'pipeline';

export function ResourceShortcuts({ ws, onOpen }: { ws: Workspace; onOpen: (k: ResourceKind) => void }) {
  return (
    <nav aria-label="Recursos do projeto" className="grid grid-cols-2 gap-2">
      <Button onClick={() => onOpen('decisions')}>Decisões <span className="tabular text-muted">{ws.decisions_count}</span></Button>
      <Button onClick={() => onOpen('lastHandoff')} disabled={!ws.last_handoff} title={ws.last_handoff ? undefined : 'Nenhum handoff ainda'}>Último handoff</Button>
      <Button onClick={() => onOpen('history')} disabled={!ws.task}>Histórico</Button>
      <Button onClick={() => onOpen('pipeline')}>Pipeline</Button>
    </nav>
  );
}
