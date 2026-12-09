import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowDownToLine } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { emojiFor } from '../lib/catalog-api.js';
import { relativeDate } from '../lib/orders-api.js';
import { getRevenue, getTransactions, MONTHS_LONG, MONTHS_SHORT } from '../lib/revenue-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

type Tab = 'overview' | 'transactions';

/** US-PROD-009 / 010 · Revenus : hero « Total encaissé », évolution 12 mois, 6 mois filtrables, transactions, retraits. */
export function ProducerRevenueScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState<number | null>(null);
  const [product, setProduct] = useState('');
  const [buyer, setBuyer] = useState('');
  const rev = useQuery({ queryKey: ['producer', 'revenue'], queryFn: getRevenue, staleTime: 0 });
  const tx = useQuery({
    queryKey: ['producer', 'revenue', 'tx', month, product, buyer],
    queryFn: () =>
      getTransactions({
        ...(product ? { product } : {}),
        ...(buyer ? { buyer } : {}),
        ...(month ? { month } : {}),
      }),
    enabled: tab === 'transactions',
    staleTime: 0,
  });
  const d = rev.data;
  const maxMonth = Math.max(1, ...(d?.months.map((m) => m.netFcfa) ?? [1]));
  const max6 = Math.max(1, ...(d?.last6.map((m) => m.netFcfa) ?? [1]));
  const nowMonth = new Date().getMonth() + 1;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('revenue.title')} onBack={() => void navigate({ to: '/home' })} />
      <section className="mt-3 rounded-card bg-primary-dark px-5 py-4 text-white shadow-card">
        <p className="text-caption text-white/80">
          {t('revenue.total', { year: d?.year ?? new Date().getFullYear() })}
        </p>
        <p className="mt-1 text-price leading-none">
          {formatFcfa(d?.yearTotalFcfa ?? 0, false)}{' '}
          <span className="text-body font-semibold text-white/80">FCFA</span>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-white/80">
          {d?.yearChangePct !== null && d?.yearChangePct !== undefined ? (
            <span className="rounded-pill bg-white/15 px-2 py-0.5 font-bold text-white">
              {d.yearChangePct >= 0 ? '+' : ''}
              {d.yearChangePct}% {t('revenue.vsPrevYear', { y: d.year - 1 })}
            </span>
          ) : null}
          <span>{t('revenue.netNote', { pct: d?.commissionPercent ?? 5 })}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-card bg-white/10 px-2 py-2">
            <p className="text-[11px] text-white/80">{t('revenue.balance')}</p>
            <p className="text-body font-bold">{formatFcfa(d?.balanceFcfa ?? 0, false)}</p>
          </div>
          <div className="rounded-card bg-white/10 px-2 py-2">
            <p className="text-[11px] text-white/80">{t('revenue.pending')}</p>
            <p className="text-body font-bold">{formatFcfa(d?.pendingFcfa ?? 0, false)}</p>
          </div>
          <div className="rounded-card bg-white/10 px-2 py-2">
            <p className="text-[11px] text-white/80">{t('revenue.month')}</p>
            <p className="text-body font-bold">+{formatFcfa(d?.monthFcfa ?? 0, false)}</p>
          </div>
        </div>
        {d && d.cashCollectedFcfa > 0 ? (
          <p className="mt-2 text-caption text-white/80">
            {t('revenue.cashCollected', { amount: formatFcfa(d.cashCollectedFcfa) })}
          </p>
        ) : null}
        <Button
          className="mt-3 !bg-white !text-primary-dark"
          icon={<ArrowDownToLine size={18} strokeWidth={2} />}
          disabled={!d || d.balanceFcfa < 5000}
          onClick={() => void navigate({ to: '/producer/withdraw' })}
        >
          {t('revenue.withdraw')}
        </Button>
      </section>

      <div
        className="mt-3 grid shrink-0 grid-cols-2 rounded-card bg-surface p-1 shadow-card"
        role="tablist"
      >
        {(['overview', 'transactions'] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-button py-2 text-caption font-bold ${tab === k ? 'bg-bg text-ink shadow-card' : 'text-ink-secondary'}`}
          >
            {t(`revenue.tab.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <>
          <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
            <h2 className="text-body font-bold">{t('revenue.monthly')}</h2>
            <div
              className="mt-3 flex h-28 items-end gap-1"
              role="img"
              aria-label={t('revenue.monthly')}
            >
              {(d?.months ?? []).map((m) => (
                <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className={`w-full rounded-t ${m.month === nowMonth ? 'bg-primary' : 'bg-primary-soft'}`}
                    style={{ height: `${Math.max(3, Math.round((m.netFcfa / maxMonth) * 88))}px` }}
                    title={`${MONTHS_LONG[m.month - 1]} · ${formatFcfa(m.netFcfa)}`}
                  />
                  <span
                    className={`text-[10px] ${m.month === nowMonth ? 'font-bold text-primary' : 'text-ink-secondary'}`}
                  >
                    {MONTHS_SHORT[m.month - 1]}
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
            <h2 className="text-body font-bold">{t('revenue.last6')}</h2>
            <p className="text-caption text-ink-secondary">{t('revenue.last6Hint')}</p>
            <div className="mt-3 flex h-24 items-end gap-2">
              {(d?.last6 ?? []).map((m) => (
                <button
                  key={`${m.year}-${m.month}`}
                  type="button"
                  onClick={() => {
                    setMonth(m.month);
                    setTab('transactions');
                  }}
                  className="flex flex-1 flex-col items-center gap-1"
                  aria-label={`${MONTHS_LONG[m.month - 1]} ${m.year} · ${formatFcfa(m.netFcfa)}`}
                >
                  <span className="text-[10px] font-bold tabular-nums text-ink">
                    {m.netFcfa ? Math.round(m.netFcfa / 1000) : ''}
                  </span>
                  <div
                    className={`w-full rounded-t ${m.month === nowMonth ? 'bg-primary' : 'bg-primary/60'}`}
                    style={{ height: `${Math.max(3, Math.round((m.netFcfa / max6) * 60))}px` }}
                  />
                  <span className="text-[10px] text-ink-secondary">{MONTHS_LONG[m.month - 1]}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
            <h2 className="text-body font-bold">{t('revenue.recent')}</h2>
            {d && d.recent.length === 0 ? (
              <p className="mt-2 text-caption text-ink-secondary">{t('revenue.empty')}</p>
            ) : null}
            <ul className="mt-2 divide-y divide-black/5">
              {(d?.recent ?? []).map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2.5">
                  <span className="text-xl" aria-hidden>
                    {emojiFor({ name: x.productName, category: x.category })}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{x.productName}</span>
                    <span className="block text-caption text-ink-secondary">
                      {x.buyer}
                      {x.kiosk ? ` (${t('revenue.kiosk')})` : ''} · {x.qtyKg} kg ·{' '}
                      {relativeDate(x.at)}
                    </span>
                  </span>
                  <span className="text-body font-bold tabular-nums text-primary">
                    +{formatFcfa(x.netFcfa, false)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {d?.withdrawals.length ? (
            <section className="mt-3 rounded-card bg-surface p-4 shadow-card">
              <h2 className="text-body font-bold">{t('revenue.withdrawals')}</h2>
              <ul className="mt-2 divide-y divide-black/5">
                {d.withdrawals.map((w) => (
                  <li key={w.id} className="flex items-center justify-between py-2.5 text-caption">
                    <span>
                      <span className="block text-body font-semibold">
                        −{formatFcfa(w.amountFcfa)}
                      </span>
                      <span className="text-ink-secondary">
                        Wave {w.destinationPhone} · {relativeDate(w.createdAt)}
                      </span>
                    </span>
                    <span
                      className={`rounded-pill px-2 py-0.5 font-bold ${w.status === 'done' ? 'bg-primary-soft text-primary-dark' : w.status === 'failed' || w.status === 'rejected' ? 'bg-destructive-soft text-destructive' : 'bg-gold-soft text-ink'}`}
                    >
                      {t(`revenue.wstatus.${w.status}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="pb-4" />
        </>
      ) : (
        <>
          <section className="mt-3 rounded-card bg-surface p-3 shadow-card">
            <div className="flex gap-2">
              <input
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                placeholder={t('revenue.filterProduct')}
                aria-label={t('revenue.filterProduct')}
                className="min-w-0 flex-1 rounded-button border border-black/10 bg-bg px-3 py-2 text-caption"
              />
              <input
                value={buyer}
                onChange={(e) => setBuyer(e.target.value)}
                placeholder={t('revenue.filterBuyer')}
                aria-label={t('revenue.filterBuyer')}
                className="min-w-0 flex-1 rounded-button border border-black/10 bg-bg px-3 py-2 text-caption"
              />
            </div>
            <div
              className="mt-2 flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-label={t('revenue.filterMonth')}
            >
              <button
                type="button"
                role="radio"
                aria-checked={month === null}
                onClick={() => setMonth(null)}
                className={`rounded-pill px-2.5 py-1 text-[11px] font-semibold ${month === null ? 'bg-ink text-white' : 'bg-bg text-ink'}`}
              >
                {t('revenue.allMonths')}
              </button>
              {(d?.last6 ?? []).map((m) => (
                <button
                  key={`${m.year}-${m.month}`}
                  type="button"
                  role="radio"
                  aria-checked={month === m.month}
                  onClick={() => setMonth(m.month)}
                  className={`rounded-pill px-2.5 py-1 text-[11px] font-semibold ${month === m.month ? 'bg-ink text-white' : 'bg-bg text-ink'}`}
                >
                  {MONTHS_LONG[m.month - 1]}
                </button>
              ))}
            </div>
          </section>
          <p className="mt-2 text-right text-caption text-ink-secondary">
            {tx.data
              ? t('revenue.txTotal', {
                  n: tx.data.items.length,
                  total: formatFcfa(tx.data.totalNetFcfa),
                })
              : ''}
          </p>
          <ul className="mt-1 flex flex-col gap-1.5 pb-4">
            {(tx.data?.items ?? []).map((x) => (
              <li
                key={x.id}
                className="flex items-center gap-3 rounded-card bg-surface px-3 py-2.5 shadow-card"
              >
                <span className="text-xl" aria-hidden>
                  {emojiFor({ name: x.productName, category: x.category })}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold">{x.productName}</span>
                  <span className="block text-caption text-ink-secondary">
                    {x.buyer}
                    {x.kiosk ? ` (${t('revenue.kiosk')})` : ''} · {x.qtyKg} kg ·{' '}
                    {new Date(x.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}{' '}
                    · #{x.reference}
                  </span>
                </span>
                <span className="text-body font-bold tabular-nums text-primary">
                  +{formatFcfa(x.netFcfa, false)}
                </span>
              </li>
            ))}
            {tx.data && tx.data.items.length === 0 ? (
              <li className="mt-6 text-center text-caption text-ink-secondary">
                {t('revenue.noTx')}
              </li>
            ) : null}
          </ul>
        </>
      )}
      <ProducerTabBar />
    </main>
  );
}
