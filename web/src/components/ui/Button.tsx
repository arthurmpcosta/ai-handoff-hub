import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'lg';
  block?: boolean;
  loading?: boolean;
}

const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary border border-transparent hover:brightness-110 disabled:opacity-50',
  secondary: 'bg-surface text-fg border border-control hover:bg-raised disabled:opacity-50',
  ghost: 'bg-transparent text-primary border border-transparent hover:bg-raised disabled:opacity-50',
  danger: 'bg-danger text-on-primary border border-transparent hover:brightness-110 disabled:opacity-50',
};

/** Alvo >= 44px (48px no CTA dominante). */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'secondary', size = 'md', block, loading, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 font-medium transition-colors duration-150 ${
        size === 'lg' ? 'min-h-12 text-base' : 'min-h-11 text-sm'
      } ${block ? 'w-full' : ''} ${VARIANT[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
});

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }>(
  function IconButton({ label, children, className = '', type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        title={label}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-transparent text-fg hover:bg-raised disabled:opacity-40 ${className}`}
        {...rest}
      >
        {children}
      </button>
    );
  },
);
