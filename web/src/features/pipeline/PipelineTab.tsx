import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../../api/client';
import type { Pipeline, Profiles, TaskSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Field, Notice, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { StageList } from './StageList';
import { PipelineImpactNotice } from './PipelineImpactNotice';
import { hasErrors, sameDraft, validateDraft, type DraftErrors } from './draft';
import type { ShellApi } from './configShell';

/** Aba Pipeline: rascunho, salvamento explícito, erros inline com foco no primeiro inválido. */
export function PipelineTab({ slug, shell, onRequestClose, onClose, onSaved, tasks, currentVersion, onRetryTasks, profilesVersion = 0 }: {
  slug: string; shell: ShellApi; onRequestClose: () => void; onClose: () => void; onSaved: () => void;
  /** Muda quando a aba Perfis salva: recarrega os nomes de perfil sem tocar no rascunho. */
  profilesVersion?: number;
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
  const [presetName, setPresetName] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.pipeline(slug).then((r) => { if (live) { setOrig(r.pipeline); setDraft(structuredClone(r.pipeline)); setProfiles(r.profiles); } }).catch((e) => live && setLoadError(e.message));
    return () => { live = false; };
  }, [slug]);

  useEffect(() => {
    if (!profilesVersion) return;
    let live = true;
    api.pipeline(slug).then((r) => live && setProfiles(r.profiles)).catch(() => {});
    return () => { live = false; };
  }, [slug, profilesVersion]);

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
  const names = Object.keys(profiles);

  const savingRef = useRef(false);
  const save = useCallback(async (closeAfter: boolean): Promise<boolean> => {
    if (!draft || savingRef.current) return false;
    const e = validateDraft(draft, names);
    setErrors(e);
    setServerErrors([]);
    if (hasErrors(e)) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-body] [aria-invalid="true"]')?.focus());
      return false;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const r = await api.savePipeline(slug, draft);
      const old = r.tasks_on_older_version.map((t) => t.id);
      toast(`Pipeline salva (v${r.pipeline.version})${old.length ? ` · ${old.join(', ')} segue na versão antiga` : ''}`);
      onSaved();
      if (closeAfter) onClose();
      else { setOrig(r.pipeline); setDraft(structuredClone(r.pipeline)); }
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.isNetwork) {
        // Resposta perdida: não repete o PUT. Consulta a pipeline salva e reconcilia antes de qualquer nova tentativa.
        try {
          const saved = await api.pipeline(slug);
          if (saved.pipeline.version > orig!.version && JSON.stringify(saved.pipeline.stages) === JSON.stringify(draft.stages)) {
            toast(`Pipeline salva (v${saved.pipeline.version}) — confirmada depois de uma resposta perdida`);
            onSaved();
            if (closeAfter) onClose();
            else { setOrig(saved.pipeline); setDraft(structuredClone(saved.pipeline)); }
            return true;
          }
          setServerErrors(['Sem resposta do servidor ao salvar. Conferi a pipeline salva: ela ainda não contém este rascunho. Você pode tentar de novo.']);
        } catch {
          setServerErrors(['Sem resposta do servidor e não foi possível conferir o que foi salvo. Verifique a conexão e confira antes de repetir.']);
        }
      } else {
        setServerErrors(err instanceof ApiError && Array.isArray((err.details as any)?.errors) ? (err.details as any).errors : [(err as Error).message]);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    return false;
  }, [draft, saving, names, slug, orig, toast, onSaved, onClose]);

  // informa o shell (proteção de rascunho ao trocar de aba/fechar)
  const saveRef = useRef(save);
  saveRef.current = save;
  const { report } = shell;
  useEffect(() => { report({ dirty, saving, save: () => saveRef.current(false) }); }, [dirty, saving, report]);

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

  const footer = (
    <div className="flex gap-2">
      <Button block onClick={onRequestClose}>Cancelar</Button>
      <Button block variant="primary" loading={saving} disabled={!draft || !dirty} onClick={() => void save(true)}>Salvar pipeline</Button>
    </div>
  );

  return (
    <>
      {shell.footer && createPortal(footer, shell.footer)}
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
            <p className="text-xs text-muted">A estrutura da pipeline é congelada por tarefa. Perfis e templates são configurações vivas.</p>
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
    </>
  );
}
