import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { ProjectListItem, StackPresetInfo } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { Field, Notice, Select, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { copyText } from '../../lib/clipboard';
import { slugify } from '../../lib/handoff';
import { StageList } from '../pipeline/StageList';
import { ProfilePatternList, PATTERN_HELP } from '../pipeline/ProfilePatternList';
import { StackPresetPicker } from '../pipeline/StackPresetPicker';
import { hasErrors, validateDraft, type DraftErrors } from '../pipeline/draft';
import { FolderBrowser } from './FolderBrowser';
import { emptyDraft, profilesToPayload, validateProfiles, type ProfileEdit, type WizardDraft } from './wizardDraft';

const STEPS = ['Pasta', 'Pipeline', 'Contexto', 'Resumo'];

/** Assistente de 4 passos. Voltar/avançar preserva o rascunho; cancelar com alterações pede confirmação. */
export function ProjectWizard({ onCancel, onDone }: { onCancel: () => void; onDone: (slug: string) => void }) {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [d, setD] = useState<WizardDraft>(emptyDraft);
  const [pathErrors, setPathErrors] = useState<{ field: string; message: string; code: string }[]>([]);
  const [existing, setExisting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [presets, setPresets] = useState<{ name: string; source: string; stages: number }[]>([]);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [stageErrors, setStageErrors] = useState<DraftErrors>({ general: [], stages: {} });
  const [profileErrors, setProfileErrors] = useState<string[]>([]);
  const [srcError, setSrcError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ project: ProjectListItem; contract: string; claude_md: string; created: string[] } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [stackPresets, setStackPresets] = useState<StackPresetInfo[]>([]);
  const [profilesEdited, setProfilesEdited] = useState(false);
  const [pendingStack, setPendingStack] = useState<{ name: string; profiles: import('../../api/types').Profiles } | null>(null);

  const set = (patch: Partial<WizardDraft>) => { setD((x) => ({ ...x, ...patch })); setDirty(true); };
  const profileNames = d.profiles.map((p) => p.name.trim());

  useEffect(() => {
    api.presets().then((r) => { setPresets(r.presets); if (r.presets[0]) void chooseSource('preset', r.presets[0].name); }).catch(() => {});
    api.stackPresets().then((r) => setStackPresets(r.presets)).catch(() => {});
    api.projects().then((r) => setProjects(r.projects.filter((p) => p.available))).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function chooseSource(source: WizardDraft['source'], name?: string) {
    setSrcError(null);
    try {
      if (source === 'preset' && name) { const r = await api.preset(name); setD((x) => ({ ...x, source, presetName: name, pipeline: r.pipeline })); }
      else if (source === 'duplicate' && name) { const r = await api.pipeline(name); setD((x) => ({ ...x, source, duplicateFrom: name, pipeline: { ...r.pipeline, version: 1 } })); }
      else if (source === 'scratch') { setD((x) => ({ ...x, source, pipeline: emptyDraft().pipeline })); }
      else setD((x) => ({ ...x, source }));
      setDirty(true);
    } catch (e) { setSrcError((e as Error).message); }
  }

  const checkStep1 = async () => {
    setChecking(true);
    setExisting(false);
    try {
      const r = await api.validatePath(d.path.trim(), d.slug.trim() || undefined);
      const errs = r.errors.map((e) => ({ field: e.field, message: e.message, code: e.code }));
      if (!d.name.trim() && r.suggested) setD((x) => ({ ...x, name: x.name || r.suggested!.name, slug: x.slug || r.suggested!.slug }));
      if (!d.name.trim() && !r.suggested) errs.push({ field: 'name', message: 'Informe o nome.', code: 'required' });
      if (d.slug.trim() && !/^[a-z0-9][a-z0-9-]*$/.test(d.slug.trim())) errs.push({ field: 'slug', message: 'Slug inválido (use a-z, 0-9 e hífen).', code: 'bad_slug' });
      setPathErrors(errs);
      setExisting(Boolean(r.already_initialized));
      if (!errs.length) setStep(2);
    } catch (e) {
      setPathErrors([{ field: 'path', message: (e as Error).message, code: 'network' }]);
    } finally { setChecking(false); }
  };

  const next = () => {
    if (step === 1) return void checkStep1();
    if (step === 2) {
      const e = validateDraft(d.pipeline, profileNames);
      setStageErrors(e);
      if (hasErrors(e)) return;
    }
    if (step === 3) {
      const e = validateProfiles(d.profiles, d.pipeline);
      setProfileErrors(e);
      if (e.length) return;
    }
    setStep((s) => s + 1);
  };

  const create = async () => {
    if (creating || created) return;
    setCreating(true);
    setCreateError(null);
    try {
      const r = await api.createProject({
        path: d.path.trim(), name: d.name.trim(), slug: d.slug.trim() || slugify(d.name),
        pipeline: d.pipeline, profiles: profilesToPayload(d.profiles), claude_md: d.claudeMd,
      });
      setCreated(r);
      setDirty(false);
    } catch (e) {
      const det = (e as ApiError).details as { errors?: { message: string }[] } | undefined;
      setCreateError(det?.errors?.map((x) => x.message).join(' ') ?? (e as Error).message); // entradas preservadas
    } finally { setCreating(false); }
  };

  const err = (f: string) => pathErrors.find((e) => e.field === f)?.message;
  const requestCancel = () => (dirty && !created ? setConfirmCancel(true) : onCancel());
  const setProfile = (i: number, patch: Partial<ProfileEdit>) => { setProfilesEdited(true); set({ profiles: d.profiles.map((p, j) => (j === i ? { ...p, ...patch } : p)) }); };
  // Preset de stack: só altera o RASCUNHO do assistente (nada vai ao disco antes de "Criar projeto"). Rascunho editado pede confirmação.
  const applyStackDraft = (profiles: import('../../api/types').Profiles) => {
    set({ profiles: Object.entries(profiles).map(([name, def]) => ({ name, include: [...def.include], exclude: [...(def.exclude ?? [])], diff: Boolean(def.diff) })) });
    setProfilesEdited(false);
    setPendingStack(null);
  };

  return (
    <main className="mx-auto flex w-full max-w-[640px] flex-col gap-4 p-3 lg:p-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-xl font-bold">Novo projeto · Passo {step}/4</h1>
        <div role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step} aria-label={`Passo ${step} de 4: ${STEPS[step - 1]}`} className="flex gap-1">
          {STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-sm ${i < step ? 'bg-primary' : 'bg-line'}`} />)}
        </div>
        <p className="text-sm text-muted">{STEPS[step - 1]}</p>
      </header>

      {step === 1 && (
        <section className="flex flex-col gap-3" aria-label="Pasta do projeto">
          <Field label="Caminho da pasta" hint="Caminho absoluto. Cole aqui ou use Procurar." error={err('path')}>
            {(p) => <TextInput id={p.id} invalid={p.invalid} data-autofocus placeholder="C:\projetos\meu-app  ou  /home/eu/meu-app" value={d.path} onChange={(e) => set({ path: e.target.value })} />}
          </Field>
          <Button onClick={() => setBrowsing(true)}>Procurar pasta…</Button>
          {existing && (
            <Notice tone="info" title="Esta pasta já tem um projeto" actions={<Button variant="primary" onClick={async () => { try { const r = await api.registerProject(d.path.trim()); onDone(r.project.slug); } catch (e) { setPathErrors([{ field: 'path', message: (e as Error).message, code: 'x' }]); } }}>Abrir projeto</Button>}>
              Use “Abrir projeto” para registrá-lo em vez de criar de novo.
            </Notice>
          )}
          <Field label="Nome" error={err('name')}>{(p) => <TextInput id={p.id} invalid={p.invalid} value={d.name} onChange={(e) => set({ name: e.target.value, slug: d.slug && d.slug !== slugify(d.name) ? d.slug : slugify(e.target.value) })} />}</Field>
          <Field label="Slug" hint="Identificador único (a-z, 0-9, hífen)." error={err('slug')}>{(p) => <TextInput id={p.id} invalid={p.invalid} value={d.slug} onChange={(e) => set({ slug: e.target.value })} />}</Field>
        </section>
      )}

      {step === 2 && (
        <section className="flex flex-col gap-3" aria-label="Pipeline">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Origem da pipeline</legend>
            {(['preset', 'duplicate', 'scratch'] as const).map((s) => (
              <label key={s} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="source" checked={d.source === s} onChange={() => void chooseSource(s, s === 'preset' ? d.presetName || presets[0]?.name : s === 'duplicate' ? d.duplicateFrom || projects[0]?.slug : undefined)} />
                {{ preset: 'Preset salvo', duplicate: 'Duplicar de outro projeto', scratch: 'Do zero' }[s]}
              </label>
            ))}
          </fieldset>
          {d.source === 'preset' && <Field label="Preset">{(p) => <Select id={p.id} value={d.presetName} onChange={(e) => void chooseSource('preset', e.target.value)}>{presets.map((x) => <option key={x.name} value={x.name}>{x.name} ({x.stages} etapas)</option>)}</Select>}</Field>}
          {d.source === 'duplicate' && (projects.length ? <Field label="Projeto de origem">{(p) => <Select id={p.id} value={d.duplicateFrom} onChange={(e) => void chooseSource('duplicate', e.target.value)}>{projects.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}</Select>}</Field> : <Notice tone="info">Nenhum outro projeto disponível para duplicar.</Notice>)}
          {srcError && <Notice tone="danger">{srcError}</Notice>}
          {stageErrors.general.length > 0 && <Notice tone="danger">{stageErrors.general.join(' ')}</Notice>}
          <StageList draft={d.pipeline} onChange={(p) => set({ pipeline: p })} profiles={profileNames} errors={stageErrors} />
        </section>
      )}

      {step === 3 && (
        <section className="flex flex-col gap-4" aria-label="Perfis de contexto">
          {profileErrors.length > 0 && <Notice tone="danger" title="Corrija os perfis"><ul className="list-disc pl-5">{profileErrors.map((m, i) => <li key={i}>{m}</li>)}</ul></Notice>}
          {stackPresets.length > 0 && (
            <StackPresetPicker
              presets={stackPresets}
              noneLabel="Manter os perfis padrão"
              applyLabel="Usar este preset"
              loadPreview={async (name) => ({ profiles: (await api.stackPresets()).presets.find((x) => x.name === name)?.profiles ?? {} })}
              onApply={(name, pv) => (profilesEdited ? setPendingStack({ name, profiles: pv.profiles }) : applyStackDraft(pv.profiles))}
            />
          )}
          {d.profiles.map((p, i) => (
            <div key={i} className="flex flex-col gap-3 rounded-md border border-line p-3">
              <Field label="Nome do perfil">{(f) => <TextInput id={f.id} value={p.name} onChange={(e) => setProfile(i, { name: e.target.value })} />}</Field>
              <ProfilePatternList label="Inclusões" patterns={p.include} onChange={(v) => setProfile(i, { include: v })} hint={i === 0 ? PATTERN_HELP : undefined} />
              <ProfilePatternList label="Exclusões" patterns={p.exclude} onChange={(v) => setProfile(i, { exclude: v })} />
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={p.diff} onChange={(e) => setProfile(i, { diff: e.target.checked })} />Incluir git diff</label>
              <Button variant="danger" disabled={d.profiles.length <= 1} onClick={() => { setProfilesEdited(true); set({ profiles: d.profiles.filter((_, j) => j !== i) }); }}>Remover perfil {p.name}</Button>
            </div>
          ))}
          <Button onClick={() => set({ profiles: [...d.profiles, { name: `perfil-${d.profiles.length + 1}`, include: ['src/**'], exclude: [], diff: true }] })}>+ Adicionar perfil</Button>
          <p className="text-xs text-muted">Sempre excluídos: .env*, *.pem, *.key, node_modules/, .git/.</p>
          <label className="flex items-start gap-2 rounded-md border border-line p-3">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={d.claudeMd} onChange={(e) => set({ claudeMd: e.target.checked })} />
            <span><strong>Autorizo adicionar o trecho do Hub ao CLAUDE.md</strong><br /><span className="text-xs text-muted">Sem marcar, o CLAUDE.md não é tocado.</span></span>
          </label>
        </section>
      )}

      {step === 4 && (
        <section className="flex flex-col gap-3" aria-label="Resumo">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-md border border-line p-3 text-sm">
            <dt className="text-muted">Pasta</dt><dd className="break-anywhere font-mono text-xs">{d.path}</dd>
            <dt className="text-muted">Nome</dt><dd>{d.name}</dd>
            <dt className="text-muted">Slug</dt><dd>{d.slug || slugify(d.name)}</dd>
            <dt className="text-muted">Etapas</dt><dd>{d.pipeline.stages.map((s) => s.label).join(' → ')}</dd>
            <dt className="text-muted">Perfis</dt><dd>{profileNames.join(', ')}</dd>
            <dt className="text-muted">CLAUDE.md</dt><dd>{d.claudeMd ? 'Será atualizado (autorizado)' : 'Não será alterado'}</dd>
          </dl>
          {createError && <Notice tone="danger" title="Não foi possível criar o projeto">{createError} Suas entradas foram preservadas.</Notice>}
          {created && (
            <Notice tone="success" title={`Projeto “${created.project.name}” criado`}>
              {created.created.length} arquivos criados. CLAUDE.md: {created.claude_md === 'added' ? 'trecho adicionado' : created.claude_md === 'present' ? 'trecho já existia' : 'não alterado'}.
              <span className="mt-1 block text-xs">Copiar o contrato não o instala nos chats: cole-o nas instruções fixas de cada Project/Gem.</span>
            </Notice>
          )}
          {created ? (
            <div className="flex flex-col gap-2">
              <Button size="lg" block onClick={() => void copyText(created.contract).then((ok) => toast(ok ? 'CONTRACT.md copiado' : 'Não foi possível copiar', 'info'))}>Copiar CONTRACT.md</Button>
              <Button variant="primary" size="lg" block onClick={() => onDone(created.project.slug)}>Ir ao Workspace</Button>
            </div>
          ) : (
            <Button variant="primary" size="lg" block loading={creating} onClick={create}>Criar projeto</Button>
          )}
        </section>
      )}

      {!created && (
        <footer className="flex gap-2">
          <Button block onClick={step === 1 ? requestCancel : () => setStep((s) => s - 1)}>{step === 1 ? 'Cancelar' : 'Voltar'}</Button>
          {step < 4 && <Button block variant="primary" loading={checking} onClick={next}>Continuar</Button>}
          {step === 4 && <Button block onClick={requestCancel}>Cancelar</Button>}
        </footer>
      )}
      {browsing && <FolderBrowser start={d.path} onClose={() => setBrowsing(false)} onPick={(p) => { set({ path: p }); setBrowsing(false); }} />}
      {pendingStack && <ConfirmDialog title="Substituir os perfis do rascunho?" message="Você já editou os perfis neste assistente. Aplicar o preset substitui todos eles; nada foi gravado em disco ainda." confirmLabel="Substituir" cancelLabel="Manter os meus" danger onCancel={() => setPendingStack(null)} onConfirm={() => applyStackDraft(pendingStack.profiles)} />}
      {confirmCancel && <ConfirmDialog title="Cancelar assistente?" message="O rascunho do projeto será descartado." confirmLabel="Descartar" cancelLabel="Continuar editando" danger onCancel={() => setConfirmCancel(false)} onConfirm={onCancel} />}
    </main>
  );
}
