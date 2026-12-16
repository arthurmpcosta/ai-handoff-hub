import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { TOOL_LABEL, type ProjectListItem, type SettingsDoc } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Field, Notice, TextInput } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';
import { copyText } from '../../lib/clipboard';
import { LINK_TOOLS, parseScope, scopeKey, type Errors, type Scope, type SettingsDraft } from './draft';
import { usePermission, type PermState } from './usePermission';

type Set = (fn: (d: SettingsDraft) => SettingsDraft) => void;
interface P { draft: SettingsDraft; set: Set; errors: Errors; disabled: boolean }

export function GeneralSettings({ draft, set, errors, disabled, doc }: P & { doc: SettingsDoc }) {
  const toast = useToast();
  const custom = draft.editorMode === 'custom';
  const setArg = (i: number, v: string) => set((d) => ({ ...d, editorArgs: d.editorArgs.map((a, j) => (j === i ? v : a)) }));
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="mb-1 text-sm font-semibold">Editor de código</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="editor-mode" checked={!custom} onChange={() => set((d) => ({ ...d, editorMode: 'auto' }))} /> Detectar VS Code automaticamente</label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="editor-mode" checked={custom} onChange={() => set((d) => ({ ...d, editorMode: 'custom', editorArgs: d.editorArgs.length ? d.editorArgs : [''] }))} /> Usar editor personalizado</label>
        {!custom && <p className="text-xs text-muted">Usa a detecção de editor disponível neste sistema.</p>}
      </fieldset>
      {custom && (
        <div className="flex flex-col gap-3">
          <Field label="Executável" error={errors.fields['editor:0']}>
            {(f) => <TextInput id={f.id} aria-describedby={f.describedBy} invalid={f.invalid} disabled={disabled} value={draft.editorArgs[0] ?? ''} onChange={(e) => setArg(0, e.target.value)} placeholder="C:\Aplicativos\Editor.exe" />}
          </Field>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Argumentos</p>
            {draft.editorArgs.slice(1).map((a, k) => {
              const i = k + 1;
              return (
                <div key={i} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Field label={`Argumento ${i}`} error={errors.fields[`editor:${i}`]}>
                      {(f) => <TextInput id={f.id} aria-describedby={f.describedBy} invalid={f.invalid} disabled={disabled} value={a} onChange={(e) => setArg(i, e.target.value)} />}
                    </Field>
                  </div>
                  <Button className="mt-6" disabled={disabled} aria-label={`Remover argumento ${i}`} onClick={() => set((d) => ({ ...d, editorArgs: d.editorArgs.filter((_, j) => j !== i) }))}>Remover</Button>
                </div>
              );
            })}
            <Button disabled={disabled} onClick={() => set((d) => ({ ...d, editorArgs: [...d.editorArgs, ''] }))}>+ Adicionar argumento</Button>
            <p className="text-xs text-muted">Cada argumento é independente: nada é dividido por espaços nem recebe aspas. Não há execução de shell.</p>
          </div>
        </div>
      )}
      <section className="flex flex-col gap-1 border-t border-line pt-3">
        <h3 className="text-sm font-semibold">Arquivo de configurações</h3>
        <p className="break-all font-mono text-xs">{doc.path}</p>
        <p className="text-xs text-muted">As configurações são locais e ficam fora do repositório. Para editar o arquivo: <code>aihub settings edit</code>.</p>
        <Button className="self-start" onClick={() => void copyText(doc.path).then((ok) => toast(ok ? 'Caminho copiado' : 'Não foi possível copiar o caminho', 'info'))}>Copiar caminho</Button>
      </section>
    </div>
  );
}

