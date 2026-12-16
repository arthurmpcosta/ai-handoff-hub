import type { RefObject } from 'react';
import { Button } from '../../components/ui/Button';
import { Badge, Notice, ToolBadge } from '../../components/ui/misc';
import { TokenMeter } from './TokenMeter';
import { ContextProfileSelect } from './ContextProfileSelect';
import { PasteZone } from './PasteZone';
import { ToolLink } from './ToolLink';
import { PackXRay, type PermanentProposal } from './PackXRay';
import { TOOL_LABEL, type Workspace } from '../../api/types';
import type { CardMode } from './machine';
import type { useWorkspaceState } from '../../hooks/useWorkspaceState';

type Ctrl = ReturnType<typeof useWorkspaceState>;
export interface Refs { copy: RefObject<HTMLButtonElement | null>; dropzone: RefObject<HTMLButtonElement | null>; copyPrompt: RefObject<HTMLButtonElement | null> }

function ManualCopy({ text, label }: { text: string; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="manual-copy" className="text-xs font-medium">{label}</label>
      <textarea id="manual-copy" readOnly value={text} rows={4} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-md border border-control bg-surface p-2 font-mono text-xs" />
    </div>
  );
}

const CHIP: Partial<Record<CardMode, { tone: 'success' | 'warning' | 'info'; text: string }>> = {
  ready: { tone: 'success', text: '✓ Pronto para enviar' },
  over_limit: { tone: 'warning', text: '⚠ Acima do limite' },
  awaiting: { tone: 'info', text: '⏳ Aguardando retorno' },
};

const DZ_REASON = {
  replaced: 'Outra gravação substituiu o arquivo.',
  missing: 'O arquivo da Dropzone não existe mais.',
  modified: 'O arquivo foi modificado fora do Hub; a origem não pode ser confirmada.',
  stale: 'O arquivo agora pertence a outra tarefa, etapa ou pasta.',
} as const;

