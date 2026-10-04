import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminTabBar } from '../components/AdminTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import {
  getFranchiseRequests,
  relativeDay,
  ROLE_ICON,
  ROLE_LABEL,
  searchUsers,
} from '../lib/admin-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-ADM-005 · Recherche d'utilisateurs (nom, téléphone), filtre rôle, demandes franchisé en attente. */
export function AdminUsersScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { role?: string };
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [role, setRole] = useState<string>(search.role ?? '');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const users = useQuery({
    queryKey: ['admin', 'users', debounced, role],
    queryFn: () => searchUsers(debounced, role || undefined),
  });
  const franchise = useQuery({
    queryKey: ['admin', 'franchise-requests'],
    queryFn: () => getFranchiseRequests('pending'),
    staleTime: 0,
  });
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('ausers.title')} onBack={() => void navigate({ to: '/home' })} />
      <label className="mt-3 flex h-12 items-center gap-2 rounded-card bg-surface px-4 shadow-card">
        <span aria-hidden>🔍</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('ausers.searchPlaceholder')}
          aria-label={t('ausers.search')}
          className="min-w-0 flex-1 bg-transparent text-body outline-none"
        />
      </label>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t('ausers.role')}>
        {['', 'producteur', 'acheteur', 'franchise', 'agent', 'admin'].map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={role === r}
            onClick={() => setRole(r)}
            className={`rounded-pill px-3 py-1.5 text-caption font-semibold ${role === r ? 'bg-ink text-white' : 'bg-surface text-ink shadow-card'}`}
          >
            {r ? ROLE_LABEL[r] : t('ausers.all')}
          </button>
        ))}
      </div>

      {franchise.data?.length ? (
        <section className="mt-4 rounded-card bg-gold-soft p-4">
          <h2 className="text-body font-bold">
            🏪 {t('ausers.franchiseRequests', { n: franchise.data.length })}
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {franchise.data.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-card bg-surface px-3 py-2 text-left"
                  onClick={() =>
                    void navigate({ to: '/admin/users/$id', params: { id: f.user.id } })
                  }
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{f.user.name}</span>
                    <span className="block truncate text-caption text-ink-secondary">
                      {f.message || t('ausers.noMessage')} · {relativeDay(f.createdAt)}
                    </span>
                  </span>
                  <span aria-hidden>›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="mt-4 text-caption text-ink-secondary">
        {users.data
          ? t('ausers.count', { n: users.data.items.length, total: users.data.total })
          : ''}
      </p>
      <ul className="mt-2 flex flex-col gap-cardgap pb-4">
        {(users.data?.items ?? []).map((u) => (
          <li key={u.id}>
            <button
              type="button"
              onClick={() => void navigate({ to: '/admin/users/$id', params: { id: u.id } })}
              className={`flex w-full items-center gap-3 rounded-card bg-surface px-3 py-3 text-left shadow-card ${u.isSuspended ? 'opacity-60' : ''}`}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-bg text-xl"
                aria-hidden
              >
                {ROLE_ICON[u.roles.find((r) => r !== 'acheteur') ?? u.roles[0] ?? 'acheteur']}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-body font-semibold">
                  <span className="truncate">{u.name}</span>
                  {u.isSuspended ? (
                    <span className="rounded-pill bg-destructive-soft px-2 py-0.5 text-[10px] font-bold text-destructive">
                      {t('ausers.suspended')}
                    </span>
                  ) : null}
                  {u.kycStatus === 'approved' ? <span className="text-primary">✓</span> : null}
                </span>
                <span className="block text-caption text-ink-secondary">
                  {u.phone} · {u.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')}
                </span>
              </span>
              <span className="text-ink-secondary" aria-hidden>
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      <AdminTabBar />
    </main>
  );
}
