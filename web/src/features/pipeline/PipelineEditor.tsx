import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { Pipeline, Profiles, TaskSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Drawer, ConfirmDialog } from '../../components/ui/Overlay';
import { Field, Notice, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { StageList } from './StageList';
import { PipelineImpactNotice } from './PipelineImpactNotice';
import { hasErrors, sameDraft, validateDraft, type DraftErrors } from './draft';

/** Editor (drawer): rascunho, salvamento explícito, erros inline com foco no primeiro inválido. */
export function PipelineEditor({ slug, onClose, onSaved, tasks, currentVersion, onRetryTasks }: {
  slug: string; onClose: () => void; onSaved: () => void;
  /** Tarefas do Workspace (com pipeline_version, D-043). null = não foi possível obter. */
  tasks: TaskSummary[] | null;
  /** Versão atual da pipeline salva, segundo o Workspace (muda se outra aba/CLI salvar enquanto o editor está aberto). */
  currentVersion?: number | null;
  onRetryTasks: () => void;
}) {
  const toast = useToast();
  const [orig, setOrig] = useState<Pipeline | null>(null);
  const [draft, setDraft] = useState<Pipeline | null>(null);
  const [profiles, setProfiles] = useState<Profiles>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({ general: [], stages: {} });
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [presetName, setPresetName] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.pipeline(slug).then((r) => { if (live) { setOrig(r.pipeline); setDraft(structuredClone(r.pipeline)); setProfiles(r.profiles); } }).catch((e) => live && setLoadError(e.message));
    return () => { live = false; };
  }, [slug]);

  const dirty = Boolean(orig && draft && !sameDraft(orig, draft));
  const externalChange = Boolean(orig && currentVersion != null && currentVersion !== orig.version);

  // Alteração externa: o rascunho nunca é sobrescrito em silêncio; o usuário decide recarregar a referência.
  const reloadReference = async () => {
    try {
      const r = await api.pipeline(slug);
      setOrig(r.pipeline);
      setProfiles(r.profiles);
      setDraft((d) => (d ? { ...d, version: r.pipeline.version } : d));
    } catch (e) {
      setServerErrors([(e as Error).message]);
    }
  };
  const requestClose = () => (dirty && !saving ? setConfirmDiscard(true) : onClose());
  const names = Object.keys(profiles);

  const save = async () => {
    if (!draft || saving) return;
    const e = validateDraft(draft, names);
    setErrors(e);
    setServerErrors([]);
    if (hasErrors(e)) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-body] [aria-invalid="true"]')?.focus());
      return;
    }
    setSaving(true);
    try {
      const r = await api.savePipeline(slug, draft);
      const old = r.tasks_on_older_version.map((t) => t.id);
      toast(`Pipeline salva (v${r.pipeline.version})${old.length ? ` · ${old.join(', ')} segue na versão antiga` : ''}`);
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.isNetwork) {
        // Resposta perdida: não repete o PUT. Consulta a pipeline salva e reconcilia antes de qualquer nova tentativa.
        try {
          const saved = await api.pipeline(slug);
          if (saved.pipeline.version > orig!.version && JSON.stringify(saved.pipeline.stages) === JSON.stringify(draft.stages)) {
            toast(`Pipeline salva (v${saved.pipeline.version}) — confirmada depois de uma resposta perdida`);
            onSaved();
            onClose();
            return;
          }
          setServerErrors(['Sem resposta do servidor ao salvar. Conferi a pipeline salva: ela ainda não contém este rascunho. Você pode tentar de novo.']);
        } catch {
          setServerErrors(['Sem resposta do servidor e não foi possível conferir o que foi salvo. Verifique a conexão e confira antes de repetir.']);
        }
      } else {
        setServerErrors(err instanceof ApiError && Array.isArray((err.details as any)?.errors) ? (err.details as any).errors : [(err as Error).message]);
      }
    } finally {
      setSaving(false);
    }
  };

  const savePreset = async () => {
    if (!presetName?.trim()) return;
    try {
      await api.savePreset(slug, presetName.trim());
      toast(`Preset “${presetName.trim()}” salvo`);
      setPresetName(null);
    } catch (err) {
      setServerErrors([(err as Error).message]);
    }
  };

  return (
    <>
      <Drawer
        title="Editar pipeline"
        onRequestClose={requestClose}
        footer={
          <div className="flex gap-2">
            <Button block onClick={requestClose}>Cancelar</Button>
            <Button block variant="primary" loading={saving} disabled={!draft || !dirty} onClick={save}>Salvar pipeline</Button>
          </div>
        }
      >
        {loadError ? <Notice tone="danger">{loadError}</Notice> : !draft ? <div className="skeleton h-40" aria-busy="true" /> : (
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-sm font-medium">Versão atual: v{orig?.version}</p>
              <p className="text-sm text-muted" role="status">{draft.stages.length} etapas · {dirty ? 'Alterações não salvas' : 'sem alterações'}</p>
            </div>
            {externalChange && (
              <Notice tone="warning" title="A pipeline mudou fora desta tela" actions={<Button onClick={() => void reloadReference()}>Usar a versão salva como referência</Button>}>
                A versão salva agora é v{currentVersion} (você abriu a v{orig?.version}). Seu rascunho foi mantido; salvar sem recarregar substitui a mudança externa.
              </Notice>
            )}
            {(errors.general.length > 0 || serverErrors.length > 0) && (
              <Notice tone="danger" title="Corrija antes de salvar">
                <ul className="list-disc pl-5">{[...errors.general, ...serverErrors].map((m, i) => <li key={i} className="break-anywhere">{m}</li>)}</ul>
              </Notice>
            )}
            <StageList draft={draft} onChange={setDraft} profiles={names} errors={errors} />
            <PipelineImpactNotice tasks={tasks} dirty={dirty} onRetry={onRetryTasks} />
            {presetName === null ? (
              <Button onClick={() => setPresetName('')}>Salvar como preset</Button>
            ) : (
              <div className="flex flex-col gap-2 rounded-md border border-line p-2">
                <Field label="Nome do preset" hint="a-z, 0-9 e hífen.">{(p) => <TextInput id={p.id} data-autofocus value={presetName} onChange={(e) => setPresetName(e.target.value)} />}</Field>
                <div className="flex gap-2">
                  <Button onClick={() => setPresetName(null)}>Cancelar</Button>
                  <Button variant="primary" disabled={!presetName.trim()} onClick={savePreset}>Salvar preset</Button>
                </div>
                <p className="text-xs text-muted">O preset usa a pipeline salva, não o rascunho. Nada é aplicado implicitamente.</p>
              </div>
            )}
          </div>
        )}
      </Drawer>
      {confirmDiscard && (
        <ConfirmDialog title="Descartar alterações?" message="As alterações não salvas desta pipeline serão perdidas." confirmLabel="Descartar" danger onCancel={() => setConfirmDiscard(false)} onConfirm={() => { setConfirmDiscard(false); onClose(); }} />
      )}
    </>
  );
}
