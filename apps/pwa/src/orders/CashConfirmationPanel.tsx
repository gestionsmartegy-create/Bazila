import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { relativeDate, timeOf, type OrderDetail } from '../lib/orders-api.js';

/**
 * Paiement à la livraison · état de la double confirmation (acheteur + producteurs).
 * `viewer` règle le message d'attente ; `children` accueille l'action de confirmation.
 */
export function CashConfirmationPanel({
  order,
  viewer,
  embedded = false,
  className = '',
  children,
}: {
  order: OrderDetail;
  viewer: 'buyer' | 'producer';
  /** Dans une carte existante : fond discret, sans ombre. */
  embedded?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const cash = order.cash;
  if (!cash) return null;
  const nameOf = (id: string) =>
    order.producers.find((p) => p.id === id)?.name ?? t('cash.producer');
  const at = (iso: string | null) =>
    iso ? t('cash.confirmedAt', { day: relativeDate(iso), time: timeOf(iso) }) : t('cash.waiting');
  const producersPending = cash.producers.some((p) => !p.confirmedAt);
  const status = cash.settled
    ? t('cash.settled')
    : viewer === 'producer' && !cash.buyerConfirmedAt
      ? t('cash.waitingBuyer')
      : producersPending
        ? t('cash.waitingProducer')
        : t('cash.waitingBuyer');
  const rows = [
    { key: 'buyer', label: t('cash.buyer', { name: order.buyer.name }), at: cash.buyerConfirmedAt },
    ...cash.producers.map((p) => ({ key: p.id, label: nameOf(p.id), at: p.confirmedAt })),
  ];

  return (
    <section
      className={`rounded-card ${embedded ? 'bg-bg p-3' : 'bg-surface p-4 shadow-card'} ${className}`}
    >
      <h2 className={embedded ? 'text-caption font-bold' : 'text-body font-bold'}>
        {t('cash.title')}
      </h2>
      <ul className="mt-2 divide-y divide-black/5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 py-2 text-caption">
            <span className="min-w-0 truncate">{r.label}</span>
            <span
              className={`shrink-0 ${r.at ? 'font-semibold text-primary-dark' : 'text-ink-secondary'}`}
            >
              {at(r.at)}
            </span>
          </li>
        ))}
      </ul>
      <p
        className={`mt-2 rounded-card px-3 py-2 text-caption ${cash.settled ? 'bg-primary-soft text-primary-dark' : embedded ? 'bg-surface text-ink-secondary' : 'bg-bg text-ink-secondary'}`}
        role="status"
      >
        {status}
      </p>
      {children}
    </section>
  );
}
