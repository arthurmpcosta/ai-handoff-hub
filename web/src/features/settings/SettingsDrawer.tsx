import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import type { SettingsDoc } from '../../api/types';
import { api } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/misc';
import { Drawer } from '../../components/ui/Overlay';
import { UnsavedDialog } from '../../components/ui/UnsavedDialog';
import { useToast } from '../../components/ui/Toast';
import { copyText } from '../../lib/clipboard';
import type { SettingsState } from '../../hooks/useSettings';
import {
  ALL_SECTIONS, SECTION_LABEL, SECTION_TAB, buildSet, changedSections, describeDraftSection, describeSection, draftFromDoc, rebase,
  sectionDiffers, validate, type Scope, type SectionName, type SettingsDraft, type TabId,
} from './draft';
import { GeneralSettings, NotificationSettings, ToolUrlsSettings, WebIntegrationSettings } from './SettingsTabs';

const TABS: { id: TabId; label: string }[] = [
  { id: 'geral', label: 'Geral' }, { id: 'links', label: 'Links' }, { id: 'avisos', label: 'Avisos' }, { id: 'web', label: 'Web' },
];

export interface SettingsOpen { tab: TabId; scope: Scope; slug: string | null }

/** Drawer global (T-008 · D-178/D-179): um único rascunho entre as abas, salvar explícito, conflito 409 revisável. */
export function SettingsDrawer({ state, open, onClose, onSaved }: { state: SettingsState; open: SettingsOpen; onClose: () => void; onSaved: (doc: SettingsDoc) => void }) {
  const toast = useToast();
  const { doc } = state;
  const [base, setBase] = useState<SettingsDoc | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [tab, setTab] = useState<TabId>(open.tab);
  const [scope, setScope] = useState<Scope>(open.scope);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [serverErr, setServerErr] = useState<Partial<Record<SectionName, string>>>({});
  const [conflict, setConflict] = useState<SettingsDoc | null>(null);
  const [comparing, setComparing] = useState(false);
  const [asking, setAsking] = useState(false);
  const dismissed = useRef<string | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const dirtySections = useMemo(() => (base && draft ? changedSections(base, draft) : []), [base, draft]);
  const dirty = dirtySections.length > 0;
  const errors = useMemo(() => (draft ? validate(draft) : { fields: {} }), [draft]);
  const hasErrors = ALL_SECTIONS.some((s) => errors[s]);

  // Reconciliação com o disco (carga inicial, SSE externo). Nunca durante o salvamento (eco da própria gravação).
  useEffect(() => {
    if (!doc || saving || doc.parse_error) return;
    if (!base) { setBase(doc); setDraft(draftFromDoc(doc)); return; }
    if (doc.sha256 === base.sha256) return;
    if (!dirty) { setBase(doc); setDraft(draftFromDoc(doc)); setConflict(null); return; }
    if (dismissed.current !== doc.sha256) setConflict(doc);
  }, [doc, base, dirty, saving]);

  const edit = useCallback((fn: (d: SettingsDraft) => SettingsDraft) => { setDraft((d) => (d ? fn(d) : d)); setSaved(false); setSaveError(null); }, []);

  const save = async (): Promise<boolean> => {
    if (!base || !draft || saving || hasErrors || !dirty) return false;
    setSaving(true); setSaveError(null); setServerErr({}); setSaved(false);
    try {
      const res = await api.saveSettings(base.sha256, buildSet(base, draft));
      state.accept(res);
      setBase(res); setDraft(draftFromDoc(res)); setConflict(null); setSaved(true);
      onSaved(res);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'settings_changed') {
        const cur = (e.details as { current?: SettingsDoc } | undefined)?.current;
        if (cur) { dismissed.current = null; setConflict(cur); setComparing(true); } else setSaveError(e.message);
      } else if (e instanceof ApiError && e.code === 'bad_settings') {
        const section = (e.details as { section?: SectionName } | undefined)?.section;
        if (section) setServerErr({ [section]: e.message });
        setSaveError(e.message);
        if (section) setTab(SECTION_TAB[section]);
      } else if (e instanceof ApiError && e.isNetwork) {
        setSaveError('Sem resposta do servidor: não sabemos se a gravação foi aplicada. O rascunho foi mantido; salvar de novo é seguro (um conflito será avisado).');
      } else setSaveError((e as Error).message);
      return false;
    } finally { setSaving(false); }
  };

  const requestClose = () => { if (saving) return; if (dirty) setAsking(true); else onClose(); };

  const useDisk = () => { if (!conflict) return; state.accept(conflict); setBase(conflict); setDraft(draftFromDoc(conflict)); setConflict(null); setComparing(false); setSaveError(null); };
  const reapply = () => { if (!conflict || !base || !draft) return; const d = rebase(base, draft, conflict); state.accept(conflict); setBase(conflict); setDraft(d); setConflict(null); setComparing(false); };
  const keepEditing = () => { if (conflict) dismissed.current = conflict.sha256; setConflict(null); setComparing(false); };

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const t = TABS[(n + TABS.length) % TABS.length];
    setTab(t.id);
    tabRefs.current[t.id]?.focus();
  };
  const tabHasError = (t: TabId) => ALL_SECTIONS.some((s) => SECTION_TAB[s] === t && (errors[s] || serverErr[s]));

  let body;
  if (doc?.parse_error) {
    body = (
      <Notice tone="danger" title="Configurações somente leitura" actions={<>
        <Button onClick={() => void copyText(doc.path).then((ok) => toast(ok ? 'Caminho copiado' : 'Não foi possível copiar o caminho', 'info'))}>Copiar caminho</Button>
        <Button variant="primary" loading={state.loading} onClick={() => void state.reload()}>Tentar novamente</Button>
      </>}>
        O arquivo de configurações contém JSON inválido. Corrija o arquivo para voltar a editar pelo Hub.
        <p className="mt-1 break-all font-mono text-xs">{doc.path}</p>
      </Notice>
    );
  } else if (!base || !draft) {
    body = state.error
      ? <Notice tone="danger" title="Não foi possível carregar as configurações" actions={<Button onClick={() => void state.reload()}>Tentar novamente</Button>}>{state.error}</Notice>
      : <div className="skeleton h-40" aria-busy="true" aria-label="Carregando configurações" />;
  } else {
    const dis = saving;
    const common = { draft, set: edit, errors, disabled: dis };
    body = (
      <div className="flex flex-col gap-4">
        {conflict && (
          <Notice tone="warning" title="Configurações alteradas fora desta janela" actions={<>
            <Button onClick={() => setComparing((c) => !c)}>{comparing ? 'Ocultar comparação' : 'Comparar alterações'}</Button>
            <Button onClick={useDisk}>Recarregar do disco (descarta o rascunho)</Button>
            {comparing && <Button onClick={reapply}>Reaplicar minhas alterações sobre a versão atual</Button>}
            <Button variant="ghost" onClick={keepEditing}>Continuar editando</Button>
          </>}>
            As configurações foram alteradas fora desta janela. Revise as diferenças antes de salvar.
            {comparing && (
              <ul className="mt-2 flex flex-col gap-2" aria-label="Diferenças">
                {ALL_SECTIONS.filter((s) => sectionDiffers(base, conflict, s) || dirtySections.includes(s)).map((s) => (
                  <li key={s} className="text-xs"><p className="font-semibold">{SECTION_LABEL[s]}</p>
                    <p>No disco agora: <span className="whitespace-pre-wrap font-mono">{describeSection(s, conflict)}</span></p>
                    <p>Seu rascunho: <span className="whitespace-pre-wrap font-mono">{describeDraftSection(s, draft)}</span></p>
                  </li>
                ))}
              </ul>
            )}
          </Notice>
        )}
        <div role="tablist" aria-label="Seções das configurações" className="flex gap-1 border-b border-line">
          {TABS.map((t, i) => (
            <button key={t.id} ref={(el) => { tabRefs.current[t.id] = el; }} role="tab" id={`st-${t.id}`} aria-selected={tab === t.id} aria-controls={`sp-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)} onKeyDown={(e) => onTabKey(e, i)}
              className={`min-h-11 px-3 text-sm font-medium ${tab === t.id ? 'border-b-2 border-primary text-fg' : 'text-muted hover:text-fg'}`}>
              {t.label}{tabHasError(t.id) && <span className="text-danger"> <span aria-hidden="true">●</span><span className="sr-only"> (com erro)</span></span>}
            </button>
          ))}
        </div>
        {saveError && <Notice tone="danger">{saveError}</Notice>}
        <div role="tabpanel" id={`sp-${tab}`} aria-labelledby={`st-${tab}`}>
          {tab === 'geral' && <>{(errors.editor || serverErr.editor) && <p role="alert" className="mb-2 text-sm font-medium text-danger">{serverErr.editor ?? errors.editor}</p>}{base.warnings.some((w) => w.startsWith('editor')) && <div className="mb-3"><Notice tone="warning" title="Editor inválido no arquivo">{base.warnings.filter((w) => w.startsWith('editor')).join(' ')} Corrija abaixo e salve; nada foi convertido em detecção automática.</Notice></div>}<GeneralSettings {...common} doc={base} /></>}
          {tab === 'links' && <>{(errors.tool_urls || serverErr.tool_urls) && <p role="alert" className="mb-2 text-sm font-medium text-danger">{serverErr.tool_urls ?? errors.tool_urls}</p>}<ToolUrlsSettings {...common} doc={base} scope={scope} onScope={setScope} currentSlug={open.slug} /></>}
          {tab === 'avisos' && <NotificationSettings {...common} />}
          {tab === 'web' && <WebIntegrationSettings {...common} doc={base} />}
        </div>
      </div>
    );
  }

  const editable = Boolean(base && draft && !doc?.parse_error);
  const footer = editable ? (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted" role="status">
        {saved && !dirty ? 'Configurações salvas.' : dirty ? 'Alterações não salvas' : 'Sem alterações pendentes.'}{hasErrors ? ' Corrija os erros destacados para salvar.' : ''}
      </p>
      <Button variant="primary" size="lg" block loading={saving} disabled={!dirty || hasErrors} onClick={() => void save()}>Salvar configurações</Button>
    </div>
  ) : undefined;

  return (
    <>
      <Drawer title="Configurações globais" onRequestClose={requestClose} footer={footer}>
        <p className="mb-3 text-sm text-muted">Preferências de todos os projetos.</p>
        {body}
      </Drawer>
      {asking && (
        <UnsavedDialog
          message="Há alterações nas configurações que ainda não foram salvas."
          canSave={!hasErrors}
          saving={saving}
          error={saveError}
          onSave={() => void save().then((ok) => { if (ok) onClose(); else setAsking(false); })}
          onDiscard={onClose}
          onKeep={() => setAsking(false)}
        />
      )}
    </>
  );
}
