import { Award, Receipt, TrendingUp, Volume2 } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BellButton } from '../components/BellButton.js';
import { FranchiseTabBar } from '../components/FranchiseTabBar.js';
import { getKioskHome, getKioskLabel } from '../lib/franchise-api.js';
import { getKioskOrders } from '../lib/orders-api.js';
import { getReport, getStock, LEVEL_BADGE, LEVEL_CLASS, LEVEL_LABEL } from '../lib/kiosk-api.js';
import { emojiFor } from '../lib/catalog-api.js';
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
  const report = useQuery({
    queryKey: ['franchise', 'report', 'today'],
    queryFn: () => getReport(),
    refetchInterval: 60_000,
  });
  const stock = useQuery({
    queryKey: ['franchise', 'stock'],
    queryFn: getStock,
    refetchInterval: 60_000,
  });
  const alerts = (stock.data?.items ?? []).filter((s) => s.level !== 'ok').slice(0, 3);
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
            className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
          >
            <Volume2 size={20} strokeWidth={1.75} aria-hidden />
          </button>
          <BellButton />
        </div>
      </header>

      <section className="mt-4 flex items-stretch gap-3 rounded-card bg-info px-4 py-4 text-white shadow-card">
        <div className="flex-1">
          <p className="text-caption text-white/80">{t('fhome.salesToday')}</p>
          <p className="mt-1 text-price leading-none">
            {formatFcfa(report.data?.revenueFcfa ?? d?.salesTodayFcfa ?? 0, false)}
          </p>
          <p className="mt-1 text-caption text-white/80">FCFA</p>
        </div>
        <div className="flex flex-col justify-center rounded-card bg-white/15 px-4 py-2 text-center">
          <p className="text-caption text-white/80">{t('fhome.orders')}</p>
          <p className="text-title1 leading-tight">
            {report.data?.ordersHandled ?? d?.ordersToday ?? 0}
          </p>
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
        <button
          type="button"
          className="flex w-full items-center justify-between"
          onClick={() => void navigate({ to: '/franchise/stock' })}
        >
          <h2 className="text-body font-bold">{t('fhome.stockAlerts')}</h2>
          <span className="text-caption font-bold text-primary">{t('fhome.seeStock')} ›</span>
        </button>
        {alerts.length ? (
          <ul className="mt-2 flex flex-col gap-2">
            {alerts.map((s) => (
              <li key={s.key} className="rounded-card bg-bg px-3 py-3">
                <div className="flex items-center gap-3">
                  <span className="text-xl" aria-hidden>
                    {emojiFor({ name: s.productName, category: s.category })}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-body font-semibold">
                    {s.productName}
                  </span>
                  <span
                    className={`shrink-0 rounded-pill px-2 py-0.5 text-[10px] font-bold ${LEVEL_BADGE[s.level]}`}
                  >
                    {LEVEL_LABEL[s.level]}
                  </span>
                  <span className="shrink-0 text-caption font-bold tabular-nums">
                    {s.stockKg} kg
                  </span>
                </div>
                <span className="mt-2 block h-1.5 w-full overflow-hidden rounded-pill bg-black/10">
                  <span
                    className={`block h-full rounded-pill ${LEVEL_CLASS[s.level]}`}
                    style={{
                      width: `${Math.min(100, Math.round((s.stockKg / Math.max(1, s.capacityKg)) * 100))}%`,
                    }}
                  />
                </span>
                <button
                  type="button"
                  className="mt-2 text-caption font-bold text-destructive"
                  onClick={() => void navigate({ to: '/franchise/stock' })}
                >
                  {t('fstock.order')}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-caption text-ink-secondary">{t('fhome.noStockAlerts')}</p>
        )}
      </section>
      <button
        type="button"
        onClick={() => void navigate({ to: '/franchise/sale' })}
        className="mt-3 flex min-h-cta w-full items-center justify-center gap-2 rounded-button bg-primary text-body font-bold text-white"
      >
        <Receipt size={20} strokeWidth={2} aria-hidden />
        {t('fhome.newSale')}
      </button>

      <div className="mt-4 grid grid-cols-2 gap-cardgap pb-4">
        <button
          type="button"
          onClick={() => void navigate({ to: '/market' })}
          className="flex items-center gap-2 rounded-card bg-surface px-3 py-3 text-left shadow-card"
        >
          <TrendingUp size={20} strokeWidth={1.75} className="text-ink-secondary" aria-hidden />
          <span className="text-caption font-bold">{t('market.title')}</span>
        </button>
        <button
          type="button"
          onClick={() => void navigate({ to: '/franchise/label' })}
          className="flex items-center gap-2 rounded-card bg-gold-soft px-3 py-3 text-left shadow-card"
        >
          <Award size={20} strokeWidth={1.75} className="text-gold" aria-hidden />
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
