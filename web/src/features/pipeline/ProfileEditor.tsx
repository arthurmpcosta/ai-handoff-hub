import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../../api/client';
import type { Profile, ProfileProblem, ProfilesOverview, StackPlan, Usage } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { UnsavedDialog } from '../../components/ui/UnsavedDialog';
import { Field, Notice, Select, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import type { PermanentProposal } from '../workspace/PackXRay';
import type { ShellApi } from './configShell';
import { LiveImpactNotice } from './LiveImpactNotice';
import { PATTERN_HELP, ProfilePatternList } from './ProfilePatternList';
import { StackPresetPicker } from './StackPresetPicker';

interface Draft { include: string[]; exclude: string[]; diff: boolean }
type Mode = { kind: 'edit' } | { kind: 'new'; key: string } | { kind: 'dup'; key: string; from: string };
type Overview = Omit<ProfilesOverview, 'presets'> & { presets?: ProfilesOverview['presets'] };

const toDraft = (p: Profile): Draft => ({ include: [...p.include], exclude: [...(p.exclude ?? [])], diff: p.diff === true });
const clean = (d: Draft): Draft => ({ include: d.include.filter((x) => x.trim()).map((x) => x.trim()), exclude: d.exclude.filter((x) => x.trim()).map((x) => x.trim()), diff: d.diff });
const toPayload = (d: Draft): Profile => { const c = clean(d); return c.exclude.length ? c : { include: c.include, diff: c.diff }; };
const sameDraft = (a: Draft, b: Draft) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
const blank = (): Draft => ({ include: [''], exclude: [], diff: true });

const isUsed = (u: Usage | undefined) => Boolean(u && (u.pipeline.length || u.tasks.length || u.unreadable.length));
function problemsFor(list: ProfileProblem[], field: 'include' | 'exclude') {
  const out: Record<number, string> = {};
  for (const p of list) if (p.field === field && p.index != null) out[p.index] = p.message;
  return out;
}

/**
 * Aba Perfis (D-061..D-063/D-077/D-078/D-079): criar, duplicar, editar, remover e aplicar preset de stack, sempre com
 * salvamento explícito. A chave é imutável. Segredos (D-010/D-055) são sempre excluídos pelo core — não há controle para isso.
 */
export function ProfileEditor({ slug, shell, onRequestClose, onSaved, proposal, onProposalConsumed }: {
  slug: string; shell: ShellApi; onRequestClose: () => void;
  /** Perfil salvo (ou preset aplicado): quem abriu decide o que invalidar (lista de perfis do Workspace, filtros do Raio-X). */
  onSaved: (info: { profile?: string; def?: Profile }) => void;
  /** Proposta do Raio-X ("Tornar permanente"): vira rascunho, nunca é salva sozinha (D-078). */
  proposal?: PermanentProposal | null;
  onProposalConsumed?: () => void;
}) {
  const toast = useToast();
  const [ov, setOv] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<Mode>({ kind: 'edit' });
  const [draft, setDraft] = useState<Draft>(blank());
  const [problems, setProblems] = useState<ProfileProblem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Overview | null>(null);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [stackConfirm, setStackConfirm] = useState<{ name: string; label: string; plan: StackPlan } | null>(null);
  const [stackBusy, setStackBusy] = useState(false);
  const [stackOpen, setStackOpen] = useState(false);
  const [proposalInfo, setProposalInfo] = useState<{ added: string[]; present: string[]; unsafe: string[]; diffOff: boolean } | null>(null);
  const savingRef = useRef(false);
  const proposalDone = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await api.profiles(slug);
      setOv(r);
      setLoadError(null);
      return r;
    } catch (e) {
      setLoadError((e as Error).message);
      return null;
    }
  }, [slug]);

  useEffect(() => { void load(); }, [load]);

  // seleção inicial (e proposta do Raio-X), uma única vez depois do primeiro carregamento
  useEffect(() => {
    if (!ov || sel) return;
    const keys = Object.keys(ov.profiles);
    const initial = proposal && ov.profiles[proposal.profile] ? proposal.profile : keys[0] ?? '';
    setSel(initial);
    let d = ov.profiles[initial] ? toDraft(ov.profiles[initial]) : blank();
    if (proposal && !proposalDone.current && ov.profiles[proposal.profile]) {
      proposalDone.current = true;
      const have = new Set(d.exclude);
      const added: string[] = [], present: string[] = [], unsafe: string[] = [];
      for (const it of proposal.items) {
        if (it.pattern == null) unsafe.push(it.path);
        else if (have.has(it.pattern)) present.push(it.pattern);
        else { added.push(it.pattern); d = { ...d, exclude: [...d.exclude, it.pattern] }; have.add(it.pattern); }
      }
      const diffOff = proposal.diffOff && d.diff;
      if (diffOff) d = { ...d, diff: false };
      setProposalInfo({ added, present, unsafe, diffOff: proposal.diffOff });
      onProposalConsumed?.();
    }
    setDraft(d);
  }, [ov, sel, proposal, onProposalConsumed]);

  const saved = ov && mode.kind === 'edit' && sel ? ov.profiles[sel] : undefined;
  const dirty = mode.kind !== 'edit' ? true : Boolean(saved && !sameDraft(draft, toDraft(saved)));
  const keys = useMemo(() => Object.keys(ov?.profiles ?? {}), [ov]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!ov || savingRef.current) return false;
    const key = mode.kind === 'edit' ? sel : mode.key.trim();
    setProblems([]);
    setError(null);
    setConflict(null);
    if (mode.kind !== 'edit') {
      if (!key) { setError('Informe a chave do novo perfil.'); return false; }
      if (key in ov.profiles) { setError(`Já existe um perfil com a chave “${key}”. A chave é única e não pode ser reutilizada.`); return false; }
    }
    const payload = toPayload(draft);
    savingRef.current = true;
    setSaving(true);
    try {
      const r = await api.saveProfiles(slug, { ...ov.profiles, [key]: payload }, ov.sha256);
      setOv((o) => (o ? { ...o, ...r } : o));
      setSel(key);
      setMode({ kind: 'edit' });
      setDraft(toDraft(r.profiles[key]));
      setProposalInfo(null);
      toast(`Perfil “${key}” salvo. Vale a partir das próximas gerações de pacote.`);
      onSaved({ profile: key, def: r.profiles[key] });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'bad_profile_def') {
        const list = ((e.details as { problems?: ProfileProblem[] })?.problems ?? []).filter((p) => p.key === key || p.key == null);
        setProblems(list);
        setError(list.length ? 'Corrija os padrões destacados antes de salvar.' : e.message);
      } else if (e instanceof ApiError && e.code === 'profiles_changed') {
        const d = e.details as { profiles: ProfilesOverview['profiles']; sha256: string };
        setConflict({ profiles: d.profiles, sha256: d.sha256, usage: ov.usage });
      } else if (e instanceof ApiError && e.isNetwork) {
        // Resposta perdida: não repete o PUT. Consulta o que está salvo e só declara sucesso com confirmação.
        const fresh = await load();
        const got = fresh?.profiles[key];
        if (fresh && got && fresh.sha256 !== ov.sha256 && sameDraft(toDraft(got), draft)) {
          setSel(key); setMode({ kind: 'edit' }); setDraft(toDraft(got));
          toast(`Perfil “${key}” salvo — confirmado depois de uma resposta perdida`);
          onSaved({ profile: key, def: got });
          return true;
        }
        setError(fresh ? 'Sem resposta do servidor ao salvar. Conferi os perfis salvos: eles ainda não contêm este rascunho. Você pode tentar de novo.' : 'Sem resposta do servidor e não foi possível conferir o que foi salvo. Verifique a conexão antes de repetir.');
      } else {
        setError((e as Error).message);
      }
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [ov, mode, sel, draft, slug, toast, onSaved, load]);

  const saveRef = useRef(save);
  saveRef.current = save;
  const { report } = shell;
  useEffect(() => { report({ dirty, saving: saving || removing || stackBusy, save: () => saveRef.current() }); }, [dirty, saving, removing, stackBusy, report]);

  /** Executa a troca se não houver rascunho; senão pergunta (salvar/descartar/continuar). Nunca troca durante salvamento. */
  const guarded = (run: () => void) => {
    if (saving || removing || stackBusy) return;
    if (!dirty) return run();
    setPendingError(null);
    setPending({ run });
  };
  const selectExisting = (key: string) => {
    if (!ov?.profiles[key]) return;
    setSel(key); setMode({ kind: 'edit' }); setDraft(toDraft(ov.profiles[key])); setProblems([]); setError(null); setConflict(null); setBlockedInfo(null); setProposalInfo(null);
  };
  const startNew = () => { setMode({ kind: 'new', key: '' }); setDraft(blank()); setProblems([]); setError(null); setBlockedInfo(null); setProposalInfo(null); };
  const startDuplicate = () => { if (!ov || !sel) return; setMode({ kind: 'dup', key: '', from: sel }); setDraft(toDraft(ov.profiles[sel])); setProblems([]); setError(null); setBlockedInfo(null); setProposalInfo(null); };

  const usage = ov && sel ? ov.usage[sel] : undefined;
  const blocked = mode.kind === 'edit' && isUsed(usage);
  const blockReason = blocked && usage
    ? [
        usage.pipeline.length ? `a pipeline atual usa em ${usage.pipeline.map((s) => s.label).join(', ')}` : '',
        ...usage.tasks.map((t) => `${t.id} (snapshot v${t.pipeline_version}) usa em ${t.stages.map((s) => s.label).join(', ')}`),
        ...usage.unreadable.map((u) => `${u.id} (snapshot ilegível)`),
      ].filter(Boolean).join('; ')
    : '';

  const remove = async () => {
    if (!ov || removing) return;
    setRemoving(true);
    setError(null);
    try {
      const rest = Object.fromEntries(Object.entries(ov.profiles).filter(([k]) => k !== sel));
      const r = await api.saveProfiles(slug, rest, ov.sha256);
      setOv((o) => (o ? { ...o, ...r } : o));
      const next = Object.keys(r.profiles)[0] ?? '';
      toast(`Perfil “${sel}” removido.`);
      setConfirmRemove(false);
      setSel(next); setMode({ kind: 'edit' }); setDraft(next ? toDraft(r.profiles[next]) : blank());
      onSaved({});
    } catch (e) {
      setConfirmRemove(false);
      if (e instanceof ApiError && e.code === 'profile_in_use') {
        const b = (e.details as { blocked?: ({ key: string } & Usage)[] })?.blocked?.[0];
        setBlockedInfo(b ? `O servidor recusou: o perfil é referenciado${b.pipeline.length ? ` pela pipeline atual (${b.pipeline.map((s) => s.label).join(', ')})` : ''}${b.tasks.length ? `${b.pipeline.length ? ' e' : ''} por ${b.tasks.map((t) => `${t.id} (v${t.pipeline_version})`).join(', ')}` : ''}.` : e.message);
        void load();
      } else if (e instanceof ApiError && e.isNetwork) {
        setError('Sem resposta do servidor. Não repeti a remoção; os perfis foram recarregados — confira antes de tentar de novo.');
        void load();
      } else setError((e as Error).message);
    } finally {
      setRemoving(false);
    }
  };

  const applyStack = async (name: string, replace: boolean) => {
    setStackBusy(true);
    setError(null);
    try {
      const r = await api.applyStack(slug, name, replace);
      setOv((o) => (o ? { ...o, profiles: r.profiles, sha256: r.sha256, usage: r.usage } : o));
      setStackConfirm(null);
      const keep = r.profiles[sel] ? sel : Object.keys(r.profiles)[0];
      setSel(keep); setMode({ kind: 'edit' }); setDraft(toDraft(r.profiles[keep]));
      toast(`Preset aplicado: ${r.plan.added.length} adicionado(s), ${r.plan.replaced.length} substituído(s). Outros perfis foram preservados.`);
      onSaved({});
    } catch (e) {
      setStackConfirm(null);
      if (e instanceof ApiError && e.code === 'profile_conflict') setError('Os perfis mudaram antes de aplicar. Revise a prévia e tente de novo.');
      else if (e instanceof ApiError && e.isNetwork) { setError('Sem resposta do servidor. Não repeti o preset; os perfis foram recarregados — confira antes de tentar de novo.'); void load(); }
      else setError((e as Error).message);
    } finally {
      setStackBusy(false);
    }
  };

  const footer = (
    <div className="flex gap-2">
      <Button block onClick={onRequestClose}>Cancelar</Button>
      <Button block variant="primary" loading={saving} disabled={!ov || !dirty || removing || stackBusy} onClick={() => void save()}>Salvar perfil</Button>
    </div>
  );
  const busy = saving || removing || stackBusy;
  const incProblems = problemsFor(problems, 'include');
  const excProblems = problemsFor(problems, 'exclude');
  const keyProblem = problems.find((p) => p.field === 'key')?.message;

  if (loadError && !ov) return <Notice tone="danger" title="Não foi possível carregar os perfis" actions={<Button onClick={() => void load()}>Tentar novamente</Button>}>{loadError}</Notice>;
  if (!ov) return <div className="skeleton h-40" aria-busy="true" aria-label="Carregando perfis" />;

  return (
    <div className="flex flex-col gap-4">
      {shell.footer && createPortal(footer, shell.footer)}

      {proposalInfo && (
        <Notice tone="info" title="Proposta do Raio-X (ainda não salva)">
          <p>Revise cada padrão e clique em “Salvar perfil” para torná-la permanente. Nada foi gravado.</p>
          {proposalInfo.added.length > 0 && <ul className="mt-1 break-anywhere font-mono text-xs">{proposalInfo.added.map((p) => <li key={p}>+ excluir {p}</li>)}</ul>}
          {proposalInfo.present.length > 0 && <p className="mt-1 text-xs">Já excluídos neste perfil: {proposalInfo.present.join(', ')}.</p>}
          {proposalInfo.diffOff && <p className="mt-1 text-xs">Diff desativado nesta proposta.</p>}
          {proposalInfo.unsafe.length > 0 && (
            <p className="mt-1 text-xs font-medium text-warning">Não foi possível gerar um padrão seguro para: {proposalInfo.unsafe.join(', ')}. Adicione-os manualmente em “Excluir”.</p>
          )}
        </Notice>
      )}

      <div className="flex flex-col gap-2">
        <Field label="Perfil">
          {(f) => (
            <Select id={f.id} value={mode.kind === 'edit' ? sel : ''} disabled={busy} onChange={(e) => guarded(() => selectExisting(e.target.value))}>
              {mode.kind !== 'edit' && <option value="">{mode.kind === 'new' ? 'Novo perfil (não salvo)' : `Duplicata de ${mode.from} (não salva)`}</option>}
              {keys.map((k) => <option key={k} value={k}>{k}{isUsed(ov.usage[k]) ? ' · em uso' : ''}</option>)}
            </Select>
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => guarded(startNew)}>+ Novo</Button>
          <Button disabled={busy || mode.kind !== 'edit' || !sel} onClick={() => guarded(startDuplicate)}>Duplicar</Button>
          <Button variant="danger" disabled={busy || mode.kind !== 'edit' || blocked || keys.length <= 1} aria-describedby="remove-reason" onClick={() => setConfirmRemove(true)}>Remover</Button>
        </div>
        <p id="remove-reason" className="text-xs text-muted">
          {blocked ? `Não é possível remover: ${blockReason}.` : keys.length <= 1 ? 'É preciso manter ao menos um perfil.' : 'Remover pede confirmação.'}
        </p>
        {blockedInfo && <Notice tone="warning" title="Remoção bloqueada">{blockedInfo}</Notice>}
      </div>

      {mode.kind === 'edit' ? (
        <p className="text-sm"><span className="text-muted">Chave:</span> <span className="font-mono font-semibold">{sel}</span><span className="block text-xs text-muted">A chave não pode ser renomeada. Para trocar, duplique, reaponte as etapas e remova o antigo.</span></p>
      ) : (
        <Field label="Chave do novo perfil" hint="a-z, 0-9 e hífen; começa com letra ou número. Não poderá ser renomeada depois." error={keyProblem}>
          {(f) => <TextInput id={f.id} data-autofocus value={mode.key} invalid={f.invalid} spellCheck={false} autoComplete="off" className="font-mono" onChange={(e) => setMode({ ...mode, key: e.target.value })} />}
        </Field>
      )}

      {conflict && (
        <Notice tone="warning" title="Os perfis mudaram no disco" actions={
          <Button onClick={() => {
            // usa a versão do disco como referência e MANTÉM o rascunho; nada é regravado sozinho
            setOv((o) => (o ? { ...o, profiles: conflict.profiles, sha256: conflict.sha256 } : o));
            if (mode.kind === 'edit' && !conflict.profiles[sel]) setMode({ kind: 'new', key: sel });
            setConflict(null);
            void load();
          }}>Usar a versão do disco como referência</Button>
        }>
          Outra aba ou a CLI alterou os perfis depois que você abriu esta tela. Seu rascunho foi mantido e nada foi salvo. Atualize a referência, revise e salve de novo.
        </Notice>
      )}
      {error && <Notice tone="danger" title="Não foi possível salvar">{error}</Notice>}

      <ProfilePatternList label="Incluir" patterns={draft.include} onChange={(include) => setDraft({ ...draft, include })} problems={incProblems} disabled={busy} hint={PATTERN_HELP} />
      <ProfilePatternList label="Excluir" patterns={draft.exclude} onChange={(exclude) => setDraft({ ...draft, exclude })} problems={excProblems} disabled={busy} />
      <p className="text-xs text-muted" data-testid="secrets-note">
        <span aria-hidden="true">🔒 </span>Arquivos sensíveis são sempre excluídos, independentemente destas regras (por exemplo .env*, *.pem, *.key, node_modules/, .git/ — a lista não é necessariamente exaustiva). Pastas pesadas (dist, build, Library…) são podadas por padrão, a menos que um padrão de inclusão aponte para dentro delas; isso nunca libera segredos.
      </p>
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
        <span>Incluir diff (alterações Git)</span>
        <input type="checkbox" role="switch" checked={draft.diff} disabled={busy} onChange={(e) => setDraft({ ...draft, diff: e.target.checked })} className="h-5 w-5 accent-primary" />
      </label>

      {mode.kind === 'edit' && sel && <LiveImpactNotice kind="perfil" name={sel} usage={usage ?? null} error={usage ? null : 'Não foi possível obter as tarefas que usam este perfil.'} onRetry={() => void load()} showPipeline />}
      {mode.kind !== 'edit' && <p className="text-sm text-muted">Perfil novo: nenhuma tarefa o referencia ainda. Para usá-lo numa etapa, edite a pipeline depois de salvar.</p>}

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <Button aria-expanded={stackOpen} onClick={() => setStackOpen((o) => !o)}>Aplicar preset de stack</Button>
        {stackOpen && (
          dirty ? (
            <p role="status" className="text-sm text-muted">Salve ou descarte as alterações deste perfil antes de aplicar um preset: ele grava vários perfis de uma vez.</p>
          ) : (
            <StackPresetPicker
              presets={ov.presets ?? []}
              busy={stackBusy}
              disabled={busy}
              loadPreview={(name) => api.stackPlan(slug, name)}
              applyLabel="Aplicar preset"
              onApply={(name, prev) => {
                const label = ov.presets?.find((p) => p.name === name)?.label ?? name;
                if (prev.plan && prev.plan.replaced.length) setStackConfirm({ name, label, plan: prev.plan });
                else void applyStack(name, false);
              }}
            />
          )
        )}
      </div>

      {pending && (
        <UnsavedDialog
          message="Este perfil tem alterações não salvas. O que deseja fazer antes de continuar?"
          saving={saving}
          error={pendingError}
          onKeep={() => setPending(null)}
          onDiscard={() => { const p = pending; setPending(null); p.run(); }}
          onSave={() => { const p = pending; void save().then((ok) => { if (ok) { setPending(null); p.run(); } else setPendingError('Não foi possível salvar; continue editando para corrigir.'); }); }}
        />
      )}
      {confirmRemove && (
        <ConfirmDialog
          title={`Remover o perfil “${sel}”?`}
          danger
          busy={removing}
          confirmLabel="Remover perfil"
          message={<p>O perfil será removido de <span className="font-mono">project.json</span>. Nenhuma tarefa ou etapa o referencia, mas esta ação não tem desfazer.</p>}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => void remove()}
        />
      )}
      {stackConfirm && (
        <ConfirmDialog
          title={`Aplicar preset ${stackConfirm.label}?`}
          caution
          busy={stackBusy}
          confirmLabel="Substituir e aplicar"
          message={
            <div className="flex flex-col gap-2">
              <p>Serão substituídos: <strong>{stackConfirm.plan.replaced.join(', ')}</strong>.</p>
              <p>Serão adicionados: <strong>{stackConfirm.plan.added.join(', ') || '—'}</strong>.</p>
              <p>Outros perfis serão preservados.</p>
              {(() => {
                const ids = [...new Set(stackConfirm.plan.replaced.flatMap((k) => ov.usage[k]?.tasks.map((t) => t.id) ?? []))];
                return ids.length ? <p>Tarefas abertas que utilizam estes perfis serão afetadas nas próximas gerações: {ids.join(', ')}.</p> : <p className="text-muted">Nenhuma tarefa aberta referencia estes perfis.</p>;
              })()}
            </div>
          }
          onCancel={() => setStackConfirm(null)}
          onConfirm={() => void applyStack(stackConfirm.name, true)}
        />
      )}
    </div>
  );
}
