import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import clsx from 'clsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getInbox, search, type SearchResult } from '../lib/admin-api';
import { useCan, useMe } from '../lib/auth';
import { setToken } from '../lib/session';
import { Button } from '../ui';
import { NAV, iconPath, navFor } from './nav';

export function Icon({
  name,
  className = 'h-[18px] w-[18px]',
}: {
  name: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
      dangerouslySetInnerHTML={{ __html: iconPath(name) }}
    />
  );
}

/** US-WEB-001 · Coque : menu latéral groupé (réductible en rail, S12), barre du haut, contenu. */
export function Shell() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const can = useCan();
  const me = useMe();
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: getInbox, refetchInterval: 60_000 });
  const [rail, setRail] = useState(() => {
    try {
      return localStorage.getItem('bazila.admin.rail') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('bazila.admin.rail', rail ? '1' : '0');
    } catch {
      /* préférence non conservée */
    }
  }, [rail]);
  const current = navFor(path);
  const visible = NAV.filter((n) => can(n.permission));
  const counts = inbox.data?.counts;
  // Mobile : menu en tiroir, refermé à chaque navigation.
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    if (!drawer) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = '';
    };
  }, [drawer]);

  return (
    <div className="flex min-h-screen">
      <aside
        className={clsx(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-surface transition-[width] md:flex',
          rail ? 'w-[76px]' : 'w-side',
        )}
        aria-label="Menu principal"
      >
        <SideNav
          items={visible}
          current={current?.path}
          counts={counts}
          rail={rail}
          toggle={
            <button
              type="button"
              onClick={() => setRail(!rail)}
              aria-label={rail ? 'Déplier le menu' : 'Réduire le menu'}
              className="grid h-9 w-9 place-items-center rounded-ctl border border-line text-ink-muted hover:text-action"
            >
              <Icon name="panel" />
            </button>
          }
        />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal aria-label="Menu">
          <button
            type="button"
            aria-label="Fermer le menu"
            className="absolute inset-0 bg-night/30"
            onClick={() => setDrawer(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[min(300px,85vw)] flex-col bg-surface shadow-pop">
            <SideNav
              items={visible}
              current={current?.path}
              counts={counts}
              rail={false}
              toggle={
                <button
                  type="button"
                  onClick={() => setDrawer(false)}
                  aria-label="Fermer le menu"
                  className="grid h-9 w-9 place-items-center rounded-ctl border border-line text-ink-muted hover:text-action"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-[18px] w-[18px]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    aria-hidden
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              }
            />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-surface px-4 md:h-[90px] md:gap-3 md:px-8">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Ouvrir le menu"
            aria-expanded={drawer}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-ctl border border-line text-ink-muted hover:text-action md:hidden"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[18px] w-[18px]"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold md:text-[16px]">
            <span className="hidden sm:inline">{current ? `${current.section} / ` : ''}</span>
            {current ? current.label : 'BAZILA'}
          </p>
          <SearchBox />
          <TodayButton />
          <Notifications alerts={inbox.data?.alerts ?? []} />
          <div className="ml-2 hidden text-table leading-4 lg:block">
            <p>{me.data?.firstName ?? me.data?.name ?? '…'}</p>
            <p className="text-ink-muted">{me.data?.roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setToken(null)}
            aria-label="Se déconnecter"
            title="Se déconnecter"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-ctl border border-line text-ink-muted hover:text-coral-ink"
          >
            <Icon name="out" />
          </button>
        </header>
        <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 px-4 py-6 md:gap-6 md:px-8 md:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function SideNav({
  items,
  current,
  counts,
  rail,
  toggle,
}: {
  items: typeof NAV;
  current: string | undefined;
  counts: Record<string, number> | undefined;
  rail: boolean;
  toggle: ReactNode;
}) {
  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2 px-5 md:h-[90px]">
        {!rail && (
          <Link to="/" className="flex-1 text-[16px] font-bold leading-5 text-action">
            BAZILA
            <br />
            CONTROL ROOM
          </Link>
        )}
        {toggle}
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {(['Pilotage', 'Configuration'] as const).map((g) => {
          const group = items.filter((n) => n.group === g);
          if (!group.length) return null;
          return (
            <div key={g} className="mb-3">
              {!rail && (
                <p className="mb-1 px-2 text-[10.5px] font-semibold uppercase tracking-wide">{g}</p>
              )}
              {group.map((n) => {
                const on = current === n.path;
                const count = n.count ? counts?.[n.count] : undefined;
                return (
                  <Link
                    key={n.path}
                    to={n.path}
                    title={rail ? n.label : undefined}
                    aria-current={on ? 'page' : undefined}
                    className={clsx(
                      'mb-0.5 flex h-11 items-center gap-3 rounded-ctl px-3 text-body font-medium',
                      on ? 'bg-action-soft text-action' : 'text-ink hover:bg-page',
                      rail && 'justify-center px-0',
                    )}
                  >
                    <Icon name={n.icon} />
                    {!rail && <span className="flex-1">{n.label}</span>}
                    {!rail && count ? (
                      <span className="min-w-[22px] rounded-full bg-amber px-1.5 text-center text-[11px] font-semibold text-amber-ink">
                        {count}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
      {!rail && <p className="px-5 pb-4 text-[11px] text-ink-faint">Version {__APP_VERSION__}</p>}
    </>
  );
}

function TodayButton() {
  const today = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return (
    <span
      title={today}
      className="hidden h-10 items-center rounded-ctl border border-line px-4 text-body xl:inline-flex"
    >
      Aujourd’hui
    </span>
  );
}

function Popover({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', click);
      document.removeEventListener('keydown', key);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className="absolute right-0 top-12 z-40 w-[min(380px,calc(100vw-2rem))] rounded-card border border-line bg-surface p-5 shadow-pop"
    >
      {children}
    </div>
  );
}

/** S12 · Notifications : actions prioritaires de l'équipe. */
function Notifications({ alerts }: { alerts: { kind: string; label: string; to: string }[] }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  return (
    <div className="relative">
      <Button onClick={() => setOpen(!open)} aria-expanded={open} className="relative">
        <Icon name="bell" />
        <span className="hidden md:inline">Notifications</span>
        {alerts.length > 0 && (
          <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-coral-ink" />
        )}
      </Button>
      <Popover open={open} onClose={() => setOpen(false)}>
        <h2 className="text-h2">Notifications</h2>
        {alerts.length === 0 ? (
          <p className="mt-3 text-body text-ink-muted">Rien n’attend de décision pour l’instant.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {alerts.map((a) => (
              <li key={a.kind}>
                <button
                  type="button"
                  className="w-full rounded-ctl px-2 py-2 text-left text-body hover:bg-page"
                  onClick={() => {
                    setOpen(false);
                    void navigate({ to: a.to.split('?')[0]! });
                  }}
                >
                  {a.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-2">
          {alerts[0] && (
            <Button
              variant="primary"
              className="flex-1"
              onClick={() => {
                setOpen(false);
                void navigate({ to: alerts[0]!.to.split('?')[0]! });
              }}
            >
              Voir les actions
            </Button>
          )}
          <Button className="flex-1" onClick={() => setOpen(false)}>
            Fermer
          </Button>
        </div>
      </Popover>
    </div>
  );
}

/** API-WEB-003 · Recherche globale, ⌘K / Ctrl+K. */
function SearchBox() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const r = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => search(debounced),
    enabled: debounced.length >= 2,
  });
  const go = (to: string, searchParams?: Record<string, string>) => {
    setOpen(false);
    setQ('');
    void navigate({ to, ...(searchParams ? { search: searchParams } : {}) });
  };
  const res: SearchResult | undefined = r.data;
  const empty =
    res && !res.users.length && !res.orders.length && !res.kyc.length && !res.disputes.length;
  return (
    <div className="relative hidden w-[300px] md:block">
      <label className="flex h-10 items-center gap-2 rounded-ctl border border-line bg-surface px-3 text-ink-faint focus-within:border-action">
        <Icon name="search" className="h-4 w-4" />
        <span className="sr-only">Rechercher dans BAZILA</span>
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Rechercher dans BAZILA"
          className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-faint"
        />
        <kbd className="rounded border border-line px-1.5 text-[11px] text-ink-muted">⌘K</kbd>
      </label>
      <Popover open={open && debounced.length >= 2} onClose={() => setOpen(false)}>
        {r.isLoading && <p className="text-table text-ink-muted">Recherche…</p>}
        {empty && <p className="text-table text-ink-muted">Aucun résultat pour « {debounced} ».</p>}
        {res && (
          <div className="flex flex-col gap-3 text-body">
            <Group
              title="Utilisateurs"
              items={res.users.map((u) => ({
                key: u.id,
                label: u.name,
                hint: u.phone,
                onClick: () => go('/utilisateurs', { id: u.id }),
              }))}
            />
            <Group
              title="Dossiers KYC"
              items={res.kyc.map((k) => ({
                key: k.userId,
                label: k.name,
                hint: k.reference,
                onClick: () => go('/kyc', { dossier: k.userId }),
              }))}
            />
            <Group
              title="Commandes"
              items={res.orders.map((o) => ({
                key: o.id,
                label: `#${o.reference}`,
                hint: o.status,
                onClick: () => go('/transactions'),
              }))}
            />
            <Group
              title="Litiges"
              items={res.disputes.map((d) => ({
                key: d.id,
                label: d.reference,
                hint: '',
                onClick: () => go('/litiges', { id: d.id }),
              }))}
            />
          </div>
        )}
      </Popover>
    </div>
  );
}
function Group({
  title,
  items,
}: {
  title: string;
  items: { key: string; label: string; hint: string; onClick: () => void }[];
}) {
  if (!items.length) return null;
  return (
    <div>
      <p className="mb-1 text-eyebrow uppercase text-ink-muted">{title}</p>
      {items.map((i) => (
        <button
          key={i.key}
          type="button"
          onClick={i.onClick}
          className="flex w-full justify-between gap-3 rounded-ctl px-2 py-1.5 text-left hover:bg-page"
        >
          <span className="truncate">{i.label}</span>
          <span className="shrink-0 text-table text-ink-muted">{i.hint}</span>
        </button>
      ))}
    </div>
  );
}
