import { Button } from '../../components/ui/Button';
import { TOOL_LABEL, type Tool } from '../../api/types';

/** Só https: é renderizado como link (D-161); qualquer outra coisa vira "sem URL". */
export function safeHttps(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Âncora secundária "Abrir chat da etapa" (D-153/D-161). Link simples: não copia, não toca no clipboard, sem endpoint.
 * Sem URL, orientação discreta sobre o settings.json (sem editor de configurações).
 */
export function ToolLink({ tool, url, settingsPath, onConfigure }: { tool: Tool; url?: string | null; settingsPath?: string; onConfigure?: () => void }) {
  if (tool === 'claude-code') return null;
  const href = safeHttps(url);
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center self-start rounded-md px-2 text-sm underline">
        Abrir chat da etapa <span className="sr-only">({TOOL_LABEL[tool]}, abre em nova aba)</span><span aria-hidden="true">&nbsp;↗</span>
      </a>
    );
  }
  if (onConfigure) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted">Configure o link deste chat nas Configurações globais.</p>
        <Button variant="ghost" onClick={onConfigure}>Configurar link</Button>
      </div>
    );
  }
  return (
    <p className="text-xs text-muted">
      Dica: defina <code>tool_urls</code> em <span className="break-anywhere font-mono">{settingsPath ?? 'settings.json'}</span> para abrir o chat do {TOOL_LABEL[tool]} daqui.
    </p>
  );
}
