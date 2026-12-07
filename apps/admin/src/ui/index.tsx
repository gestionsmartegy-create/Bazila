import clsx from 'clsx';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { initials } from '../lib/format';

// ---------- Boutons (Figma : 44 px, rayon 8, bordure grise ou vert plein)

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'light';
  size?: 'md' | 'sm';
};
export function Button({ variant = 'secondary', size = 'md', className, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-ctl font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'h-10 px-4 text-body' : 'h-8 px-3 text-table',
        variant === 'primary' && 'bg-action text-white hover:bg-action-dark',
        variant === 'secondary' && 'border border-line bg-surface text-ink hover:bg-line-soft',
        variant === 'danger' &&
          'border border-coral-ink/30 bg-surface text-coral-ink hover:bg-coral',
        variant === 'ghost' && 'text-action hover:underline',
        variant === 'light' && 'bg-white text-action hover:bg-action-soft',
        className,
      )}
    />
  );
}

// ---------- Mise en page de rubrique (eyebrow « A03 · CONFORMITÉ », titre, sous-titre)

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="min-w-0 flex-1 basis-[280px]">
        {/* Le code Figma (A01…) reste dans le code : l'eyebrow n'est plus affiché, le fil d'Ariane suffit */}
        <h1 data-eyebrow={eyebrow} className="text-[24px] font-medium leading-[30px] md:text-title">
          {title}
        </h1>
        <p className="mt-2 text-[15px] text-ink-muted">{subtitle.replace(/\.$/, '')}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={clsx('rounded-card border border-line bg-surface shadow-card', className)}>
      {children}
    </section>
  );
}
export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-5 pt-5">
      <h2 className="flex-1 text-h2">{children}</h2>
      {action}
    </div>
  );
}

// ---------- Bandeau coloré (lavande, ambre, corail, menthe, vert)

const TONE_DOT = {
  lavender: null,
  amber: 'bg-flag-yellow ring-1 ring-black/10',
  coral: 'bg-flag-red',
  mint: 'bg-flag-green',
  green: null,
  night: null,
  forest: null,
  plum: null,
} as const;
export type Tone = keyof typeof TONE_DOT;
/** Encadré d'information : surface calme ; un point aux couleurs du drapeau quand il signale un état. */
export function Banner({
  tone,
  title,
  children,
  action,
  eyebrow,
}: {
  tone: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  eyebrow?: string;
}) {
  const dot = TONE_DOT[tone];
  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card">
      {eyebrow && <p className="mb-1 text-[12px] text-ink-faint">{eyebrow}</p>}
      <h2 className="flex items-center gap-2 text-[16px] font-medium leading-6">
        {dot && <span aria-hidden className={clsx('size-2 shrink-0 rounded-full', dot)} />}
        {title.replace(/\.$/, '')}
      </h2>
      {children && <div className="mt-2 text-body text-ink-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </section>
  );
}

// ---------- Pastilles d'état (risque, état, priorité)

const DOT = {
  green: 'bg-flag-green',
  amber: 'bg-flag-yellow ring-1 ring-black/15',
  coral: 'bg-flag-red',
  lavender: 'bg-ink-faint',
  grey: 'bg-line',
} as const;
export type BadgeTone = keyof typeof DOT;
/** État : un point aux couleurs du drapeau (vert, jaune, rouge) et le libellé. */
export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink">
      <span aria-hidden className={clsx('size-2 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </span>
  );
}

// ---------- Indicateur (KPI) : chiffre coloré, libellé, précision

const KPI_INK = {
  green: 'text-ink-muted',
  lavender: 'text-ink-muted',
  amber: 'text-ink-muted',
  coral: 'text-coral-ink',
  ink: 'text-ink-muted',
} as const;
export function Kpi({
  value,
  label,
  hint,
  tone = 'green',
  onClick,
}: {
  value: ReactNode;
  label: string;
  hint?: ReactNode;
  tone?: keyof typeof KPI_INK;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={clsx(
        'flex min-w-0 flex-col items-start rounded-card border border-line bg-surface p-5 text-left shadow-card',
        onClick && 'transition hover:border-action',
      )}
    >
      <span className="text-table text-ink-muted">{label}</span>
      <span className="mt-2 text-[28px] font-medium leading-8 tabular-nums text-ink">{value}</span>
      {hint && <span className={clsx('mt-3 text-[12px]', KPI_INK[tone])}>{hint}</span>}
    </Tag>
  );
}

