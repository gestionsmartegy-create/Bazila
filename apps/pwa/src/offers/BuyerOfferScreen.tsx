import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Check, Package, SendHorizontal, ShoppingCart, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  buyerAccept,
  buyerCancel,
  buyerCounter,
  getMyOffer,
  STATUS_LABEL,
} from '../lib/offers-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { OfferThread } from './OfferThread.js';
import { PriceStepper } from './PriceStepper.js';

/** US-ACH-011 · Négociation côté acheteur : fil, accepter / refuser la contre-offre, nouvelle proposition. */
export function BuyerOfferScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const offer = useQuery({
    queryKey: ['offer', id],
    queryFn: () => getMyOffer(id),
    refetchInterval: 15_000,
  });
  const [price, setPrice] = useState<number | null>(null);
  const o = offer.data;
  useEffect(() => {
    if (o && price === null) setPrice(o.currentPricePerKg);
  }, [o, price]);
  const done = (msg?: string) => {
    void qc.invalidateQueries({ queryKey: ['offer', id] });
    void qc.invalidateQueries({ queryKey: ['offers'] });
    void qc.invalidateQueries({ queryKey: ['cart'] });
    if (msg) toast(msg);
  };
  const counter = useMutation({
    mutationFn: (p: number) => buyerCounter(id, p),
    onSuccess: () => done(t('offer.sent')),
  });
  const accept = useMutation({
    mutationFn: () => buyerAccept(id),
    onSuccess: () => done(t('offer.acceptedBuyer')),
  });
  const cancel = useMutation({
    mutationFn: () => buyerCancel(id),
    onSuccess: () => done(t('offer.cancelled')),
  });
  if (!o) return <main className="h-full bg-surface" />;
  const active = o.status === 'open' || o.status === 'countered';
  const myTurn = o.turn === 'buyer';

  return (
    <main className="flex h-full flex-col bg-surface safe-top">
      <div className="px-page">
        <ScreenHeader
          title={t('offer.title')}
          onBack={() => (history.length > 1 ? history.back() : void navigate({ to: '/orders' }))}
        />
        <p className="text-caption text-ink-secondary">
          {o.product?.name} · {o.producer.name}
        </p>
        <section className="mt-3 flex items-center gap-3 rounded-card bg-bg px-4 py-3">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-button bg-primary-soft text-2xl"
            aria-hidden
          >
            {o.product ? (
              emojiFor(o.product)
            ) : (
              <Package size={22} strokeWidth={1.75} className="text-primary" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-bold">{o.product?.name}</p>
            <p className="text-caption text-ink-secondary">
              {t('offer.availableAsk', {
                stock: (o.product?.quantityKg ?? 0).toLocaleString('fr-FR'),
                price: formatFcfa(o.listPricePerKg),
              })}
            </p>
          </div>
          <span
            className={`rounded-pill px-2.5 py-1 text-badge ${o.status === 'accepted' ? 'bg-primary text-white' : active ? 'bg-gold-soft text-ink' : 'bg-bg text-ink-secondary'}`}
          >
            {STATUS_LABEL[o.status]}
          </span>
        </section>
      </div>

      <div className="mt-4 flex-1 overflow-y-auto px-page pb-4">
        <OfferThread offer={o} me="buyer" />
        {o.status === 'accepted' ? (
          <p className="mt-3 rounded-card bg-primary-soft px-4 py-3 text-body text-primary-dark">
            {t('offer.acceptedInfo', { total: formatFcfa(o.currentPricePerKg * o.qtyKg) })}
          </p>
        ) : null}
      </div>

      {active ? (
        <div className="border-t border-black/5 bg-surface px-page pt-3 safe-bottom">
          {myTurn ? (
            <>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  icon={<Check size={18} strokeWidth={2} />}
                  className="flex-1 !bg-primary-soft !text-primary-dark"
                  loading={accept.isPending}
                  onClick={() => accept.mutate()}
                >
                  {t('offer.accept')}
                </Button>
                <Button
                  variant="destructive"
                  icon={<X size={18} strokeWidth={2} />}
                  className="flex-1"
                  loading={cancel.isPending}
                  onClick={() => cancel.mutate()}
                >
                  {t('offer.refuse')}
                </Button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <PriceStepper
                  value={price ?? o.currentPricePerKg}
                  onChange={setPrice}
                  label={t('offer.counterPrice')}
                />
                <button
                  type="button"
                  aria-label={t('offer.send')}
                  disabled={counter.isPending || price === null || price === o.currentPricePerKg}
                  onClick={() => price !== null && counter.mutate(price)}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-pill bg-primary text-white disabled:bg-primary-muted"
                >
                  <SendHorizontal size={20} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <p className="flex-1 text-caption text-ink-secondary">{t('offer.waitingProducer')}</p>
              <Button
                variant="ghost"
                className="!w-auto !text-destructive"
                loading={cancel.isPending}
                onClick={() => cancel.mutate()}
              >
                {t('offer.cancel')}
              </Button>
            </div>
          )}
        </div>
      ) : o.status === 'accepted' ? (
        <div className="border-t border-black/5 bg-surface px-page pt-3 safe-bottom">
          <Button
            icon={<ShoppingCart size={18} strokeWidth={2} />}
            onClick={() => void navigate({ to: '/cart' })}
          >
            {t('offer.goToCart')}
          </Button>
        </div>
      ) : null}
    </main>
  );
}
