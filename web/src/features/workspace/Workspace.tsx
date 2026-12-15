import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Dialog, Drawer } from '../../components/ui/Overlay';
import { Notice } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { useWorkspaceState } from '../../hooks/useWorkspaceState';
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
import { DecisionsViewer } from '../history/DecisionsViewer';
import { TaskHistory } from '../history/TaskHistory';
import { HandoffViewer } from '../history/HandoffViewer';
import { PipelineEditor } from '../pipeline/PipelineEditor';

type Overlay = ResourceKind | 'terminal' | 'git' | null;

/** Cockpit único: a única tela de operação recorrente (D-026). */
export function Workspace({ slug, themePref, onCycleTheme, onOpenSwitcher, onOpenProject, onMissing }: {
  slug: string; themePref: ThemePref; onCycleTheme: () => void; onOpenSwitcher: () => void; onOpenProject: (slug: string) => void; onMissing: (message: string) => void;
}) {
  const toast = useToast();
  const ctrl = useWorkspaceState(slug);
  const { ws, mode } = ctrl;
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [pasteHint, setPasteHint] = useState(false);
  const [freshContract, setFreshContract] = useState<string | null>(null);
  const wide = useMediaQuery('(min-width: 1024px)');

  // projeto inexistente/removido: volta ao seletor com erro
  useEffect(() => {
    if (ctrl.loadError && !ctrl.loadError.isNetwork && !ws) onMissing(ctrl.loadError.message);
  }, [ctrl.loadError, ws, onMissing]);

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
    eligible: Boolean(mode && PASTE_ELIGIBLE.includes(mode)),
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
      <WorkspaceHeader ws={ws} themePref={themePref} onCycleTheme={onCycleTheme} onOpenSwitcher={onOpenSwitcher} />
      <PipelineStepper ws={ws} />
      <AlertStrip ws={ws} h={{ contractReady: Boolean(freshContract), onCopyContract: copyContract, onTerminalDetails: () => setOverlay('terminal'), onGitDetails: () => setOverlay('git') }} />
      <ActionCard ctrl={ctrl} ws={ws} pasteHint={pasteHint} onOpenHistory={() => setOverlay('history')} />
      {!wide && <ResourceShortcuts ws={ws} onOpen={setOverlay} />}
      <ConnectionStatus conn={ctrl.conn} />
    </div>
  );

  return (
    <main className={`mx-auto w-full p-3 lg:p-6 ${wide ? 'grid max-w-[1100px] grid-cols-[minmax(0,720px)_320px] gap-6' : 'max-w-[720px]'}`}>
      {main}
      {wide && (
        <aside aria-label="Painel auxiliar" className="flex flex-col gap-4 pt-[52px]">
          <section aria-labelledby="aux-dec"><h2 id="aux-dec" className="mb-2 text-sm font-semibold">Decisões <span className="tabular text-muted">{ws.decisions_count}</span></h2><div className="max-h-72 overflow-y-auto"><DecisionsViewer slug={slug} refreshKey={ws.decisions_count} /></div></section>
          {ws.task && <section aria-labelledby="aux-hist"><h2 id="aux-hist" className="mb-2 text-sm font-semibold">Histórico</h2><div className="max-h-96 overflow-y-auto"><TaskHistory slug={slug} taskId={ws.task.id} refreshKey={ws.last_handoff?.file} /></div></section>}
          <Button onClick={() => setOverlay('pipeline')}>Pipeline</Button>
        </aside>
      )}

      {overlay === 'decisions' && <Drawer title="Decisões" maxWidth={560} onRequestClose={() => setOverlay(null)}><DecisionsViewer slug={slug} refreshKey={ws.decisions_count} /></Drawer>}
      {overlay === 'history' && ws.task && <Drawer title={`Histórico · ${ws.task.id}`} maxWidth={560} onRequestClose={() => setOverlay(null)}><TaskHistory slug={slug} taskId={ws.task.id} refreshKey={ws.last_handoff?.file} /></Drawer>}
      {overlay === 'lastHandoff' && <LastHandoffDrawer slug={slug} onClose={() => setOverlay(null)} />}
      {overlay === 'pipeline' && <PipelineEditor slug={slug} onClose={() => setOverlay(null)} onSaved={ctrl.reload} />}
      {overlay === 'terminal' && ws.terminal && (
        <Dialog title="Terminal em outro projeto" onRequestClose={() => setOverlay(null)} footer={<div className="flex gap-2"><Button block onClick={() => setOverlay(null)}>Fechar</Button><Button block variant="primary" onClick={() => { setOverlay(null); onOpenProject(ws.terminal!.slug); }}>Abrir projeto do terminal</Button></div>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">Aberto no Hub</dt><dd className="break-anywhere"><strong>{ws.project.slug}</strong><br /><span className="font-mono text-xs">{ws.project.path}</span></dd>
            <dt className="text-muted">Terminal</dt><dd className="break-anywhere"><strong>{ws.terminal.slug}</strong><br /><span className="font-mono text-xs">{ws.terminal.path}</span></dd>
          </dl>
          <p className="mt-3 text-xs text-muted">Comandos como /pack e /run usam a pasta do terminal. Nada foi alterado automaticamente.</p>
        </Dialog>
      )}
      {overlay === 'git' && (
        <Dialog title="Status do git" onRequestClose={() => setOverlay(null)} footer={<Button block onClick={() => setOverlay(null)}>Fechar</Button>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">Branch</dt><dd>{ws.git.branch ?? '—'}</dd>
            <dt className="text-muted">Upstream</dt><dd className="break-anywhere">{ws.git.upstream ?? 'não configurado'}</dd>
            <dt className="text-muted">Commits não enviados</dt><dd className="tabular">{ws.git.ahead ?? '—'}</dd>
            <dt className="text-muted">Arquivos alterados</dt><dd className="tabular">{ws.git.changed_files ?? '—'}</dd>
          </dl>
          <p className="mt-3 text-xs text-muted">O Hub não executa git push nem altera o repositório.</p>
        </Dialog>
      )}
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
