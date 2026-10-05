import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BellButton } from '../components/BellButton.js';
import { FranchiseTabBar } from '../components/FranchiseTabBar.js';
import { getKioskHome, getKioskLabel } from '../lib/franchise-api.js';
import { getKioskOrders } from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-FRA-001 (socle) · Tableau de bord du kiosque : KPI du jour, Click & Collect et stock arrivent avec les commandes. */
export function FranchiseHome() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['franchise', 'home'],
    queryFn: getKioskHome,
    refetchInterval: 60_000,
  });
  const label = useQuery({ queryKey: ['franchise', 'label'], queryFn: getKioskLabel });
  const orders = useQuery({
    queryKey: ['franchise', 'orders'],
    queryFn: getKioskOrders,
    refetchInterval: 60_000,
  });
  const pickups = (orders.data?.items ?? []).filter((o) => o.active);
  const d = q.data;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <header className="mt-3 flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-caption text-ink-secondary">{t('fhome.kicker')}</p>
          <h1 className="truncate text-title1">
            {d?.kiosk?.commune ?? d?.kiosk?.name ?? t('fhome.noKiosk')}
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label={t('common.listen')}
            className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-gold-soft text-gold"
          >
            🔊
          </button>
          <BellButton />
        </div>
      </header>

      <section className="mt-4 flex items-stretch gap-3 rounded-card bg-info px-4 py-4 text-white shadow-card">
        <div className="flex-1">
          <p className="text-caption text-white/80">{t('fhome.salesToday')}</p>
          <p className="mt-1 text-price leading-none">
            {formatFcfa(d?.salesTodayFcfa ?? 0, false)}
          </p>
          <p className="mt-1 text-caption text-white/80">FCFA</p>
        </div>
        <div className="flex flex-col justify-center rounded-card bg-white/15 px-4 py-2 text-center">
          <p className="text-caption text-white/80">{t('fhome.orders')}</p>
          <p className="text-title1 leading-tight">{d?.ordersToday ?? 0}</p>
        </div>
      </section>
      {d && !d.kiosk ? (
        <p className="mt-2 rounded-card bg-gold-soft px-4 py-2 text-caption text-ink">
          {t('fhome.noKioskHint')}
        </p>
      ) : null}

      <section className="mt-4 rounded-card bg-surface p-4 shadow-card">
        <button
          type="button"
          className="flex w-full items-center justify-between"
          onClick={() => void navigate({ to: '/franchise/orders' })}
        >
          <h2 className="text-body font-bold">{t('fhome.pickups')}</h2>
          <span className="rounded-pill bg-gold-soft px-2.5 py-1 text-badge text-ink">
            {t('fhome.pendingCount', { n: pickups.length })}
          </span>
        </button>
        {pickups.length ? (
          <ul className="mt-2 divide-y divide-black/5">
            {pickups.slice(0, 3).map((o) => (
              <li key={o.id} className="flex items-center justify-between py-2 text-caption">
                <span className="font-semibold">{o.buyer.name}</span>
                <span className="text-ink-secondary">
                  {o.reference} ·{' '}
                  {o.status === 'ready_for_pickup'
                    ? t('forders.ready')
                    : o.status === 'in_transit'
                      ? t('forders.enRoute')
                      : t('forders.producerSide')}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-caption text-ink-secondary">{t('fhome.noPickups')}</p>
        )}
      </section>
      <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
        <h2 className="text-body font-bold">{t('fhome.stockAlerts')}</h2>
        <p className="mt-2 text-caption text-ink-secondary">{t('fhome.withOrders')}</p>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-cardgap pb-4">
        <button
          type="button"
          onClick={() => void navigate({ to: '/market' })}
          className="flex items-center gap-2 rounded-card bg-surface px-3 py-3 text-left shadow-card"
        >
          <span className="text-xl" aria-hidden>
            📈
          </span>
          <span className="text-caption font-bold">{t('market.title')}</span>
        </button>
        <button
          type="button"
          onClick={() => void navigate({ to: '/franchise/label' })}
          className="flex items-center gap-2 rounded-card bg-gold-soft px-3 py-3 text-left shadow-card"
        >
          <span className="text-xl" aria-hidden>
            🏅
          </span>
          <span className="text-caption font-bold">
            {t('flabel.title')}
            {label.data ? (
              <span className="block text-[11px] font-semibold text-ink-secondary">
                {label.data.certified ? t('flabel.certified') : `${label.data.progressPct}%`}
              </span>
            ) : null}
          </span>
        </button>
      </div>
      <FranchiseTabBar />
    </main>
  );
}
