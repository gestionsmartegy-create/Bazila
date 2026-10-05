import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AdminTabBar } from '../components/AdminTabBar.js';
import { BellButton } from '../components/BellButton.js';
import { getAdminDashboard, relativeDay, ROLE_ICON, ROLE_LABEL } from '../lib/admin-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getAccessToken } from '../lib/session.js';
import { getMe } from '../lib/users-api.js';

/** US-ADM-001 · Tableau de bord KPI + validations en attente + raccourcis. */
export function AdminDashboard() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: Boolean(getAccessToken()) });
  const q = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: getAdminDashboard,
    staleTime: 0,
    refetchInterval: 5 * 60_000,
  });
  const d = q.data;
  const tiles = [
    {
      icon: '👨🏾‍🌾',
      n: d?.counts.producers ?? 0,
      label: t('adash.producers'),
      sub: t('adash.newMonth', { n: d?.counts.producersNewMonth ?? 0 }),
      cls: 'bg-primary-soft',
      subCls: 'text-primary-dark',
      to: '/admin/users?role=producteur',
    },
    {
      icon: '💰',
      n: d?.counts.transactions ?? 0,
      label: t('adash.transactions'),
      sub:
        d?.transactionsChangePct === null || d?.transactionsChangePct === undefined
          ? t('adash.thisMonth')
          : `${d.transactionsChangePct >= 0 ? '+' : ''}${d.transactionsChangePct}% ${t('adash.vsPrev')}`,
      cls: 'bg-gold-soft',
      subCls: 'text-gold',
      to: '/admin/reports',
    },
    {
      icon: '🏪',
      n: d?.counts.kiosks ?? 0,
      label: t('adash.kiosks'),
      sub: t('adash.franchisePending', { n: d?.counts.pendingFranchise ?? 0 }),
      cls: 'bg-info-soft',
      subCls: 'text-info',
      to: '/admin/users?role=franchise',
    },
    {
      icon: '⚠️',
      n: d?.counts.disputes ?? 0,
      label: t('adash.disputes'),
      sub: t('adash.resolvedMonth', { n: d?.disputesResolvedMonth ?? 0 }),
      cls: 'bg-destructive-soft',
      subCls: 'text-destructive',
      to: '/admin/disputes',
    },
  ];
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <header className="mt-3 flex items-start justify-between">
        <div>
          <p className="text-caption text-ink-secondary">{t('adash.kicker')}</p>
          <h1 className="text-title1">BAZILA MARKET</h1>
        </div>
        <div className="flex gap-2">
          <BellButton />
          <button
            type="button"
            aria-label={t('tabs.profile')}
            onClick={() => void navigate({ to: '/profile' })}
            className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-ink text-body font-bold text-white"
          >
            {(me.data?.firstName ?? 'A').charAt(0).toUpperCase()}
          </button>
        </div>
      </header>

      <section className="mt-4 flex items-stretch gap-3 rounded-card bg-ink px-4 py-4 text-white shadow-card">
        <div className="flex-1">
          <p className="text-caption text-white/70">{t('adash.gmv')}</p>
          <p className="mt-1 text-price leading-none">{formatFcfa(d?.gmvMonthFcfa ?? 0, false)}</p>
          <p className="mt-1 text-caption text-white/70">FCFA</p>
        </div>
        <div className="flex w-[40%] flex-col justify-center rounded-card bg-primary-soft px-3 py-2 text-center text-primary-dark">
          <p className="text-badge font-bold uppercase">{t('adash.commission')}</p>
          <p className="text-title2 leading-tight">
            {formatFcfa(d?.commissionMonthFcfa ?? 0, false)}
          </p>
          <p className="text-caption">FCFA</p>
        </div>
      </section>
      {d ? (
        <p className="mt-1 text-right text-[11px] text-ink-secondary">
          {t('adash.computedAt', {
            t: new Date(d.computedAt).toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          })}
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-cardgap">
        {tiles.map((x) => (
          <button
            key={x.label}
            type="button"
            onClick={() => void navigate({ to: x.to })}
            className={`rounded-card px-4 py-4 text-left ${x.cls}`}
          >
            <span className="text-2xl" aria-hidden>
              {x.icon}
            </span>
            <p className="mt-2 text-title1 leading-none">{x.n.toLocaleString('fr-FR')}</p>
            <p className="mt-1 text-caption text-ink-secondary">{x.label}</p>
            <p className={`text-caption font-bold ${x.subCls}`}>{x.sub}</p>
          </button>
        ))}
      </div>

      <section className="mt-4 rounded-card bg-surface p-4 shadow-card">
        <button
          type="button"
          className="flex w-full items-center justify-between"
          onClick={() => void navigate({ to: '/admin/kyc' })}
        >
          <h2 className="text-body font-bold">{t('adash.pending')}</h2>
          <span className="rounded-pill bg-gold-soft px-2.5 py-1 text-badge text-ink">
            {t('adash.pendingCount', {
              n: (d?.counts.pendingKyc ?? 0) + (d?.counts.pendingFranchise ?? 0),
            })}
          </span>
        </button>
        <ul className="mt-3 flex flex-col divide-y divide-black/5">
          {(d?.pendingValidations ?? []).map((v) => (
            <li key={`${v.kind}-${v.id}`}>
              <button
                type="button"
                className="flex w-full items-center gap-3 py-2.5 text-left"
                onClick={() =>
                  void navigate(
                    v.kind === 'kyc'
                      ? { to: '/admin/kyc/$userId', params: { userId: v.id } }
                      : { to: '/admin/users/$id', params: { id: v.user?.id ?? '' } },
                  )
                }
              >
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-pill bg-bg text-xl"
                  aria-hidden
                >
                  {v.kind === 'franchise'
                    ? '🏪'
                    : v.kind === 'visit'
                      ? '📅'
                      : ROLE_ICON[v.user?.roles[0] ?? 'acheteur']}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold">
                    {v.user?.name ?? '—'}
                  </span>
                  <span className="block text-caption text-ink-secondary">
                    {v.kind === 'franchise'
                      ? t('adash.franchiseRequest')
                      : v.kind === 'visit'
                        ? t('adash.visitRequest')
                        : (ROLE_LABEL[v.user?.roles[0] ?? ''] ?? '')}{' '}
                    · {relativeDay(v.at)}
                  </span>
                </span>
                <span className="text-ink-secondary" aria-hidden>
                  ›
                </span>
              </button>
            </li>
          ))}
          {d && d.pendingValidations.length === 0 ? (
            <li className="py-3 text-center text-caption text-ink-secondary">
              {t('adash.nothingPending')}
            </li>
          ) : null}
        </ul>
      </section>

      <div className="mt-4 grid grid-cols-4 gap-2 pb-4">
        {(
          [
            ['👥', t('atabs.users'), '/admin/users'],
            ['📊', t('atabs.reports'), '/admin/reports'],
            ['⚖️', t('adash.disputesShort'), '/admin/disputes'],
            ['⚙️', t('atabs.settings'), '/admin/settings'],
          ] as const
        ).map(([icon, label, to]) => (
          <button
            key={label}
            type="button"
            onClick={() => void navigate({ to })}
            className="rounded-card bg-surface px-2 py-3 text-center shadow-card"
          >
            <span className="text-xl" aria-hidden>
              {icon}
            </span>
            <p className="mt-1 text-[11px] font-semibold text-ink">{label}</p>
          </button>
        ))}
      </div>
      <AdminTabBar />
    </main>
  );
}
