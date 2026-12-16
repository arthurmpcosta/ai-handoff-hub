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
  const parts = cc?.plan?.parts ?? [];
  const hasPlan = parts.length > 0;
  const allDone = hasPlan && parts.every((p) => p.checkpoint);
  const nextPart = hasPlan && !allDone ? (parts.find((p) => !p.checkpoint)?.id ?? null) : null;
  // Fonte única (D-138): texto exibido, CTA, clipboard e toast.
  const command = nextPart ? `/hub-run ${nextPart}` : '/hub-run';
  const done = parts.filter((p) => p.checkpoint).length;
  const copyRun = () => {
    void copyText(command).then((ok) => toast(ok ? `Comando ${command} copiado` : `Não foi possível copiar ${command}`, 'info'));
  };
  const cmds = ws.commands;
  const copyUpdate = () => {
    void copyText('aihub install-commands --force').then((ok) => toast(ok ? 'Comando de atualização copiado' : 'Não foi possível copiar o comando', 'info'));
  };
  const copyMcp = () => {
    void copyText('aihub install-mcp').then((ok) => toast(ok ? 'Comando aihub install-mcp copiado' : 'Não foi possível copiar o comando', 'info'));
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <ToolBadge tool="claude-code" />
        {cc && <Badge tone={STATUS[cc.status].tone}>{STATUS[cc.status].text}{cc.status === 'running' && cc.started_at ? ` desde ${fmtTime(cc.started_at)}` : ''}</Badge>}
      </div>
      <p className="text-sm text-muted">{ws.stage?.label} · Etapa atual</p>
      {cmds?.needs_update && (
        <Notice tone="warning" title="Comandos do Hub desatualizados">
          <p>Atualize os comandos instalados no terminal.{cmds.missing.length > 0 && ` Ausentes: ${cmds.missing.join(', ')}.`}</p>
          <Button variant="secondary" size="md" className="mt-2" onClick={copyUpdate}>Copiar <span className="break-anywhere font-mono">aihub install-commands --force</span></Button>
        </Notice>
      )}
      {hasPlan && (
        <section aria-label="Plano de execução" className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm"><span className="font-medium">Plano de execução</span><span className="text-muted">{done} de {parts.length}</span></div>
          <progress className="h-2 w-full" max={parts.length} value={done} aria-label={`${done} de ${parts.length} partes com checkpoint`} />
          <ul className="flex flex-col gap-1 text-sm">
            {parts.map((p) => {
              const running = cc?.status === 'running' && cc.part === p.id && !p.checkpoint;
              const next = p.id === nextPart;
              return (
                <li key={p.id} className="break-anywhere flex items-center justify-between gap-2">
                  <span className="font-mono"><span aria-hidden="true">{p.checkpoint ? '✓ ' : next ? '◉ ' : '○ '}</span>{p.id}</span>
                  <span className={p.checkpoint ? 'text-success' : running ? 'text-warning' : next ? 'text-primary' : 'text-muted'}>
                    {p.checkpoint ? 'Checkpoint salvo' : running ? 'Execução registrada' : next ? 'Próxima parte' : 'Pendente'}
                  </span>
                </li>
              );
            })}
          </ul>
          {allDone && <p className="text-sm">Todas as partes possuem checkpoint. Falta a validação e o handoff final.</p>}
        </section>
      )}
      <pre className="break-anywhere whitespace-pre-wrap rounded-md bg-raised p-3 font-mono text-base" aria-label="Comando">{command}</pre>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">Projeto</dt><dd className="break-anywhere font-medium">{ws.project.name} <span className="text-muted">({ws.project.slug})</span></dd>
        <dt className="text-muted">Tarefa</dt><dd className="break-anywhere font-medium">{ws.task?.id} · {ws.task?.title}</dd>
        <dt className="text-muted">Pasta</dt><dd className="break-anywhere font-mono text-xs">{ws.project.path}</dd>
      </dl>
      {ws.terminal?.diverges && (
        <Notice tone="warning" title="Terminal em outro projeto">O último comando do terminal veio de “{ws.terminal.slug}”. Abra o terminal em {ws.project.path} antes do /hub-run.</Notice>
      )}
      <Button ref={ref} variant="primary" size="lg" block onClick={copyRun}>Copiar {command} <span aria-hidden="true" className="opacity-80">Enter ↵</span></Button>
      {hasPlan && <p className="text-xs text-muted">Salve o checkpoint antes de rodar <code>/clear</code>; depois do <code>/clear</code>, use o próximo <code>/hub-run</code>.</p>}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Configurar MCP (opcional)</summary>
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-xs text-muted">O MCP permite ao Claude Code chamar o briefing, o checkpoint e a ingestão diretamente; o fluxo por <code>/hub-run</code> e CLI continua valendo sem ele. Rode o comando abaixo no terminal e siga o que ele imprimir.</p>
          <Button variant="secondary" size="md" onClick={copyMcp}>Copiar <span className="break-anywhere font-mono">aihub install-mcp</span></Button>
        </div>
      </details>
      <p className="text-xs text-muted">Cole no Claude Code, no terminal desse projeto. O retorno chega pelo terminal (<code>aihub ingest</code>); esta tela atualiza sozinha.</p>
    </div>
  );
});
