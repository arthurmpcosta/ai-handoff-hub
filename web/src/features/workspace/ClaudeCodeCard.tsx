import { forwardRef } from 'react';
import { Button } from '../../components/ui/Button';
import { Badge, Notice, ToolBadge } from '../../components/ui/misc';
import { copyText } from '../../lib/clipboard';
import { useToast } from '../../components/ui/Toast';
import { fmtTime } from '../../lib/handoff';
import type { Workspace } from '../../api/types';

const STATUS = {
  waiting: { tone: 'info', text: 'Aguardando execução no Claude Code' },
  running: { tone: 'warning', text: 'Executando' },
  completed: { tone: 'success', text: 'Concluído' },
} as const;

/** Etapa do Claude Code: comando /hub-run. Status só a partir de eventos/arquivos reais (marcador de run, handoff). */
export const ClaudeCodeCard = forwardRef<HTMLButtonElement, { ws: Workspace }>(function ClaudeCodeCard({ ws }, ref) {
  const toast = useToast();
  const cc = ws.claude_code;
  const copyRun = () => {
    void copyText('/hub-run').then((ok) => toast(ok ? 'Comando /hub-run copiado' : 'Não foi possível copiar /hub-run', 'info'));
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <ToolBadge tool="claude-code" />
        {cc && <Badge tone={STATUS[cc.status].tone}>{STATUS[cc.status].text}{cc.status === 'running' && cc.started_at ? ` desde ${fmtTime(cc.started_at)}` : ''}</Badge>}
      </div>
      <p className="text-sm text-muted">{ws.stage?.label} · Etapa atual</p>
      <pre className="rounded-md bg-raised p-3 font-mono text-base" aria-label="Comando">/hub-run</pre>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">Projeto</dt><dd className="break-anywhere font-medium">{ws.project.name} <span className="text-muted">({ws.project.slug})</span></dd>
        <dt className="text-muted">Tarefa</dt><dd className="break-anywhere font-medium">{ws.task?.id} · {ws.task?.title}</dd>
        <dt className="text-muted">Pasta</dt><dd className="break-anywhere font-mono text-xs">{ws.project.path}</dd>
      </dl>
      {ws.terminal?.diverges && (
        <Notice tone="warning" title="Terminal em outro projeto">O último comando do terminal veio de “{ws.terminal.slug}”. Abra o terminal em {ws.project.path} antes do /hub-run.</Notice>
      )}
      <Button ref={ref} variant="primary" size="lg" block onClick={copyRun}>Copiar /hub-run <span aria-hidden="true" className="opacity-80">Enter ↵</span></Button>
      <p className="text-xs text-muted">Cole no Claude Code, no terminal desse projeto. O retorno chega pelo terminal (<code>aihub ingest</code>); esta tela atualiza sozinha.</p>
    </div>
  );
});
