import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { emojiFor } from '../lib/catalog-api.js';
import { getMyOffers, STATUS_LABEL } from '../lib/offers-api.js';

/** Liste des négociations de l'acheteur (section de l'onglet Commandes en attendant US-ACH-010). */
export function BuyerOffersList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['offers', 'buyer'],
    queryFn: getMyOffers,
    refetchInterval: 20_000,
  });
  const items = q.data ?? [];
  if (!items.length) return null;
  return (
    <section className="mt-4">
      <h2 className="text-body font-bold">{t('offer.myNegotiations')}</h2>
      <ul className="mt-2 flex flex-col gap-cardgap">
        {items.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              onClick={() => void navigate({ to: '/offers/$id', params: { id: o.id } })}
              className={`flex w-full items-center gap-3 rounded-card bg-surface px-3 py-3 text-left shadow-card ${o.isNew ? 'ring-2 ring-gold' : ''}`}
            >
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-primary-soft text-2xl"
                aria-hidden
              >
                {o.product ? (
                  emojiFor(o.product)
                ) : (
                  <Package size={22} strokeWidth={1.75} className="text-primary" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-bold">{o.product?.name}</span>
                <span className="block text-caption text-ink-secondary">
                  {o.qtyKg.toLocaleString('fr-FR')} kg · {formatFcfa(o.currentPricePerKg)}/kg ·{' '}
                  {o.producer.name}
                </span>
              </span>
              <span
                className={`rounded-pill px-2.5 py-1 text-badge ${o.status === 'accepted' ? 'bg-primary text-white' : o.turn === 'buyer' ? 'bg-gold-soft text-ink' : 'bg-bg text-ink-secondary'}`}
              >
                {o.turn === 'buyer' ? t('offer.yourTurn') : STATUS_LABEL[o.status]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