export function ToolUrlsSettings({ draft, set, errors, disabled, doc, scope, onScope, currentSlug }: P & { doc: SettingsDoc; scope: Scope; onScope: (s: Scope) => void; currentSlug: string | null }) {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  useEffect(() => { api.projects().then((r) => setProjects(r.projects)).catch(() => {}); }, []);
  const slugs = [...new globalThis.Set<string>([...projects.map((p) => p.slug), ...(currentSlug ? [currentSlug] : []), ...Object.keys(draft.projects)])];
  const nameOf = (slug: string) => projects.find((p) => p.slug === slug)?.name ?? slug;
  const isProject = scope.kind === 'project';
  const slug = isProject ? scope.slug : '';
  const map = isProject ? (draft.projects[slug] ?? {}) : draft.global;
  const setUrl = (tool: string, v: string) => set((d) => (isProject ? { ...d, projects: { ...d.projects, [slug]: { ...(d.projects[slug] ?? {}), [tool]: v } } } : { ...d, global: { ...d.global, [tool]: v } }));
  const removeOverride = (tool: string) => set((d) => { const m = { ...(d.projects[slug] ?? {}) }; delete m[tool]; return { ...d, projects: { ...d.projects, [slug]: m } }; });
  return (
    <div className="flex flex-col gap-4">
      {doc.warnings.some((w) => w.startsWith('tool_urls') || w.startsWith('"tool_urls')) && (
        <Notice tone="warning" title="Entradas inválidas no arquivo">
          <ul className="list-disc pl-4">{doc.warnings.filter((w) => w.includes('tool_urls')).map((w) => <li key={w}>{w}</li>)}</ul>
          <p className="mt-1">Elas não são exibidas aqui e serão removidas se você salvar os links. Para preservá-las, corrija-as pelo arquivo (<code>aihub settings edit</code>).</p>
        </Notice>
      )}
      <Field label="Escopo">
        {(f) => (
          <select id={f.id} disabled={disabled} className="min-h-11 w-full rounded-md border border-control bg-surface px-3 text-sm" value={scopeKey(scope)} onChange={(e) => onScope(parseScope(e.target.value))}>
            <option value="g">Padrão global</option>
            {slugs.map((s) => <option key={s} value={`p:${s}`}>Projeto: {nameOf(s)}</option>)}
          </select>
        )}
      </Field>
      {LINK_TOOLS.map((tool) => {
        const own = map[tool] ?? '';
        const inherited = draft.global[tool] ?? '';
        const err = errors.fields[isProject ? `url:p:${slug}:${tool}` : `url:g:${tool}`];
        let status: string;
        if (own.trim()) status = isProject ? 'Usando link específico do projeto.' : 'Link global definido.';
        else if (isProject && inherited.trim()) status = 'Herdando o padrão global.';
        else status = 'Sem link configurado.';
        return (
          <div key={tool} className="flex flex-col gap-1">
            <Field label={TOOL_LABEL[tool]} hint={status} error={err}>
              {(f) => <TextInput id={f.id} aria-describedby={f.describedBy} invalid={f.invalid} disabled={disabled} type="url" inputMode="url" placeholder="https://…" value={own} onChange={(e) => setUrl(tool, e.target.value)} />}
            </Field>
            {isProject && own.trim() && (
              <div>
                <Button variant="ghost" disabled={disabled} onClick={() => removeOverride(tool)}>Remover configuração específica</Button>
                <p className="text-xs text-muted">Este projeto voltará a utilizar o link global, se houver.</p>
              </div>
            )}
          </div>
        );
      })}
      <p className="text-xs text-muted">Campo vazio remove o link ao salvar. A resolução usada no Workspace vem do servidor; a herança acima é só informativa.</p>
    </div>
  );
}

const PERM_TEXT: Record<PermState, string> = {
  default: 'Permissão não solicitada.',
  granted: 'Notificações permitidas. Para alterar, use as permissões do site no navegador.',
  denied: 'Notificações bloqueadas pelo navegador. Altere nas permissões do site.',
  unsupported: 'Notificações indisponíveis neste navegador.',
  requesting: 'Aguardando decisão do navegador…',
  error: 'Não foi possível solicitar permissão. Tente novamente.',
};

export function NotificationSettings({ draft, set, disabled }: P) {
  const perm = usePermission();
  const can = perm.state === 'default' || perm.state === 'error';
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Notificações do navegador</h3>
        <p className="text-sm" role="status">Permissão: {PERM_TEXT[perm.state]}</p>
        {can && <Button className="self-start" variant="primary" onClick={perm.request}>Permitir notificações</Button>}
        <p className="text-xs text-muted">Descartar alterações deste painel não revoga uma permissão já concedida.</p>
      </section>
      <fieldset className="flex flex-col gap-1" disabled={disabled}>
        <legend className="mb-1 text-sm font-semibold">Eventos</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.notifications.external_ingest} onChange={(e) => set((d) => ({ ...d, notifications: { ...d.notifications, external_ingest: e.target.checked } }))} /> Handoff ingerido externamente</label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.notifications.inbox_ready} onChange={(e) => set((d) => ({ ...d, notifications: { ...d.notifications, inbox_ready: e.target.checked } }))} /> Novo handoff válido na Inbox</label>
        <p className="text-xs text-muted">As notificações exigem uma aba aberta do Hub e permissão deste navegador. As preferências valem mesmo sem a permissão concedida.</p>
      </fieldset>
    </div>
  );
}

export function WebIntegrationSettings({ draft, set, disabled, doc }: P & { doc: SettingsDoc }) {
  const pending = draft.webEnabled !== doc.web_integration.enabled;
  const status = pending ? 'Alteração pendente: só vale depois de salvar.' : doc.web_integration.enabled ? 'Recebimento habilitado nas configurações salvas.' : 'Recebimento desabilitado.';
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Integração web</h3>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={draft.webEnabled} onChange={(e) => set((d) => ({ ...d, webEnabled: e.target.checked }))} /> Permitir envio de handoffs pela extensão</label>
      <p className="text-xs text-muted" role="status">{status}</p>
      <p className="text-xs text-muted">A extensão lê o texto da página ativa somente quando você a aciona. Os handoffs são enviados para a Inbox local e precisam ser ingeridos por você. O toggle habilita a rota de recebimento; não instala a extensão nem concede permissão de leitura de páginas.</p>
      <details className="rounded-md border border-line p-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-2">Ver instruções de instalação</summary>
        <ol className="list-decimal pl-5 text-xs">
          <li>Abra as extensões do Chrome ou Edge.</li>
          <li>Ative o modo de desenvolvedor.</li>
          <li>Carregue a pasta <code>extension/</code>.</li>
          <li>Configure a porta local, se necessário.</li>
        </ol>
      </details>
    </div>
  );
}
