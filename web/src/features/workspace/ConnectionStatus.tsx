import type { Connection } from '../../hooks/useWorkspaceState';

export function ConnectionStatus({ conn }: { conn: Connection }) {
  const ok = conn === 'connected';
  return (
    <p role="status" className={`flex items-center gap-2 text-xs ${ok ? 'text-muted' : 'text-warning'}`}>
      <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${ok ? 'bg-success' : 'bg-warning'}`} />
      {conn === 'connected' ? 'Conectado ao servidor local' : conn === 'connecting' ? 'Conectando…' : 'Reconectando…'}
    </p>
  );
}
