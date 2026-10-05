import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { TabBar } from '../components/TabBar.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  getOrders,
  relativeDate,
  STATUS_BADGE,
  STATUS_ICON,
  STATUS_LABEL,
  type OrdersFilter,
} from '../lib/orders-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { BuyerOffersList } from '../offers/BuyerOffersList.js';

/** US-ACH-010 · Historique des commandes par statut + négociations en cours. */
export function OrdersScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const [tab, setTab] = useState<OrdersFilter>('all');
  const q = useQuery({
    queryKey: ['orders', 'list', tab],
    queryFn: () => getOrders(tab),
    staleTime: 0,
  });
  const items = q.data?.items ?? [];
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('orders.title')} />
      <div
        className="mt-3 grid shrink-0 grid-cols-4 rounded-card bg-surface p-1 shadow-card"
        role="tablist"
      >
        {(['all', 'active', 'done', 'cancelled'] as OrdersFilter[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-button py-2 text-[12px] font-bold ${tab === k ? 'bg-bg text-ink shadow-card' : 'text-ink-secondary'}`}
          >
            {t(`orders.tab.${k}`)}
            {q.data && k !== 'all' && q.data.counts[k] ? ` (${q.data.counts[k]})` : ''}
          </button>
        ))}
      </div>
      {q.data && items.length === 0 ? (
        <div className="mt-10 shrink-0 text-center text-ink-secondary">
          <p className="text-4xl" aria-hidden>
            📦
          </p>
          <p className="mt-2 text-body">{t('orders.empty')}</p>
        </div>
      ) : (
        <ul className="mt-4 flex shrink-0 flex-col gap-cardgap">
          {items.map((o) => {
            const first = o.items[0];
            return (
              <li key={o.id} className="rounded-card bg-surface px-3 py-3 shadow-card">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 text-left"
                  onClick={() => void navigate({ to: '/orders/$id', params: { id: o.id } })}
                >
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-primary-soft text-2xl"
                    aria-hidden
                  >
                    {first ? emojiFor({ name: first.productName, category: first.category }) : '📦'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold">
                      {first
                        ? o.items.length > 1
                          ? t('orders.multi', { name: first.productName, n: o.items.length - 1 })
                          : first.productName
                        : o.reference}
                    </span>
                    <span className="block text-caption text-ink-secondary">
                      {o.itemCount} kg · #{o.reference} · {relativeDate(o.createdAt)}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-body font-bold tabular-nums">
                      {formatFcfa(o.totalFcfa, false)}
                    </span>
                    <span
                      className={`inline-block rounded-pill px-2 py-0.5 text-[11px] font-bold ${STATUS_BADGE[o.status]}`}
                    >
                      {STATUS_ICON[o.status] ?? ''} {STATUS_LABEL[o.status]}
                    </span>
                  </span>
                </button>
                <div className="mt-2 flex items-center justify-between">
                  {o.status === 'delivered' || o.status === 'picked_up' ? (
                    <button
                      type="button"
                      className="text-caption font-bold text-gold"
                      onClick={() =>
                        void navigate({ to: '/orders/$id/review', params: { id: o.id } })
                      }
                    >
                      ⭐ {t('orders.rate')}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    className="text-caption font-bold text-primary"
                    onClick={() => void navigate({ to: '/orders/$id', params: { id: o.id } })}
                  >
                    {t('orders.details')} ›
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="shrink-0 pb-4">
        <BuyerOffersList />
      </div>
      <TabBar />
    </main>
  );
}
