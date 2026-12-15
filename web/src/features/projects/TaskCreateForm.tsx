import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Field, TextArea, TextInput } from '../../components/ui/misc';

export interface TaskDraft { title: string; goal: string }

/**
 * Formulário único de nova tarefa (D-048): título obrigatório, objetivo opcional (várias linhas).
 * Reutilizado inline no QuickSwitcher e nos estados sem tarefa/concluída/encerrada do Workspace.
 * Não conhece a API: a camada de contexto faz a mutação e reconcilia. Em erro, mantém título e objetivo.
 */
export function TaskCreateForm({
  projectName, pipelineVersion, onSubmit, onCancel, cancelLabel = 'Cancelar', initial, onDraftChange, autoFocus = true, blocked,
}: {
  projectName: string;
  pipelineVersion?: number | null;
  onSubmit: (title: string, goal?: string) => Promise<unknown>;
  onCancel?: () => void;
  cancelLabel?: string;
  initial?: TaskDraft;
  onDraftChange?: (d: TaskDraft) => void;
  autoFocus?: boolean;
  /** Outra operação de contexto está em voo (ingestão, Dropzone…): não dá para criar agora. */
  blocked?: boolean;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [goal, setGoal] = useState(initial?.goal ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const mounted = useRef(true);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (autoFocus) titleRef.current?.focus(); }, [autoFocus]);

  const valid = title.trim().length > 0;
  const change = (t: string, g: string) => { setTitle(t); setGoal(g); setError(null); onDraftChange?.({ title: t, goal: g }); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || sending.current || blocked) return; // guard síncrono: Enter/clique repetidos não duplicam
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(title.trim(), goal.trim() ? goal : undefined);
    } catch (err) {
      if (!mounted.current) return;
      setError(
        err instanceof ApiError && err.isNetwork
          ? 'Sem resposta do servidor. Não repeti o envio: o estado foi recarregado. Confira a lista de tarefas antes de tentar de novo.'
          : (err as Error).message || 'Não foi possível criar a tarefa.',
      );
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Nova tarefa">
      <p className="text-xs text-muted">{projectName}{pipelineVersion ? ` · Pipeline v${pipelineVersion}` : ''}</p>
      <Field label="Título *" error={error}>
        {(p) => (
          <TextInput
            ref={titleRef}
            id={p.id}
            invalid={p.invalid}
            aria-describedby={p.describedBy}
            aria-required="true"
            autoComplete="off"
            value={title}
            disabled={busy}
            onChange={(e) => change(e.target.value, goal)}
            onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault(); }} // IME: Enter confirma a composição
          />
        )}
      </Field>
      <Field label="Objetivo (opcional)">
        {(p) => <TextArea id={p.id} rows={3} value={goal} disabled={busy} onChange={(e) => change(title, e.target.value)} />}
      </Field>
      <p className="text-xs text-muted">A nova tarefa ficará em foco. As demais permanecerão salvas.</p>
      {blocked && <p role="status" className="text-xs text-warning">Há uma operação em andamento. Aguarde para criar a tarefa.</p>}
      <div className="flex flex-col gap-2">
        <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={!valid || Boolean(blocked)}>Criar tarefa</Button>
        {onCancel && <Button block disabled={busy} onClick={onCancel}>{cancelLabel}</Button>}
      </div>
    </form>
  );
}
