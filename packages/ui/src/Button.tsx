import { clsx } from 'clsx';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'destructive' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** Icône obligatoire sur les actions principales (principe « icône + texte »). */
  icon?: ReactNode;
  loading?: boolean;
}

const styles: Record<Variant, string> = {
  primary: 'bg-primary text-white active:bg-primary-dark disabled:bg-primary-muted',
  secondary: 'bg-surface text-ink border border-black/10 active:bg-bg',
  destructive: 'bg-destructive-soft text-destructive active:bg-destructive/20',
  ghost: 'bg-transparent text-primary active:bg-primary-soft',
};

/** CTA de 56 px, rayon 16 px, feedback immédiat au tap. Un seul `primary` par écran. */
export function Button({
  variant = 'primary',
  icon,
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'inline-flex min-h-cta w-full items-center justify-center gap-2 rounded-button px-5 text-body font-bold transition-colors',
        'disabled:cursor-not-allowed select-none touch-manipulation',
        styles[variant],
        className,
      )}
      {...rest}
    >
      {icon ? (
        <span aria-hidden className="text-[20px] leading-none">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </button>
  );
}
