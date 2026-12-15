import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { Pipeline, Profiles } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Drawer, ConfirmDialog } from '../../components/ui/Overlay';
import { Field, Notice, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { StageList } from './StageList';
import { hasErrors, sameDraft, validateDraft, type DraftErrors } from './draft';

/** Editor (drawer): rascunho, salvamento explícito, erros inline com foco no primeiro inválido. */
export function PipelineEditor({ slug, onClose, onSaved }: { slug: string; onClose: () => void; onSaved: () => void }) {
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
      setServerErrors(err instanceof ApiError && Array.isArray((err.details as any)?.errors) ? (err.details as any).errors : [(err as Error).message]);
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
            <p className="text-sm text-muted" role="status">{draft.stages.length} etapas · {dirty ? 'alterações não salvas' : 'sem alterações'}</p>
            <Notice tone="info">Salvar cria uma nova versão da pipeline. Tarefas em andamento mantêm a versão com que começaram.</Notice>
            {(errors.general.length > 0 || serverErrors.length > 0) && (
              <Notice tone="danger" title="Corrija antes de salvar">
                <ul className="list-disc pl-5">{[...errors.general, ...serverErrors].map((m, i) => <li key={i} className="break-anywhere">{m}</li>)}</ul>
              </Notice>
            )}
            <StageList draft={draft} onChange={setDraft} profiles={names} errors={errors} />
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
