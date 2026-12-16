import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog, Dialog, Drawer } from '../../components/ui/Overlay';
import { Notice } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { useWorkspaceState } from '../../hooks/useWorkspaceState';
import { useNotifications } from '../../hooks/useNotifications';
import { useHandoffPaste } from '../../hooks/useHandoffPaste';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { copyText } from '../../lib/clipboard';
import type { ThemePref } from '../../hooks/useTheme';
import { PASTE_ELIGIBLE } from './machine';
import { WorkspaceHeader } from './WorkspaceHeader';
import { PipelineStepper } from './PipelineStepper';
import { AlertStrip } from './AlertStrip';
import { ActionCard } from './ActionCard';
import { ResourceShortcuts, type ResourceKind } from './ResourceShortcuts';
import { ConnectionStatus } from './ConnectionStatus';
import { DropzoneStatus } from './DropzoneStatus';
import { InboxPanel } from './InboxPanel';
import { GitStatusDrawer } from './GitStatusDrawer';
import { QuickSwitcher } from '../projects/QuickSwitcher';
import { ApiError } from '../../api/client';
import { DecisionsViewer } from '../history/DecisionsViewer';
import { TaskHistory } from '../history/TaskHistory';
import { HandoffViewer } from '../history/HandoffViewer';
import { ConfigDrawer, type ConfigTab } from '../pipeline/ConfigDrawer';
import type { PermanentProposal } from './PackXRay';
import type { OpenInTarget, Profile } from '../../api/types';
import { copyText as copyTextSafe } from '../../lib/clipboard';

type Overlay = ResourceKind | 'terminal' | 'git' | null;

