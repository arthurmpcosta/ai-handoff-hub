import { useCallback, useId, useRef, useState } from 'react';
import type { Profile, TaskSummary } from '../../api/types';
import { ConfirmDialog, Drawer } from '../../components/ui/Overlay';
import { UnsavedDialog } from '../../components/ui/UnsavedDialog';
import type { PermanentProposal } from '../workspace/PackXRay';
import type { ShellApi, TabApi } from './configShell';
import { PipelineTab } from './PipelineTab';
import { ProfileEditor } from './ProfileEditor';
import { TemplateEditor } from './TemplateEditor';

export type ConfigTab = 'pipeline' | 'profiles' | 'templates';
const TABS: { id: ConfigTab; label: string }[] = [
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'profiles', label: 'Perfis' },
  { id: 'templates', label: 'Templates' },
];

/**
 * Painel de configuração (D-077): UM drawer com Pipeline | Perfis | Templates. O rodapé acompanha a aba ativa (um único CTA
 * de salvamento) e trocar de aba, ou fechar, com rascunho não salvo pede decisão. Nada fecha enquanto há salvamento em voo.
 */
export function ConfigDrawer({ slug, initialTab = 'pipeline', proposal, onClose, onPipelineSaved, onProfilesSaved, onTemplatesSaved, tasks, currentVersion, onRetryTasks }: {
  slug: string;
  initialTab?: ConfigTab;
  proposal?: PermanentProposal | null;
  onClose: () => void;
  onPipelineSaved: () => void;
  onProfilesSaved: (info: { profile?: string; def?: Profile }) => void;
  onTemplatesSaved?: () => void;
  tasks: TaskSummary[] | null;
  currentVersion?: number | null;
  onRetryTasks: () => void;
}) {
  const [tab, setTab] = useState<ConfigTab>(initialTab);
  const [footerEl, setFooterEl] = useState<HTMLElement | null>(null);
  const [profilesVersion, setProfilesVersion] = useState(0);
  const [confirmClose, setConfirmClose] = useState(false);
  const [switching, setSwitching] = useState<ConfigTab | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switchSaving, setSwitchSaving] = useState(false);
  const apiRef = useRef<TabApi>({ dirty: false, saving: false, save: async () => true });
  const tabRefs = useRef<Record<ConfigTab, HTMLButtonElement | null>>({ pipeline: null, profiles: null, templates: null });
  const uid = useId();

  const report = useCallback((a: TabApi) => { apiRef.current = a; }, []);
  const shell: ShellApi = { footer: footerEl, report };

  const requestClose = () => {
    const a = apiRef.current;
    if (a.saving) return; // fechar durante o salvamento descartaria a tela antes da confirmação da operação
    if (a.dirty) setConfirmClose(true);
    else onClose();
  };
  const select = (to: ConfigTab) => {
    if (to === tab) return;
    const a = apiRef.current;
    if (a.saving) return;
    if (a.dirty) { setSwitchError(null); setSwitching(to); return; }
    apiRef.current = { dirty: false, saving: false, save: async () => true };
    setTab(to);
  };
  const go = (to: ConfigTab) => { apiRef.current = { dirty: false, saving: false, save: async () => true }; setTab(to); setSwitching(null); };

  const onKey = (e: React.KeyboardEvent, i: number) => {
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') n = (i + TABS.length - 1) % TABS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = TABS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    tabRefs.current[TABS[n].id]?.focus();
    select(TABS[n].id); // ativação automática; com rascunho, abre a proteção em vez de trocar
  };

  return (
    <>
      <Drawer title="Configuração do projeto" onRequestClose={requestClose} footer={<div ref={setFooterEl} />}>
        <div className="flex flex-col gap-4">
          <div role="tablist" aria-label="Configuração do projeto" className="flex gap-1 border-b border-line">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => { tabRefs.current[t.id] = el; }}
                role="tab"
                id={`${uid}-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`${uid}-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                type="button"
                onClick={() => select(t.id)}
                onKeyDown={(e) => onKey(e, i)}
                className={`min-h-11 flex-1 rounded-t-md border-b-2 px-3 text-sm font-medium ${tab === t.id ? 'border-primary text-primary' : 'border-transparent text-muted hover:bg-raised'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`${uid}-panel-${tab}`} aria-labelledby={`${uid}-tab-${tab}`} tabIndex={-1}>
            {tab === 'pipeline' && (
              <PipelineTab slug={slug} shell={shell} onRequestClose={requestClose} onClose={onClose} onSaved={onPipelineSaved} tasks={tasks} currentVersion={currentVersion} onRetryTasks={onRetryTasks} profilesVersion={profilesVersion} />
            )}
            {tab === 'profiles' && (
              <ProfileEditor
                slug={slug}
                shell={shell}
                onRequestClose={requestClose}
                proposal={proposal}
                onSaved={(info) => { setProfilesVersion((v) => v + 1); onProfilesSaved(info); }}
              />
            )}
            {tab === 'templates' && <TemplateEditor slug={slug} shell={shell} onRequestClose={requestClose} onSaved={() => onTemplatesSaved?.()} />}
          </div>
        </div>
      </Drawer>
      {confirmClose && (
        <ConfirmDialog title="Descartar alterações?" message="As alterações não salvas desta aba serão perdidas." confirmLabel="Descartar" danger onCancel={() => setConfirmClose(false)} onConfirm={() => { setConfirmClose(false); onClose(); }} />
      )}
      {switching && (
        <UnsavedDialog
          message={<>A aba <strong>{TABS.find((t) => t.id === tab)!.label}</strong> tem alterações não salvas. O que deseja fazer antes de ir para <strong>{TABS.find((t) => t.id === switching)!.label}</strong>?</>}
          saving={switchSaving}
          error={switchError}
          onKeep={() => setSwitching(null)}
          onDiscard={() => go(switching)}
          onSave={() => {
            setSwitchSaving(true);
            void apiRef.current.save().then((ok) => {
              setSwitchSaving(false);
              if (ok) go(switching); // em erro, permanece na edição original
              else setSwitchError('Não foi possível salvar; você continua na aba original para corrigir.');
            });
          }}
        />
      )}
    </>
  );
}
