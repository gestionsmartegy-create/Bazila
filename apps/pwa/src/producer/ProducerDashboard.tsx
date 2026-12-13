import { CATEGORY_LABELS, formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Award,
  Camera,
  CircleCheck,
  Handshake,
  Package,
  TrendingUp,
  Volume2,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BellButton } from '../components/BellButton.js';
import { OfflineBanner } from '../components/OfflineBanner.js';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { emojiFor } from '../lib/catalog-api.js';
import { getCommissionCredit } from '../lib/credit-api.js';
import { getDashboard, getMyProducts, photoSrc } from '../lib/producer-api.js';
import { discountBadge } from '../lib/promo.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getMe } from '../lib/users-api.js';

const STATUS_LABEL: Record<string, string> = {
  active: 'En vente',
  paused: 'En pause',
  draft: 'Brouillon',
};

/** US-PROD-001 · Tableau de bord producteur. */
export function ProducerDashboard() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const dash = useQuery({ queryKey: ['producer', 'dashboard'], queryFn: getDashboard });
  const products = useQuery({ queryKey: ['producer', 'products'], queryFn: getMyProducts });
  const credit = useQuery({
    queryKey: ['producer', 'commission-credit'],
    queryFn: getCommissionCredit,
  });
  const cr = credit.data;
  const creditLow = !!cr && cr.lowThresholdFcfa > 0 && cr.balanceFcfa < cr.lowThresholdFcfa;
  const d = dash.data;
  const promos = (products.data?.active ?? []).filter((p) => p.promo);
  const bestPct = promos.reduce((m, p) => Math.max(m, p.promo?.discountPct ?? 0), 0);
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <OfflineBanner />
      <header className="mt-3 flex items-start justify-between">
        <div>
          <p className="text-caption text-ink-secondary">{t('catalog.hello')}</p>
          <h1 className="text-title1">
            {me.data ? `${me.data.firstName} ${me.data.lastName}` : ''}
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

      <button
        type="button"
        onClick={() => void navigate({ to: '/producer/revenue' })}
        className="mt-4 w-full rounded-card bg-primary-dark px-5 py-4 text-left text-white shadow-card"
      >
        <p className="text-caption text-white/80">{t('pdash.balance')}</p>
        <div className="mt-1 flex items-end justify-between">
          <p className="text-price leading-none">
            {formatFcfa(d?.balanceFcfa ?? 0, false)}{' '}
            <span className="text-body font-semibold text-white/80">FCFA</span>
          </p>
          <span className="rounded-pill bg-white/15 px-2.5 py-1 text-badge">
            {d?.monthChangePct !== null && d?.monthChangePct !== undefined
              ? `${t('pdash.thisMonth')} ${d.monthChangePct >= 0 ? '+' : ''}${d.monthChangePct}%`
              : t('pdash.noSalesYet')}
          </span>
        </div>
      </button>

      <button
        type="button"
        onClick={() => void navigate({ to: '/producer/credit' })}
        className={`mt-2 flex w-full items-center gap-2 rounded-card px-4 py-2.5 text-left text-caption shadow-card ${
          creditLow ? 'bg-gold-soft' : 'bg-surface'
        }`}
      >
        <Wallet size={16} strokeWidth={1.75} aria-hidden />
        <span className="flex-1">
          {t('credit.entry')} ·{' '}
          <strong className="tabular-nums">{cr ? formatFcfa(cr.balanceFcfa) : '—'}</strong>
          {cr?.dueCount ? ` · ${t('credit.due', { count: cr.dueCount })}` : ''}
        </span>
        <span className="font-bold text-primary">›</span>
      </button>

      <Button
        className="mt-4"
        icon={<Camera size={18} strokeWidth={2} />}
        onClick={() => void navigate({ to: '/producer/products/new' })}
      >
        {t('pdash.sell')}
      </Button>
      <p className="mt-1 text-center text-caption text-ink-secondary">{t('pdash.sellHint')}</p>

      <div className="mt-4 grid grid-cols-3 gap-cardgap">
        {(
          [
            [Package, d?.counts.active ?? 0, t('pdash.active'), '/producer/products'],
            [Handshake, d?.counts.offers ?? 0, t('pdash.offers'), '/producer/offers'],
            [CircleCheck, d?.counts.sold ?? 0, t('pdash.sold'), '/producer/orders'],
          ] as const
        ).map(([Icon, n, label, to]) => (
          <button
            key={label}
            type="button"
            onClick={() => void navigate({ to })}
            className="rounded-card bg-surface px-3 py-3 text-center shadow-card"
          >
            <Icon
              size={20}
              strokeWidth={1.75}
              className="mx-auto block text-ink-secondary"
              aria-hidden
            />
            <p className="text-title1">{n}</p>
            <p className="text-caption text-ink-secondary">{label}</p>
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => void navigate({ to: '/producer/promotions' })}
        className="mt-3 flex w-full items-center gap-3 rounded-card bg-surface px-4 py-3 text-left shadow-card"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-body font-bold">{t('pdash.promotions')}</span>
          <span className="block text-caption text-ink-secondary">
            {promos.length
              ? t('pdash.promotionsCount', { n: promos.length })
              : t('pdash.promotionsNone')}
          </span>
        </span>
        {promos.length ? (
          <span className="rounded-pill bg-destructive px-2.5 py-1 text-badge text-white">
            {discountBadge(bestPct)}
          </span>
        ) : null}
        <span className="text-ink-secondary" aria-hidden>
          ›
        </span>
      </button>

      <div className="mt-3 grid grid-cols-2 gap-cardgap">
        <button
          type="button"
          onClick={() => void navigate({ to: '/market' })}
          className="flex items-center gap-2 rounded-card bg-surface px-3 py-3 text-left shadow-card"
        >
          <TrendingUp
            size={20}
            strokeWidth={1.75}
            className="shrink-0 text-ink-secondary"
            aria-hidden
          />
          <span className="text-caption font-bold">{t('pdash.market')}</span>
        </button>
        <button
          type="button"
          onClick={() => void navigate({ to: '/producer/label' })}
          className="flex items-center gap-2 rounded-card bg-gold-soft px-3 py-3 text-left shadow-card"
        >
          <Award size={20} strokeWidth={1.75} className="shrink-0 text-ink-secondary" aria-hidden />
          <span className="text-caption font-bold">{t('pdash.label')}</span>
        </button>
      </div>

      <section className="mt-5 pb-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-body font-bold">{t('pdash.myProducts')}</h2>
          <button
            type="button"
            className="text-caption font-bold text-primary"
            onClick={() => void navigate({ to: '/producer/products' })}
          >
            {t('pdash.seeAll')}
          </button>
        </div>
        {d?.isEmpty ? (
          <p className="mt-3 rounded-card bg-surface px-4 py-4 text-center text-body text-ink-secondary">
            {t('pdash.empty')}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-cardgap">
            {(d?.recent ?? []).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() =>
                    void navigate({
                      to:
                        p.status === 'draft'
                          ? '/producer/products/$id/quantity'
                          : '/producer/products',
                      params: { id: p.id },
                    })
                  }
                  className="flex w-full items-center gap-3 rounded-card bg-surface px-3 py-3 text-left shadow-card"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-button bg-primary-soft text-2xl">
                    {p.photoUrls[0] ? (
                      <img
                        src={photoSrc(p.photoUrls[0])}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      emojiFor(p)
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold">{p.name}</span>
                    <span className="block text-caption text-ink-secondary">
                      {p.quantityKg} kg · {formatFcfa(p.pricePerKg)}/kg ·{' '}
                      {CATEGORY_LABELS[p.category]}
                    </span>
                  </span>
                  <span
                    className={`rounded-pill px-2.5 py-1 text-badge ${p.status === 'active' ? 'bg-primary-soft text-primary-dark' : 'bg-bg text-ink-secondary'}`}
                  >
                    {STATUS_LABEL[p.status] ?? p.status}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ProducerTabBar />
    </main>
  );
}