/** Cockpit único: a única tela de operação recorrente (D-026). */
export function Workspace({ slug, themePref, onCycleTheme, onOpenSwitcher, onOpenProject, onMissing, switcherOpen = false, onCloseSwitcher = () => {}, onBusyChange, onOpenSettings, settingsRev }: {
  slug: string; themePref: ThemePref; onCycleTheme: () => void; onOpenSwitcher: () => void; onOpenProject: (slug: string) => void;
  /** Volta ao Picker: projeto inexistente ou removido do registro (kind 'removed', sem erro). */
  onMissing: (message: string, kind?: 'removed') => void;
  /** O seletor (Ctrl+K) é renderizado aqui para usar a mesma autoridade de mutações de contexto (D-050). */
  switcherOpen?: boolean; onCloseSwitcher?: () => void;
  /** Informa ao AppShell se há operação de contexto em voo (Ctrl+K respeita). */
  onBusyChange?: (busy: boolean) => void;
  /** Abre o drawer global (dono: AppShell). `settingsRev` muda após salvar: o Workspace reconsulta (stage_tool_url vem do servidor). */
  onOpenSettings?: (tab?: 'geral' | 'links' | 'avisos' | 'web') => void;
  settingsRev?: string;
}) {
  const toast = useToast();
  const ctrl = useWorkspaceState(slug);
  const { ws, mode } = ctrl;
  useNotifications({
    slug, ws, conn: ctrl.conn, epoch: ctrl.epoch, wsEpoch: ctrl.wsEpoch, inbox: ctrl.inboxRemote, ctxSig: ctrl.ctxSig, local: ctrl.local,
    settingsKey: `${ctrl.settingsTick}|${settingsRev ?? ''}`,
  });
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [config, setConfig] = useState<{ tab: ConfigTab; proposal: PermanentProposal | null }>({ tab: 'pipeline', proposal: null });
  const proposalRef = useRef<PermanentProposal | null>(null);
  const [pasteHint, setPasteHint] = useState(false);
  const [freshContract, setFreshContract] = useState<string | null>(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const [closing, setClosing] = useState<{ id: string; title: string } | null>(null);
  const [closeState, setCloseState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  const rev0 = useRef(settingsRev);
  useEffect(() => { if (settingsRev !== rev0.current) { rev0.current = settingsRev; ctrl.reload(); } }, [settingsRev]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onBusyChange?.(ctrl.contextBusy); }, [ctrl.contextBusy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  // a confirmação de encerrar refere-se à tarefa mostrada; se o contexto mudar por fora, invalida (nunca encerra outra)
  useEffect(() => {
    if (closing && ws?.task?.id !== closing.id && !closeState.busy) {
      setClosing(null);
      toast('O estado da tarefa mudou; nada foi encerrado. Confira antes de continuar.', 'info');
    }
  }, [ws?.task?.id, closing, closeState.busy, toast]);

  // projeto inexistente: volta ao seletor com erro
  useEffect(() => {
    if (ctrl.loadError && !ctrl.loadError.isNetwork && !ws) onMissing(ctrl.loadError.message);
  }, [ctrl.loadError, ws, onMissing]);
  // D-110: removido do registro em outra aba ou pelo terminal (confirmado no registro). O hook já bloqueou ações, fechou o SSE e
  // descartou pacotes; aqui só voltamos ao Picker com um aviso (sem loop de 404/SSE).
  useEffect(() => {
    if (ctrl.gone) onMissing('Este projeto foi removido da lista em outra aba ou pelo terminal. Seus arquivos foram preservados.', 'removed');
  }, [ctrl.gone, onMissing]);

  // Atalhos locais (D-105): só alvos enumerados; o servidor resolve os caminhos. Guard síncrono contra clique duplo.
  const openingRef = useRef(false);
  const [opening, setOpening] = useState<OpenInTarget | null>(null);
  const [openError, setOpenError] = useState<{ target: OpenInTarget; code: string; message: string; settingsPath?: string } | null>(null);
  const openIn = (target: OpenInTarget) => {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(target);
    setOpenError(null);
    api.openIn(slug, target)
      .then(() => toast({ folder: 'Solicitado ao sistema abrir a pasta.', dropzone: 'Solicitado ao sistema abrir a Dropzone.', vscode: 'Solicitado ao sistema abrir o VS Code.' }[target], 'info'))
      .catch((e) => {
        const err = e instanceof ApiError ? e : null;
        setOpenError({ target, code: err?.code ?? 'error', message: err?.message ?? 'Não foi possível concluir a abertura.', settingsPath: (err?.details as { settings_path?: string } | undefined)?.settings_path });
      })
      .finally(() => { openingRef.current = false; setOpening(null); });
  };

  // limpa a orientação de colagem quando a etapa muda ou uma colagem válida é aceita
  useEffect(() => setPasteHint(false), [ctrl.key]);

  // Contrato novo pré-carregado: o botão copia de forma síncrona dentro do gesto.
  const outdated = ws?.contract.outdated ?? false;
  useEffect(() => {
    if (!outdated) { setFreshContract(null); return; }
    let live = true;
    api.contract(slug, true).then((r) => live && setFreshContract(r.text)).catch(() => live && setFreshContract(null));
    return () => { live = false; };
  }, [outdated, slug, ws?.contract.pipeline_version]);

  useHandoffPaste({
    eligible: Boolean(mode && PASTE_ELIGIBLE.includes(mode)) && !ctrl.mutating && !ctrl.inboxIngesting,
    zoneVisible: mode === 'awaiting' || mode === 'validation_error',
    onHandoff: (text) => { setPasteHint(false); void ctrl.submit(text); },
    onNoEnvelope: () => setPasteHint(true),
  });

  if (!ws) {
    return (
      <main className="mx-auto w-full max-w-[720px] p-3" aria-busy="true">
        {ctrl.loadError ? <Notice tone="danger" title="Não foi possível carregar o projeto" actions={<Button onClick={ctrl.reload}>Tentar novamente</Button>}>{ctrl.loadError.message}</Notice> : (
          <div className="flex flex-col gap-3"><div className="skeleton h-16" /><div className="skeleton h-24" /><div className="skeleton h-64" /></div>
        )}
      </main>
    );
  }

  const stageLabel = (id: string | null) => (id ? ws.pipeline?.stages.find((x) => x.id === id)?.label ?? id : '—');
  const createTask = async (title: string, goal?: string) => {
    const next = await ctrl.createTask(title, goal);
    toast(`${next.task?.id ?? 'Tarefa'} criada e em foco.`);
  };
  const reopenTask = async (id: string) => {
    const before = ws.tasks.find((t) => t.id === id)?.status;
    const next = await ctrl.reopenTask(id);
    toast(before === 'done' ? `${id} reaberta na última etapa.` : `${id} reaberta · ${next.stage?.label ?? '—'}.`);
  };
  const focusTask = async (id: string) => {
    await ctrl.focusTask(id);
    toast(`${id} em foco.`);
  };
  const confirmClose = async () => {
    if (!closing || closeState.busy) return;
    setCloseState({ busy: true, error: null });
    try {
      await ctrl.closeTask(closing.id);
      toast(`${closing.id} encerrada. Você pode reabri-la pelo Ctrl+K.`);
      setClosing(null);
      setCloseState({ busy: false, error: null });
    } catch (e) {
      const msg = e instanceof ApiError && e.isNetwork ? 'Sem resposta do servidor. Não repeti o pedido: o estado foi recarregado. Confira se a tarefa foi encerrada antes de tentar de novo.' : (e as Error).message;
      setCloseState({ busy: false, error: msg });
    }
  };

  // "Tornar permanente" (D-078): abre a aba Perfis com uma PROPOSTA de rascunho; nada é gravado sem confirmação.
  function openPermanent(p: PermanentProposal) {
    proposalRef.current = p;
    setConfig({ tab: 'profiles', proposal: p });
    setOverlay('pipeline');
  }
  const profilesSaved = (info: { profile?: string; def?: Profile }) => {
    const prop = proposalRef.current;
    if (prop && info.profile === prop.profile && info.def) {
      // limpa só o que foi efetivamente incorporado ao perfil salvo; o resto continua como exclusão temporária
      const excl = new Set(info.def.exclude ?? []);
      ctrl.dropFilters(prop.items.filter((i) => i.pattern && excl.has(i.pattern)).map((i) => i.path), prop.diffOff && info.def.diff === false);
      proposalRef.current = null;
    }
    ctrl.reload();
    ctrl.refreshPack(); // perfis são vivos: o pacote preparado precisa ser recalculado
  };

  const copyContract = () => {
    if (!freshContract) return;
    // gesto: copia primeiro; só depois de a cópia resolver pedimos ao servidor para marcar o contrato como atual
    void copyText(freshContract).then(async (ok) => {
      if (!ok) return toast('Não foi possível copiar o contrato', 'info');
      try { await api.regenerateContract(slug); toast('Contrato copiado e registrado como atual'); ctrl.reload(); } catch (e) { toast((e as Error).message, 'info'); }
    });
  };

  const main = (
    <div className="flex flex-col gap-3">
      <WorkspaceHeader ws={ws} themePref={themePref} onCycleTheme={onCycleTheme} onOpenSwitcher={onOpenSwitcher} busy={ctrl.contextBusy} onCloseTask={() => { setCloseState({ busy: false, error: null }); setClosing({ id: ws.task!.id, title: ws.task!.title }); }} onOpenIn={openIn} onOpenGit={() => setOverlay('git')} onOpenSettings={onOpenSettings ? () => onOpenSettings() : undefined} />
      {ctrl.loadError?.code === 'project_missing' && <Notice tone="warning" title="A pasta do projeto não está acessível">{ctrl.loadError.message} O projeto continua na lista; reconecte a pasta e atualize.</Notice>}
      {openError && <OpenInNotice error={openError} busy={opening !== null} onRetry={() => openIn(openError.target)} onDismiss={() => setOpenError(null)} />}
      <PipelineStepper ws={ws} />
      <AlertStrip ws={ws} h={{ contractReady: Boolean(freshContract), onCopyContract: copyContract, onTerminalDetails: () => setOverlay('terminal'), onGitDetails: () => setOverlay('git') }} />
      <ActionCard ctrl={ctrl} ws={ws} pasteHint={pasteHint} onOpenHistory={() => setOverlay('history')} onCreateTask={createTask} onReopenTask={reopenTask} onOpenSwitcher={onOpenSwitcher} onMakePermanent={openPermanent} onShowDropzone={() => openIn('dropzone')} onConfigureLink={onOpenSettings ? () => onOpenSettings('links') : undefined} />
      {ws.task?.status === 'open' && ws.stage && <InboxPanel ctrl={ctrl} ws={ws} />}
      {!wide && <ResourceShortcuts ws={ws} onOpen={setOverlay} />}
      <ConnectionStatus conn={ctrl.conn} />
      <DropzoneStatus remote={ctrl.dzRemote} ws={ws} onShowInFolder={() => openIn('dropzone')} onRetry={ctrl.refreshDropzone} opening={opening === 'dropzone'} />
    </div>
  );

  return (
    <main className={`mx-auto w-full p-3 lg:p-6 ${wide ? 'grid max-w-[1100px] grid-cols-[minmax(0,720px)_320px] gap-6' : 'max-w-[720px]'}`}>
      {main}
      {wide && (
        <aside aria-label="Painel auxiliar" className="flex flex-col gap-4 pt-[52px]">
          <section aria-labelledby="aux-dec"><h2 id="aux-dec" className="mb-2 text-sm font-semibold">Decisões <span className="tabular text-muted">{ws.decisions_count}</span></h2><div className="max-h-72 overflow-y-auto"><DecisionsViewer slug={slug} refreshKey={ws.decisions_count} /></div></section>
          {ws.task && <section aria-labelledby="aux-hist"><h2 id="aux-hist" className="mb-2 text-sm font-semibold">Histórico</h2><div className="max-h-96 overflow-y-auto"><TaskHistory slug={slug} taskId={ws.task.id} refreshKey={ws.last_handoff?.file} /></div></section>}
          <Button onClick={() => { setConfig({ tab: 'pipeline', proposal: null }); setOverlay('pipeline'); }}>Pipeline</Button>
        </aside>
      )}

      {switcherOpen && (
        <QuickSwitcher
          current={{ slug: ws.project.slug, name: ws.project.name, pipelineVersion: ws.contract.pipeline_version }}
          tasks={ws.tasks}
          stageLabel={stageLabel}
          contextBusy={ctrl.contextBusy}
          onClose={onCloseSwitcher}
          onOpenProject={onOpenProject}
          onFocusTask={focusTask}
          onReopenTask={reopenTask}
          onCreateTask={createTask}
        />
      )}
      {closing && (
        <ConfirmDialog
          title="Encerrar tarefa?"
          caution
          busy={closeState.busy}
          error={closeState.error}
          confirmLabel="Encerrar tarefa"
          message={<><p className="break-anywhere font-medium">{closing.id} · {closing.title}</p><p className="mt-2 text-muted">O progresso e o histórico serão preservados. Você poderá reabrir esta tarefa pelo seletor Ctrl+K.</p></>}
          onCancel={() => setClosing(null)}
          onConfirm={() => void confirmClose()}
        />
      )}
      {overlay === 'decisions' && <Drawer title="Decisões" maxWidth={560} onRequestClose={() => setOverlay(null)}><DecisionsViewer slug={slug} refreshKey={ws.decisions_count} /></Drawer>}
      {overlay === 'history' && ws.task && <Drawer title={`Histórico · ${ws.task.id}`} maxWidth={560} onRequestClose={() => setOverlay(null)}><TaskHistory slug={slug} taskId={ws.task.id} refreshKey={ws.last_handoff?.file} /></Drawer>}
      {overlay === 'lastHandoff' && <LastHandoffDrawer slug={slug} onClose={() => setOverlay(null)} />}
      {overlay === 'pipeline' && (
        <ConfigDrawer
          slug={slug}
          initialTab={config.tab}
          proposal={config.proposal}
          onClose={() => { setOverlay(null); setConfig({ tab: 'pipeline', proposal: null }); proposalRef.current = null; }}
          onPipelineSaved={ctrl.reload}
          onProfilesSaved={profilesSaved}
          onTemplatesSaved={() => { ctrl.reload(); ctrl.refreshPack(); }}
          tasks={ws.tasks}
          currentVersion={ws.contract.pipeline_version}
          onRetryTasks={ctrl.reload}
        />
      )}
      {overlay === 'terminal' && ws.terminal && (
        <Dialog title="Terminal em outro projeto" onRequestClose={() => setOverlay(null)} footer={<div className="flex gap-2"><Button block onClick={() => setOverlay(null)}>Fechar</Button><Button block variant="primary" onClick={() => { setOverlay(null); onOpenProject(ws.terminal!.slug); }}>Abrir projeto do terminal</Button></div>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">Aberto no Hub</dt><dd className="break-anywhere"><strong>{ws.project.slug}</strong><br /><span className="font-mono text-xs">{ws.project.path}</span></dd>
            <dt className="text-muted">Terminal</dt><dd className="break-anywhere"><strong>{ws.terminal.slug}</strong><br /><span className="font-mono text-xs">{ws.terminal.path}</span></dd>
          </dl>
          <p className="mt-3 text-xs text-muted">Comandos como /hub-pack e /hub-run usam a pasta do terminal. Nada foi alterado automaticamente.</p>
        </Dialog>
      )}
      {overlay === 'git' && <GitStatusDrawer slug={slug} projectName={ws.project.name} liveSignature={`${ws.git.changed_files}|${ws.git.ahead}|${ws.git.branch}`} onClose={() => setOverlay(null)} />}
    </main>
  );
}

function LastHandoffDrawer({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [data, setData] = useState<{ file: string; content: string } | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api.lastHandoff(slug).then((r) => live && setData(r.handoff)).catch(() => live && setData(null));
    return () => { live = false; };
  }, [slug]);
  return (
    <Drawer title="Último handoff" maxWidth={560} onRequestClose={onClose}>
      {data === undefined ? <div className="skeleton h-24" aria-busy="true" /> : data === null ? <p className="text-sm text-muted">Nenhum handoff ainda.</p> : (
        <div className="flex flex-col gap-2"><p className="break-anywhere font-mono text-sm font-semibold">{data.file}</p><HandoffViewer content={data.content} name={data.file} /></div>
      )}
    </Drawer>
  );
}

/** Falha ao abrir pasta/Dropzone/VS Code: aviso acionável (não só toast), com orientação e a configuração do editor. */
function OpenInNotice({ error, busy, onRetry, onDismiss }: { error: { target: OpenInTarget; code: string; message: string; settingsPath?: string }; busy: boolean; onRetry: () => void; onDismiss: () => void }) {
  const toast = useToast();
  const title = error.code === 'bad_editor_config' ? 'Configuração do editor inválida'
    : error.code === 'dropzone_not_found' ? 'A Dropzone ainda não existe'
    : error.target === 'vscode' ? 'Não foi possível abrir o VS Code'
    : error.target === 'dropzone' ? 'Não foi possível abrir a pasta da Dropzone' : 'Não foi possível abrir a pasta';
  return (
    <Notice
      tone={error.code === 'dropzone_not_found' ? 'info' : 'danger'}
      title={title}
      actions={(
        <div className="flex flex-wrap gap-2">
          {error.settingsPath && <Button onClick={() => void copyTextSafe(error.settingsPath!).then((ok) => toast(ok ? 'Caminho copiado' : 'Não foi possível copiar o caminho', 'info'))}>Copiar caminho</Button>}
          {error.code !== 'dropzone_not_found' && <Button disabled={busy} onClick={onRetry}>Tentar novamente</Button>}
          <Button variant="ghost" onClick={onDismiss}>Fechar aviso</Button>
        </div>
      )}
    >
      <p className="break-anywhere">{error.message}</p>
      {error.code === 'bad_editor_config' && <p className="mt-1 text-xs">Formato esperado: uma lista não vazia de textos (executável e argumentos). O Hub nunca usa shell.</p>}
      {error.code === 'dropzone_not_found' && <p className="mt-1 text-xs">Gere um pacote na etapa atual primeiro.</p>}
      {error.settingsPath && <p className="mt-1 break-all font-mono text-xs">{error.settingsPath}</p>}
    </Notice>
  );
}
