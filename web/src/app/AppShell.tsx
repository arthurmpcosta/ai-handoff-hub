import { useCallback, useEffect, useRef, useState } from 'react';
import { ToastProvider } from '../components/ui/Toast';
import { overlayCount } from '../components/ui/overlayStore';
import { useTheme } from '../hooks/useTheme';
import { useQuickSwitcherShortcut } from '../hooks/useQuickSwitcher';
import { ProjectPicker } from '../features/projects/ProjectPicker';
import { ProjectWizard } from '../features/projects/ProjectWizard';
import { QuickSwitcher } from '../features/projects/QuickSwitcher';
import { Workspace } from '../features/workspace/Workspace';

type View = { kind: 'picker'; error?: string; notice?: string } | { kind: 'wizard' } | { kind: 'workspace'; slug: string };

const readSlug = () => new URLSearchParams(window.location.search).get('project');

function initialView(): View {
  const slug = readSlug();
  return slug ? { kind: 'workspace', slug } : { kind: 'picker' };
}

const noTasks: never[] = [];
const noStage = () => '—';
const reject = () => Promise.reject(new Error('Abra um projeto para usar tarefas.'));

/** Raiz: Picker; `?project=<slug>` abre direto o Workspace (D-018). Sem router: a URL é só o `?project=`. */
export function AppShell() {
  const theme = useTheme();
  const [view, setView] = useState<View>(initialView);
  const [switcher, setSwitcher] = useState(false);
  // Operação de contexto em voo (ingestão, Dropzone, criar/encerrar/reabrir): o Workspace informa; Ctrl+K respeita (D-050).
  const busyRef = useRef(false);
  const setBusy = useCallback((b: boolean) => { busyRef.current = b; }, []);

  const go = useCallback((v: View, replace = false) => {
    const url = v.kind === 'workspace' ? `?project=${encodeURIComponent(v.slug)}` : window.location.pathname;
    // replace: projeto removido — o Voltar do navegador não pode reabrir a URL removida em loop (D-110)
    if (replace) window.history.replaceState({}, '', url); else window.history.pushState({}, '', url);
    setView(v);
    setSwitcher(false);
  }, []);

  useEffect(() => {
    const onPop = () => { setView(initialView()); setSwitcher(false); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openSwitcher = useCallback(() => { if (!busyRef.current && overlayCount() === 0) setSwitcher(true); }, []);
  const closeSwitcher = useCallback(() => setSwitcher(false), []);
  useQuickSwitcherShortcut(openSwitcher, view.kind !== 'wizard');

  return (
    <ToastProvider>
      {view.kind === 'picker' && (
        <ProjectPicker error={view.error} notice={view.notice} themePref={theme.pref} onCycleTheme={theme.cycle} onOpen={(slug) => go({ kind: 'workspace', slug })} onNew={() => go({ kind: 'wizard' })} />
      )}
      {view.kind === 'wizard' && <ProjectWizard onCancel={() => go({ kind: 'picker' })} onDone={(slug) => go({ kind: 'workspace', slug })} />}
      {view.kind === 'workspace' && (
        <Workspace
          key={view.slug}
          slug={view.slug}
          themePref={theme.pref}
          onCycleTheme={theme.cycle}
          onOpenSwitcher={openSwitcher}
          onOpenProject={(slug) => go({ kind: 'workspace', slug })}
          onMissing={(message, kind) => (kind === 'removed' ? go({ kind: 'picker', notice: message }, true) : go({ kind: 'picker', error: message }))}
          switcherOpen={switcher}
          onCloseSwitcher={closeSwitcher}
          onBusyChange={setBusy}
        />
      )}
      {/* Fora do Workspace (Picker): só troca de projeto; no Workspace o seletor vive nele (mesma autoridade de mutações). */}
      {switcher && view.kind === 'picker' && (
        <QuickSwitcher
          current={null}
          tasks={noTasks}
          stageLabel={noStage}
          onClose={closeSwitcher}
          onOpenProject={(slug) => go({ kind: 'workspace', slug })}
          onFocusTask={reject}
          onReopenTask={reject}
          onCreateTask={reject}
        />
      )}
    </ToastProvider>
  );
}