/** Card de chat: pronto / acima do limite (Dropzone) / aguardando retorno. */
export function ReadyCard({ ctrl, ws, mode, refs, pasteHint, onMakePermanent, onShowDropzone, onConfigureLink }: { ctrl: Ctrl; ws: Workspace; mode: CardMode; refs: Refs; pasteHint: boolean; onMakePermanent: (p: PermanentProposal) => void; onShowDropzone: () => void; onConfigureLink?: () => void }) {
  const { state } = ctrl;
  const stage = ws.stage!;
  const pack = state.pack.data;
  const dz = state.dropzone;
  const chip = CHIP[mode];
  const overLimit = pack?.over_limit ?? false;
  // D-076: só se copia/grava um pacote que corresponda aos filtros ATUAIS; durante o recálculo tudo fica indisponível.
  const fresh = ctrl.packFresh;
  const canCopy = Boolean(pack?.text) && pack?.level !== null && fresh;
  const showXRay = (mode === 'ready' || mode === 'over_limit') && pack != null;
  const copiedPrompt = state.copied === 'prompt';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <ToolBadge tool={stage.tool} />
        {chip && <Badge tone={chip.tone}>{chip.text}</Badge>}
      </div>
      <p className="text-sm text-muted">{stage.label} · Etapa atual</p>

      <TokenMeter tokens={pack?.tokens ?? null} limit={pack?.limit ?? stage.token_limit} />
      {pack && pack.redactions > 0 && <p className="text-xs text-muted">{pack.redactions} trecho(s) com aparência de segredo foram mascarados.</p>}
      {pack && pack.level === null && <Notice tone="danger">Estimativa de tokens indisponível: a cópia está desabilitada até haver uma avaliação válida.</Notice>}

      {!fresh && <p role="status" className="text-xs font-medium text-info">Recalculando o pacote… a contagem acima é da configuração anterior.</p>}
      {showXRay && (
        <PackXRay
          pack={pack}
          filters={ctrl.filters}
          fresh={fresh}
          disabled={ctrl.contextBusy}
          profile={ctrl.profile ?? stage.context_profile}
          onToggleFile={(path, included) => ctrl.setExcluded(path, !included)}
          onDiffOff={ctrl.setDiffOff}
          onRestore={ctrl.clearFilters}
          onMakePermanent={onMakePermanent}
        />
      )}

      <ContextProfileSelect
        profiles={ws.profiles}
        value={ctrl.profile ?? stage.context_profile}
        defaultProfile={stage.context_profile}
        onChange={ctrl.setProfile}
      />

      {/* Acima do limite: Dropzone em destaque (2 gestos), cópia integral despriorizada */}
      {overLimit && mode !== 'awaiting' ? (
        <div className="flex flex-col gap-2">
          <Notice tone="warning" title="O pacote não cabe no limite desta etapa">
            Salve o pacote completo na Dropzone, anexe o arquivo no chat e cole só o prompt.
          </Notice>
          {dz.status === 'saved' || dz.status === 'copy_error' ? (
            <>
              <Notice tone="success" title="Pacote gravado">
                <span className="break-anywhere font-mono text-xs">{dz.result.path}</span>
                <span className="mt-1 block text-xs">Anexe este arquivo na conversa do {TOOL_LABEL[stage.tool]} e, em seguida, cole o prompt.</span>
                {/* secundária: não compete com "Copiar só o prompt" e não altera o estado de cópia */}
                <span className="mt-2 block"><Button onClick={onShowDropzone}>Mostrar na pasta</Button></span>
              </Notice>
              {dz.status === 'copy_error' && (
                <Notice tone="danger" title="Não foi possível copiar o prompt">
                  O arquivo continua gravado; não é preciso salvar de novo. Tente copiar de novo ou selecione o texto abaixo.
                </Notice>
              )}
              <Button ref={refs.copyPrompt} variant="primary" size="lg" block onClick={ctrl.copyPrompt}>
                Copiar só o prompt <span aria-hidden="true" className="opacity-80">Enter ↵</span>
              </Button>
              {dz.status === 'copy_error' && <ManualCopy text={dz.result.prompt} label="Prompt (selecione e copie)" />}
            </>
          ) : (
            <>
              {state.dzExternalChange && dz.status === 'idle' && (
                <Notice tone="warning" title="A Dropzone foi alterada">{DZ_REASON[state.dzInvalidReason ?? 'replaced']} O prompt anterior não vale mais; grave de novo para copiar um prompt atual.</Notice>
              )}
              {dz.status === 'save_error' && <Notice tone="danger" title="Falha ao gravar na Dropzone">{dz.message}</Notice>}
              {state.dzConfigChanged && dz.status === 'idle' && (
                <Notice tone="info" title="A configuração do pacote mudou">O arquivo gravado antes não corresponde à configuração atual. Grave de novo para gerar um arquivo e um prompt atuais.</Notice>
              )}
              <Button ref={refs.dropzone} variant="primary" size="lg" block loading={dz.status === 'saving'} disabled={!fresh} onClick={ctrl.saveDropzone}>
                {dz.status === 'save_error' ? 'Tentar salvar novamente' : dz.status === 'saving' ? 'Salvando…' : !fresh ? 'Preparando pacote…' : 'Salvar na Dropzone'}
              </Button>
            </>
          )}
          <Button ref={refs.copy} variant="ghost" onClick={ctrl.copyPack} disabled={!canCopy}>Copiar pacote completo mesmo assim</Button>
        </div>
      ) : mode === 'awaiting' ? (
        <div className="flex flex-col gap-3">
          <PasteZone tool={stage.tool} stageLabel={stage.label} hint={pasteHint} onManualSubmit={(t) => void ctrl.submit(t)} />
          <p className="text-xs text-muted">Copiado nesta sessão. Isso não comprova que o texto foi enviado ao chat.</p>
          <Button
            ref={copiedPrompt ? refs.copyPrompt : refs.copy}
            variant="secondary"
            block
            onClick={copiedPrompt ? ctrl.copyPrompt : ctrl.copyPack}
          >
            {copiedPrompt ? 'Copiar prompt novamente' : 'Copiar pacote novamente'}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button ref={refs.copy} variant="primary" size="lg" block disabled={!canCopy} onClick={ctrl.copyPack}>
            {fresh ? <>Copiar pacote <span aria-hidden="true" className="opacity-80">Enter ↵</span></> : 'Preparando pacote…'}
          </Button>
          <p className="text-xs text-muted">Cole na conversa do {TOOL_LABEL[stage.tool]} (uma conversa nova por etapa).</p>
          {/* Retorno recebido sem ter copiado aqui: colar vale também no estado "pronto" */}
          {mode === 'ready' && <p className="text-xs text-muted">Já tem o retorno? Cole-o aqui com Ctrl+V.</p>}
        </div>
      )}

      <ToolLink tool={stage.tool} url={ws.stage_tool_url} settingsPath={ws.settings_path} onConfigure={onConfigureLink} />

      {state.copyFailed && pack?.text && (
        <div className="flex flex-col gap-2">
          <Notice tone="danger" title="O navegador não permitiu copiar automaticamente" actions={<Button onClick={ctrl.dismissCopyFailed}>Entendi</Button>}>
            Selecione o texto abaixo e copie manualmente (Ctrl+C).
          </Notice>
          <ManualCopy text={pack.text} label="Pacote (selecione e copie)" />
        </div>
      )}
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="tabular">{pack ? `${pack.files.length} arquivos no perfil` : ''}</span>
        <button type="button" onClick={ctrl.refreshPack} className="min-h-11 rounded-md px-2 underline">Atualizar pacote</button>
      </div>
    </div>
  );
}
