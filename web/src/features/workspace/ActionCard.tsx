import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Notice, EmptyState, Kbd } from '../../components/ui/misc';
import { TaskCreateForm } from '../projects/TaskCreateForm';
import { ReadyCard, type Refs } from './ReadyCard';
import type { PermanentProposal } from './PackXRay';
import { ContextProfileSelect } from './ContextProfileSelect';
import { ClaudeCodeCard } from './ClaudeCodeCard';
import { ValidationErrorCard } from './ValidationErrorCard';
import { PasteZone } from './PasteZone';
import { ToolBadge } from '../../components/ui/misc';
import type { Workspace } from '../../api/types';
import type { useWorkspaceState } from '../../hooks/useWorkspaceState';

type Ctrl = ReturnType<typeof useWorkspaceState>;

/** Card principal: primeiro conteúdo interativo, um único CTA dominante por estado. */
export function ActionCard({ ctrl, ws, pasteHint, onOpenHistory, onCreateTask, onReopenTask, onOpenSwitcher, onMakePermanent, onShowDropzone, onConfigureLink }: {
  ctrl: Ctrl; ws: Workspace; pasteHint: boolean; onOpenHistory: () => void;
  onMakePermanent: (p: PermanentProposal) => void;
  onShowDropzone: () => void;
  onConfigureLink?: () => void;
  onCreateTask: (title: string, goal?: string) => Promise<unknown>;
  onReopenTask: (id: string) => Promise<unknown>;
  onOpenSwitcher: () => void;
}) {
  const mode = ctrl.mode!;
  const { state } = ctrl;
  const card = useRef<HTMLDivElement>(null);
  const refs: Refs = { copy: useRef(null), dropzone: useRef(null), copyPrompt: useRef(null) };
  const runRef = useRef<HTMLButtonElement>(null);
  const historyRef = useRef<HTMLButtonElement>(null);
  const [creating, setCreating] = useState(false); // formulário inline (concluída/encerrada): estado de apresentação
  const [actionError, setActionError] = useState<string | null>(null);
  const busy = ctrl.contextBusy;
  // ao mudar de tarefa/modo, o formulário inline recolhe
  useEffect(() => { setCreating(false); setActionError(null); }, [ws.task?.id, mode]);

  // Foco no CTA da próxima etapa (D-025). Nunca rouba o foco se o usuário o moveu de propósito.
  const fr = state.focusRequest;
  useEffect(() => {
    if (!fr) return;
    const el = { copy: refs.copy, dropzone: refs.dropzone, copyPrompt: refs.copyPrompt, run: runRef, history: historyRef }[fr.target].current;
    if (!el) return; // ainda não montado; tenta de novo quando o modo mudar
    const ae = document.activeElement;
    const free = fr.force || !ae || ae === document.body || !document.contains(ae) || card.current?.contains(ae);
    if (free) el.focus();
    ctrl.consumeFocus(fr.id);
  }, [fr, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const stage = ws.stage;
  const profileSelect = stage ? (
    <ContextProfileSelect profiles={ws.profiles} value={ctrl.profile ?? stage.context_profile} defaultProfile={stage.context_profile} onChange={ctrl.setProfile} />
  ) : null;
  let body: React.ReactNode;
  switch (mode) {
    case 'no_task':
      body = (
        <div className="flex flex-col gap-3">
          <EmptyState title="Nenhuma tarefa em foco">{ws.tasks.length ? 'Crie uma tarefa para continuar, ou selecione uma existente.' : 'Crie a primeira tarefa para começar o ciclo da pipeline.'}</EmptyState>
          <TaskCreateForm projectName={ws.project.name} pipelineVersion={ws.contract.pipeline_version} onSubmit={onCreateTask} autoFocus={false} blocked={busy} />
          {ws.tasks.length > 0 && (
            <Button variant="ghost" onClick={onOpenSwitcher} disabled={busy}>Selecionar tarefa existente <Kbd>Ctrl K</Kbd></Button>
          )}
        </div>
      );
      break;
    case 'completed':
    case 'closed': {
      const closed = mode === 'closed';
      const lastStage = ws.pipeline?.stages.find((x) => x.id === ws.task?.current_stage)?.label ?? ws.task?.current_stage ?? '—';
      body = creating ? (
        <TaskCreateForm projectName={ws.project.name} pipelineVersion={ws.contract.pipeline_version} onSubmit={onCreateTask} onCancel={() => setCreating(false)} blocked={busy} />
      ) : (
        <div className="flex flex-col gap-3">
          {closed
            ? <Notice tone="info" title="Tarefa encerrada">O histórico permanece salvo. Reabrir não reinicia a pipeline.</Notice>
            : <Notice tone="success" title="✓ Tarefa concluída">Todas as etapas foram concluídas. Nada recomeça sozinho.</Notice>}
          <p className="break-anywhere text-sm font-medium">{ws.task?.id} · {ws.task?.title}</p>
          {closed && <p className="text-sm text-muted">Última etapa: {lastStage}</p>}
          {actionError && <p role="alert" className="text-sm font-medium text-danger">{actionError}</p>}
          {closed ? (
            <>
              <Button variant="primary" size="lg" block disabled={busy} onClick={() => { setActionError(null); void onReopenTask(ws.task!.id).catch((e) => setActionError((e as Error).message)); }}>Reabrir tarefa</Button>
              <Button block disabled={busy} onClick={() => setCreating(true)}>+ Nova tarefa</Button>
              <Button ref={historyRef} variant="ghost" block onClick={onOpenHistory}>Ver histórico</Button>
            </>
          ) : (
            <>
              <Button variant="primary" size="lg" block disabled={busy} onClick={() => setCreating(true)}>+ Nova tarefa</Button>
              <Button ref={historyRef} block onClick={onOpenHistory}>Ver histórico</Button>
            </>
          )}
          <p className="text-xs text-muted">Trocar tarefa · <Kbd>Ctrl K</Kbd></p>
        </div>
      );
      break;
    }
    case 'claude_code':
      body = <ClaudeCodeCard ref={runRef} ws={ws} />;
      break;
    case 'loading':
      body = (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Preparando pacote">
          {stage && <ToolBadge tool={stage.tool} />}
          <div className="skeleton h-9 w-2/3" />
          {profileSelect}
          <div className="skeleton h-2 w-full" />
          <div className="skeleton h-11 w-full" />
          <Button variant="primary" size="lg" block disabled>Preparando pacote…</Button>
        </div>
      );
      break;
    case 'pack_error':
      body = (
        <div className="flex flex-col gap-3">
          <Notice tone="danger" title="Não foi possível preparar o pacote" actions={<Button onClick={ctrl.refreshPack}>Tentar novamente</Button>}>
          {state.pack.error}
        </Notice>
          {profileSelect}
        </div>
      );
      break;
    case 'submitting':
      body = (
        <div className="flex flex-col gap-3" aria-busy="true">
          <p role="status" className="rounded-lg border-2 border-dashed border-control bg-raised p-4 text-center font-semibold">Validando handoff…</p>
          <p className="text-xs text-muted">Colagens e troca de contexto ficam bloqueadas até terminar.</p>
        </div>
      );
      break;
    case 'op_error':
      body = (
        <div className="flex flex-col gap-3">
          <Notice tone={state.opError?.stale ? 'warning' : 'danger'} title={state.opError?.stale ? 'Estado desatualizado' : 'Não foi possível concluir o envio'}>{state.opError?.message}</Notice>
          {!state.opError?.stale && state.pendingText && <Button variant="primary" size="lg" block onClick={ctrl.retrySubmit}>Tentar novamente</Button>}
          <Button variant="ghost" onClick={ctrl.dismissOpError}>{state.opError?.stale ? 'Entendi' : 'Descartar e recarregar'}</Button>
        </div>
      );
      break;
    case 'validation_error':
      body = (
        <div className="flex flex-col gap-4">
          <ValidationErrorCard result={state.validation!} stageLabel={stage?.label ?? ''} onDismiss={ctrl.dismissValidation} />
          {stage && <PasteZone tool={stage.tool} stageLabel={stage.label} hint={pasteHint} onManualSubmit={(t) => void ctrl.submit(t)} />}
        </div>
      );
      break;
    default:
      body = <ReadyCard ctrl={ctrl} ws={ws} mode={mode} refs={refs} pasteHint={pasteHint} onMakePermanent={onMakePermanent} onShowDropzone={onShowDropzone} onConfigureLink={onConfigureLink} />;
  }
  return (
    <section ref={card} aria-label="Ação da etapa" data-mode={mode} className="rounded-lg border border-line bg-surface p-3 sm:p-4">
      {body}
    </section>
  );
}
