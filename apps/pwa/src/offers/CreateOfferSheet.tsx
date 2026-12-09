import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Handshake } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../lib/api.js';
import type { ProductDetail } from '../lib/catalog-api.js';
import { createOffer } from '../lib/offers-api.js';
import { PriceStepper } from './PriceStepper.js';

interface Props {
  product: ProductDetail;
  minKg: number;
  open: boolean;
  onClose: () => void;
}

/** US-ACH-011 · Première proposition : quantité (≥ seuil) et prix au kilo. */
export function CreateOfferSheet({ product, minKg, open, onClose }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [qty, setQty] = useState(Math.max(minKg, Math.min(product.quantityKg, 500)));
  const [price, setPrice] = useState(Math.max(5, Math.round((product.pricePerKg * 0.85) / 5) * 5));
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => createOffer({ productId: product.id, qtyKg: qty, pricePerKg: price }),
    onSuccess: (o) => {
      onClose();
      void navigate({ to: '/offers/$id', params: { id: o.id } });
    },
    onError: (e) =>
      setError(
        e instanceof ApiError ? ((e.body as { error?: string })?.error ?? 'network') : 'network',
      ),
  });
  if (!open) return null;
  const step = qty >= 1000 ? 100 : 50;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/40"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-title"
        className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-pill bg-black/15" aria-hidden />
        <h2 id="offer-title" className="text-title2">
          {t('offer.create.title')}
        </h2>
        <p className="text-caption text-ink-secondary">
          {t('offer.create.subtitle', {
            name: product.name,
            price: formatFcfa(product.pricePerKg),
            stock: product.quantityKg.toLocaleString('fr-FR'),
          })}
        </p>

        <p className="mt-4 text-body font-bold">{t('offer.create.qty')}</p>
        <div className="mt-1 flex items-center gap-2 rounded-card bg-bg px-2 py-1.5">
          <button
            type="button"
            aria-label="−"
            className="h-10 w-10 rounded-pill bg-surface text-title2"
            onClick={() => setQty((q) => Math.max(minKg, q - step))}
          >
            −
          </button>
          <span className="flex-1 text-center text-body font-bold tabular-nums">
            {qty.toLocaleString('fr-FR')} kg
          </span>
          <button
            type="button"
            aria-label="+"
            className="h-10 w-10 rounded-pill bg-surface text-title2"
            onClick={() => setQty((q) => Math.min(product.quantityKg, q + step))}
          >
            +
          </button>
        </div>
        <p className="mt-1 text-caption text-ink-secondary">
          {t('offer.create.qtyHint', { min: minKg })}
        </p>

        <p className="mt-4 text-body font-bold">{t('offer.create.price')}</p>
        <div className="mt-1">
          <PriceStepper value={price} onChange={setPrice} label={t('offer.create.price')} />
        </div>
        <p className="mt-2 rounded-card bg-primary-soft px-4 py-2 text-body text-primary-dark">
          {t('offer.create.total')} <strong>{formatFcfa(qty * price)}</strong>{' '}
          <span className="text-caption">
            (
            {t('offer.create.vsList', {
              n: Math.round(((price - product.pricePerKg) / product.pricePerKg) * 100),
            })}
            )
          </span>
        </p>
        {error ? (
          <p className="mt-2 text-caption text-destructive" role="alert">
            {t(`offer.errors.${error}`, { defaultValue: t('phone.errors.network') })}
          </p>
        ) : null}
        <div className="mt-4 flex flex-col gap-2 pb-4">
          <Button
            icon={<Handshake size={18} strokeWidth={2} />}
            loading={create.isPending}
            onClick={() => create.mutate()}
          >
            {t('offer.create.send')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </section>
    </div>
  );
}