// ---------- Onglets (Figma : boutons bordés côte à côte, actif en vert léger)

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string; count?: number | undefined }[];
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0"
    >
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={clsx(
            'h-9 shrink-0 whitespace-nowrap rounded-ctl border px-4 text-body transition-colors md:min-w-[128px]',
            value === it.value
              ? 'border-ink/20 bg-surface font-medium text-ink shadow-card'
              : 'border-transparent bg-line-soft text-ink-muted hover:text-ink',
          )}
        >
          {it.label}
          {it.count !== undefined && (
            <span className="ml-2 font-mono text-[12px] tabular-nums text-ink-faint">
              {it.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// ---------- Champs

export function SearchField({
  label,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-w-[min(260px,100%)] flex-1 flex-col gap-2 text-body">
      <span>{label}</span>
      <input
        id={id}
        type="search"
        {...rest}
        className="h-10 rounded-ctl border border-line bg-surface px-3 text-body outline-none placeholder:text-ink-faint focus:border-action"
      />
    </label>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex flex-col gap-2 text-body">
      <span>{label}</span>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 rounded-ctl border border-line bg-surface px-3 text-body outline-none focus:border-action"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Interrupteur accessible : le libellé dit ce que fait le clic (« Désactiver… » quand actif). */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${checked ? 'Désactiver' : 'Activer'} : ${label}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-action' : 'bg-line',
      )}
    >
      <span
        className={clsx(
          'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-150',
          checked ? 'left-[22px]' : 'left-0.5',
        )}
      />
    </button>
  );
}

/** Initiales sur fond neutre (le ton est accepté pour compatibilité, sans effet). */
export function Avatar({ name }: { name: string; tone?: BadgeTone }) {
  return (
    <span
      aria-hidden
      className={clsx(
        'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-line-soft text-[12px] font-medium text-ink-muted',
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-5 py-10 text-center">
      <p className="text-body font-medium">{title}</p>
      {children && <p className="mt-1 text-table text-ink-muted">{children}</p>}
    </div>
  );
}
export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <p role="status" className="px-5 py-10 text-center text-table text-ink-muted">
      {label}
    </p>
  );
}
export function ErrorNote({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : 'erreur';
  return (
    <p role="alert" className="rounded-ctl bg-coral px-4 py-3 text-table text-coral-ink">
      Le chargement a échoué ({msg}). Réessayez dans un instant.
    </p>
  );
}

// ---------- Tableaux (défilement horizontal local sous 1180 px)

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table className="w-full min-w-[760px] border-collapse text-table">
        <thead>
          <tr className="bg-page text-left text-ink-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2.5 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:border-t [&_td]:border-line-soft [&_td]:px-3 [&_td]:py-3 [&_td]:align-top">
          {children}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Modale centrée (A04, A06, A08, A11) : focus piégé, Échap, retour du focus

export function Modal({
  title,
  eyebrow,
  onClose,
  children,
  footer,
  width = 'max-w-3xl',
}: {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current!;
    const focusables = () =>
      [...box.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')].filter(
        (e) => !e.hasAttribute('disabled'),
      );
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f[f.length - 1]!.focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0]!.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      before?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-night/30 p-4"
      onMouseDown={onClose}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx(
          'flex max-h-[calc(100vh-2rem)] w-full flex-col rounded-card bg-surface shadow-pop',
          width,
        )}
      >
        <div className="flex items-start gap-4 px-6 pt-6">
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="text-[12px] text-ink-faint">{eyebrow}</p>}
            <h2 id={titleId} className="mt-1 text-[22px] font-medium leading-7">
              {title}
            </h2>
          </div>
          <Button onClick={onClose} className="w-32">
            Fermer
          </Button>
        </div>
        <div className="mt-4 overflow-y-auto px-6 pb-2">{children}</div>
        {footer && <div className="flex flex-wrap gap-3 px-6 pb-6 pt-4">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Messages de confirmation

const ToastCtx = createContext<(msg: string, kind?: 'ok' | 'err') => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: 'ok' | 'err'; id: number } | null>(null);
  const show = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setT({ msg, kind, id: Date.now() });
  }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT(null), t.kind === 'err' ? 5000 : 3000);
    return () => clearTimeout(h);
  }, [t]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2"
      >
        {t && (
          <p
            key={t.id}
            className={clsx(
              'rounded-ctl px-4 py-3 text-body font-medium text-white shadow-pop',
              t.kind === 'ok' ? 'bg-night' : 'bg-coral-ink',
            )}
          >
            {t.msg}
          </p>
        )}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
