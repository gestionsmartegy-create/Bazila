import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  icon: ReactNode;
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  onClick?: () => void;
  tone?: 'default' | 'danger';
}

/** Ligne de 64 px : icône, titre, sous-titre, action à droite. */
export function ListRow({ icon, title, subtitle, right, onClick, tone = 'default' }: Props) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex min-h-listitem w-full items-center gap-3 px-4 py-2 text-left ${onClick ? 'active:bg-black/5' : ''}`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-pill text-xl ${tone === 'danger' ? 'bg-destructive-soft' : 'bg-bg'}`}
        aria-hidden
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-body font-semibold ${tone === 'danger' ? 'text-destructive' : ''}`}
        >
          {title}
        </span>
        {subtitle ? (
          <span className="block truncate text-caption text-ink-secondary">{subtitle}</span>
        ) : null}
      </span>
      {right ??
        (onClick ? (
          <span className="text-ink-secondary" aria-hidden>
            <ChevronRight size={18} strokeWidth={1.75} />
          </span>
        ) : null)}
    </Tag>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 px-1 text-caption font-bold uppercase tracking-wide text-ink-secondary">
        {title}
      </h2>
      <div className="divide-y divide-black/5 overflow-hidden rounded-card bg-surface shadow-card">
        {children}
      </div>
    </section>
  );
}
