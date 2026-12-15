import { useId, type ComponentProps, type ReactNode, type SelectHTMLAttributes } from 'react';
import { TOOL_LABEL, type Tool } from '../../api/types';

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-sm border border-control bg-raised px-1.5 py-0.5 font-mono text-xs text-muted">{children}</kbd>;
}

const TONE = {
  neutral: 'bg-raised text-fg',
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  info: 'bg-info-bg text-info',
} as const;
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>{children}</span>;
}

const TOOL_INITIAL: Record<Tool, string> = { gemini: 'G', chatgpt: 'C', 'claude-web': 'W', 'claude-code': '>_', outro: '?' };

/** Cor de ferramenta só no ícone/label/borda — nunca na superfície inteira (D-031). */
export function ToolBadge({ tool, size = 'md' }: { tool: Tool; size?: 'sm' | 'md' }) {
  const token = tool;
  return (
    <span className="inline-flex items-center gap-2" data-tool={tool}>
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center rounded-md font-bold ${size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-9 w-9 text-sm'}`}
        style={{ color: `var(--tool-${token})`, background: `var(--tool-${token}-bg)`, border: `1px solid var(--tool-${token})` }}
      >
        {TOOL_INITIAL[tool]}
      </span>
      <span className={`font-semibold ${size === 'sm' ? 'text-xs' : 'text-base'}`} style={{ color: `var(--tool-${token})` }}>
        {TOOL_LABEL[tool]}
      </span>
    </span>
  );
}

export function Field({
  label, hint, error, children,
}: { label: string; hint?: string; error?: string | null; children: (p: { id: string; describedBy?: string; invalid: boolean }) => ReactNode }) {
  const id = useId();
  const hid = hint ? `${id}-h` : undefined;
  const eid = error ? `${id}-e` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, describedBy: [hid, eid].filter(Boolean).join(' ') || undefined, invalid: Boolean(error) })}
      {hint && <p id={hid} className="text-xs text-muted">{hint}</p>}
      {error && <p id={eid} role="alert" className="text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

const CONTROL = 'min-h-11 w-full rounded-md border bg-surface px-3 text-sm text-fg placeholder:text-muted';
export function TextInput({ invalid, className = '', ...rest }: ComponentProps<'input'> & { invalid?: boolean }) {
  return <input className={`${CONTROL} ${invalid ? 'border-danger' : 'border-control'} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
}
export function TextArea({ invalid, className = '', ...rest }: ComponentProps<'textarea'> & { invalid?: boolean }) {
  return <textarea className={`${CONTROL} min-h-[5.5rem] resize-y py-2 ${invalid ? 'border-danger' : 'border-control'} ${className}`} aria-invalid={invalid || undefined} {...rest} />;
}
export function Select({ invalid, className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select className={`${CONTROL} ${invalid ? 'border-danger' : 'border-control'} ${className}`} aria-invalid={invalid || undefined} {...rest}>
      {children}
    </select>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-control bg-surface p-6 text-center">
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Mensagem acionável persistente (não depende de toast). */
export function Notice({ tone = 'info', title, children, actions }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: string; children?: ReactNode; actions?: ReactNode }) {
  const t = { info: 'bg-info-bg text-info', warning: 'bg-warning-bg text-warning', danger: 'bg-danger-bg text-danger', success: 'bg-success-bg text-success' }[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-md p-3 text-sm ${t}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
      {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
