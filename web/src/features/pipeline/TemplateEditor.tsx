import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../../api/client';
import type { TemplateDoc, TemplateEntry, TemplateVariable, TemplateWarning } from '../../api/types';
import { TOOL_LABEL } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { UnsavedDialog } from '../../components/ui/UnsavedDialog';
import { Field, Notice, Select } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { copyText } from '../../lib/clipboard';
import type { ShellApi } from './configShell';
import { LiveImpactNotice } from './LiveImpactNotice';
import { TemplateConflict } from './TemplateConflict';
import { TemplateVariables } from './TemplateVariables';

type Conflict = { content: string; sha256: string; exists: boolean; what: 'salvar' | 'restaurar' };
type Result = { kind: 'saved' | 'reset'; warnings: TemplateWarning[] } | null;

/**
 * Aba Templates (D-057/D-063/D-069/D-073/D-080): textarea nativo (sem editor de código), variáveis do catálogo do core,
 * avisos não bloqueantes, impacto de template vivo e recuperação de conflito por hash — sem retry que sobrescreva.
 */
export function TemplateEditor({ slug, shell, onRequestClose, onSaved }: { slug: string; shell: ShellApi; onRequestClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<{ templates: TemplateEntry[]; variables: TemplateVariable[] } | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [stage, setStage] = useState('');
  const [doc, setDoc] = useState<TemplateDoc | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [showDisk, setShowDisk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmUseDisk, setConfirmUseDisk] = useState(false);
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);

  const loadList = useCallback(async () => {
    try {
      const r = await api.templates(slug);
      setList(r);
      setListError(null);
      setStage((s) => s || (r.templates.find((t) => t.in_pipeline)?.stage_id ?? r.templates[0]?.stage_id ?? ''));
      return r;
    } catch (e) {
      setListError((e as Error).message);
      return null;
    }
  }, [slug]);
  useEffect(() => { void loadList(); }, [loadList]);

  const loadDoc = useCallback(async (id: string) => {
    setDoc(null);
    setDocError(null);
    try {
      const d = await api.template(slug, id);
      setDoc(d);
      setDraft(d.content);
      setResult(null); setConflict(null); setError(null); setShowDisk(false);
    } catch (e) {
      setDocError((e as Error).message);
    }
  }, [slug]);
  useEffect(() => { if (stage) void loadDoc(stage); }, [stage, loadDoc]);

  // reposiciona o cursor depois de inserir uma variável (preserva foco e seleção)
  useEffect(() => {
    if (caret.current != null && taRef.current) {
      taRef.current.focus();
      taRef.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [draft]);

  const dirty = Boolean(doc && draft !== doc.content);
  const entry = useMemo(() => list?.templates.find((t) => t.stage_id === stage), [list, stage]);

  const applyDoc = (d: TemplateDoc, kind: 'saved' | 'reset') => {
    setDoc(d); setDraft(d.content); setConflict(null); setError(null); setShowDisk(false);
    setResult({ kind, warnings: d.warnings });
    void loadList();
    onSaved();
  };

  const save = useCallback(async (): Promise<boolean> => {
    if (!doc || savingRef.current) return false;
    setError(null);
    setResult(null);
    savingRef.current = true;
    setSaving(true);
    try {
      const r = await api.saveTemplate(slug, stage, draft, doc.sha256);
      applyDoc(r, 'saved');
      toast(r.warnings.length ? 'Template salvo com avisos' : 'Template salvo');
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'template_conflict') {
        const d = e.details as { content: string; sha256: string; exists: boolean };
        setConflict({ ...d, what: 'salvar' });
      } else if (e instanceof ApiError && e.isNetwork) {
        // Resposta perdida: sem retry. Lê o que está no disco; sucesso só se o conteúdo salvo é o do rascunho.
        try {
          const fresh = await api.template(slug, stage);
          if (fresh.content === draft && fresh.sha256 !== doc.sha256) { applyDoc(fresh, 'saved'); toast('Template salvo — confirmado depois de uma resposta perdida'); return true; }
          setError('Sem resposta do servidor ao salvar. Conferi o disco: ele ainda não contém este rascunho. Você pode tentar de novo.');
        } catch { setError('Sem resposta do servidor e não foi possível conferir o que foi salvo. Verifique a conexão antes de repetir.'); }
      } else setError((e as Error).message);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [doc, slug, stage, draft, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = async () => {
    if (!doc || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const r = await api.resetTemplate(slug, stage, doc.sha256);
      setConfirmReset(false);
      applyDoc(r, 'reset');
      toast('Template restaurado ao padrão');
    } catch (e) {
      setConfirmReset(false);
      if (e instanceof ApiError && e.code === 'template_conflict') {
        const d = e.details as { content: string; sha256: string; exists: boolean };
        setConflict({ ...d, what: 'restaurar' });
      } else if (e instanceof ApiError && e.isNetwork) {
        setError('Sem resposta do servidor. Não repeti a restauração; confira o template antes de tentar de novo.');
        void loadDoc(stage);
      } else setError((e as Error).message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  const { report } = shell;
  useEffect(() => { report({ dirty, saving, save: () => saveRef.current() }); }, [dirty, saving, report]);

  const guarded = (run: () => void) => {
    if (saving) return;
    if (!dirty) return run();
    setPendingError(null);
    setPending({ run });
  };

  const insert = (token: string) => {
    const ta = taRef.current;
    const start = ta?.selectionStart ?? draft.length;
    const end = ta?.selectionEnd ?? draft.length;
    caret.current = start + token.length;
    setDraft(draft.slice(0, start) + token + draft.slice(end));
  };

  const footer = (
    <div className="flex gap-2">
      <Button block onClick={onRequestClose}>Cancelar</Button>
      <Button block variant="primary" loading={saving} disabled={!doc || !dirty} onClick={() => void save()}>Salvar template</Button>
    </div>
  );

  if (listError && !list) return <Notice tone="danger" title="Não foi possível carregar os templates" actions={<Button onClick={() => void loadList()}>Tentar novamente</Button>}>{listError}</Notice>;
  if (!list) return <div className="skeleton h-40" aria-busy="true" aria-label="Carregando templates" />;

  return (
    <div className="flex flex-col gap-4">
      {shell.footer && createPortal(footer, shell.footer)}

      <Field label="Etapa">
        {(f) => (
          <Select id={f.id} value={stage} disabled={saving} onChange={(e) => guarded(() => setStage(e.target.value))}>
            {list.templates.map((t) => <option key={t.stage_id} value={t.stage_id}>{t.label} · {TOOL_LABEL[t.tool]}{t.in_pipeline ? '' : ' (fora da pipeline atual)'}</option>)}
          </Select>
        )}
      </Field>
      {entry && (
        <p className="text-sm"><span className="text-muted">Arquivo:</span> <span className="break-anywhere font-mono">{entry.template}</span>
          {!entry.in_pipeline && <span className="block text-xs text-warning">Esta etapa não está mais na pipeline atual, mas tarefas abertas ainda a usam.</span>}
          {doc && !doc.exists && <span className="block text-xs text-warning">O arquivo não existe: mostrando o padrão. Salvar cria o arquivo.</span>}
        </p>
      )}

      {docError && <Notice tone="danger" title="Template indisponível" actions={<Button onClick={() => void loadDoc(stage)}>Tentar novamente</Button>}>{docError}</Notice>}
      {!doc && !docError && <div className="skeleton h-40" aria-busy="true" aria-label="Carregando template" />}

      {doc && (
        <>
          <TemplateVariables variables={doc.variables.length ? doc.variables : list.variables} onInsert={insert} disabled={saving} />

          <div className="flex flex-col gap-1">
            <label htmlFor="template-content" className="text-sm font-medium">Conteúdo do template</label>
            <textarea
              id="template-content"
              ref={taRef}
              value={draft}
              disabled={saving}
              spellCheck={false}
              onChange={(e) => { setDraft(e.target.value); setResult(null); }}
              style={{ minHeight: 240 }}
              className="w-full resize-y rounded-md border border-control bg-surface p-3 font-mono text-sm text-fg"
            />
            <p className="text-xs text-muted">{dirty ? 'Rascunho alterado (não salvo).' : 'Sem alterações.'} Enter insere quebra de linha; Ctrl+V cola texto normalmente.</p>
          </div>

          {result && (
            <div role="status">
              <Notice tone={result.warnings.length ? 'warning' : 'success'} title={result.kind === 'reset' ? 'Padrão restaurado' : result.warnings.length ? 'Salvo com avisos' : 'Salvo'}>
                {result.warnings.length > 0 && <ul className="list-disc pl-5">{result.warnings.map((w, i) => <li key={i} className="break-anywhere">{w.message}</li>)}</ul>}
                {result.warnings.length > 0 && <p className="mt-1 text-xs">Avisos não bloqueiam: o template foi salvo e você pode corrigir depois.</p>}
              </Notice>
            </div>
          )}
          {!result && doc.warnings.length > 0 && (
            <Notice tone="warning" title="Avisos do conteúdo salvo"><ul className="list-disc pl-5">{doc.warnings.map((w, i) => <li key={i} className="break-anywhere">{w.message}</li>)}</ul></Notice>
          )}
          {error && <Notice tone="danger" title="Não foi possível concluir">{error}</Notice>}
          {conflict && (
            <TemplateConflict
              what={conflict.what}
              disk={conflict.content}
              showDisk={showDisk}
              draft={draft}
              busy={saving}
              onToggleDisk={() => setShowDisk((s) => !s)}
              onCopyDraft={() => void copyText(draft).then((ok) => toast(ok ? 'Rascunho copiado' : 'Não foi possível copiar; selecione o texto manualmente', ok ? 'success' : 'info'))}
              onUseAsReference={() => { setDoc((d) => (d ? { ...d, sha256: conflict.sha256, exists: conflict.exists } : d)); setConflict(null); toast('Versão do disco usada como referência. Revise e salve de novo.'); }}
              onUseDisk={() => setConfirmUseDisk(true)}
            />
          )}

          {entry && <LiveImpactNotice kind="template" name={entry.template} usage={entry.usage} />}

          <Button disabled={saving} onClick={() => setConfirmReset(true)}>Restaurar padrão</Button>
        </>
      )}

      {pending && (
        <UnsavedDialog
          message="Este template tem alterações não salvas. O que deseja fazer antes de continuar?"
          saving={saving}
          error={pendingError}
          onKeep={() => setPending(null)}
          onDiscard={() => { const p = pending; setPending(null); p.run(); }}
          onSave={() => { const p = pending; void save().then((ok) => { if (ok) { setPending(null); p.run(); } else setPendingError('Não foi possível salvar; continue editando para corrigir.'); }); }}
        />
      )}
      {confirmReset && (
        <ConfirmDialog
          title="Restaurar o template padrão?"
          caution
          busy={saving}
          confirmLabel="Restaurar padrão"
          message={<>
            <p>O conteúdo salvo deste template será substituído pelo padrão. As tarefas abertas que o utilizam serão afetadas.</p>
            {dirty && <p className="mt-2 font-medium text-warning">Seu rascunho não salvo também será perdido.</p>}
          </>}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => void reset()}
        />
      )}
      {confirmUseDisk && conflict && (
        <ConfirmDialog
          title="Usar a versão do disco?"
          danger
          confirmLabel="Descartar meu rascunho"
          message={<p>Seu rascunho será substituído pelo conteúdo que está no disco. Se quiser guardá-lo, use “Copiar meu rascunho” antes.</p>}
          onCancel={() => setConfirmUseDisk(false)}
          onConfirm={() => { setDoc((d) => (d ? { ...d, content: conflict.content, sha256: conflict.sha256, exists: conflict.exists } : d)); setDraft(conflict.content); setConflict(null); setConfirmUseDisk(false); setResult(null); }}
        />
      )}
    </div>
  );
}
