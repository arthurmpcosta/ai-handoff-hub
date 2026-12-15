import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { TaskSummary } from '../api/types';
import { ToastProvider } from '../components/ui/Toast';
import { useTheme } from '../hooks/useTheme';
import { useQuickSwitcherShortcut } from '../hooks/useQuickSwitcher';
import { ProjectPicker } from '../features/projects/ProjectPicker';
import { ProjectWizard } from '../features/projects/ProjectWizard';
import { QuickSwitcher } from '../features/projects/QuickSwitcher';
import { Workspace } from '../features/workspace/Workspace';
import { NewTaskDialog } from './NewTaskDialog';

type View = { kind: 'picker'; error?: string } | { kind: 'wizard' } | { kind: 'workspace'; slug: string };

const readSlug = () => new URLSearchParams(window.location.search).get('project');

function initialView(): View {
  const slug = readSlug();
  return slug ? { kind: 'workspace', slug } : { kind: 'picker' };
}

/** Raiz: Picker; `?project=<slug>` abre direto o Workspace (D-018). Sem router: a URL é só o `?project=`. */
export function AppShell() {
  const theme = useTheme();
  const [view, setView] = useState<View>(initialView);
  const [switcher, setSwitcher] = useState(false);
  const [newTask, setNewTask] = useState(false);
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  const go = useCallback((v: View) => {
    const url = v.kind === 'workspace' ? `?project=${encodeURIComponent(v.slug)}` : window.location.pathname;
    window.history.pushState({}, '', url);
    setView(v);
    setSwitcher(false);
  }, []);

  useEffect(() => {
    const onPop = () => setView(initialView());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const inWorkspace = view.kind === 'workspace';
  const openSwitcher = useCallback(() => setSwitcher(true), []);
  useQuickSwitcherShortcut(openSwitcher, view.kind !== 'wizard');

  useEffect(() => {
    if (!switcher || view.kind !== 'workspace') return;
    api.tasks(view.slug).then((r) => setTasks(r.tasks)).catch(() => setTasks([]));
  }, [switcher, view]);

  return (
    <ToastProvider>
      {view.kind === 'picker' && (
        <ProjectPicker error={view.error} themePref={theme.pref} onCycleTheme={theme.cycle} onOpen={(slug) => go({ kind: 'workspace', slug })} onNew={() => go({ kind: 'wizard' })} />
      )}
      {view.kind === 'wizard' && <ProjectWizard onCancel={() => go({ kind: 'picker' })} onDone={(slug) => go({ kind: 'workspace', slug })} />}
      {view.kind === 'workspace' && (
        <Workspace
          key={`${view.slug}:${reloadKey}`}
          slug={view.slug}
          themePref={theme.pref}
          onCycleTheme={theme.cycle}
          onOpenSwitcher={openSwitcher}
          onOpenProject={(slug) => go({ kind: 'workspace', slug })}
          onMissing={(message) => go({ kind: 'picker', error: message })}
        />
      )}
      {switcher && (
        <QuickSwitcher
          currentSlug={inWorkspace ? view.slug : null}
          tasks={tasks}
          onClose={() => setSwitcher(false)}
          onOpenProject={(slug) => go({ kind: 'workspace', slug })}
          onFocusTask={async (id) => { if (inWorkspace) { await api.focusTask(view.slug, id); setReloadKey((k) => k + 1); } }}
          onNewTask={() => { setSwitcher(false); setNewTask(true); }}
        />
      )}
      {newTask && inWorkspace && <NewTaskDialog slug={view.slug} onClose={() => setNewTask(false)} onCreated={() => { setNewTask(false); setReloadKey((k) => k + 1); }} />}
    </ToastProvider>
  );
}
