import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  expiresIn,
  getProducerOffer,
  producerAccept,
  producerCounter,
  producerRefuse,
  STATUS_LABEL,
} from '../lib/offers-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { REGION_LABEL } from '../lib/catalog-api.js';
import { OfferThread } from './OfferThread.js';
import { PriceStepper } from './PriceStepper.js';

/** US-PROD-008 · Négociation détaillée côté producteur. */
export function ProducerOfferDetailScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const offer = useQuery({
    queryKey: ['offer', 'producer', id],
    queryFn: () => getProducerOffer(id),
    refetchInterval: 15_000,
  });
  const [price, setPrice] = useState<number | null>(null);
  const o = offer.data;
  useEffect(() => {
    if (o && price === null)
      setPrice(Math.round((o.currentPricePerKg + o.listPricePerKg) / 2 / 5) * 5);
  }, [o, price]);
  const done = (msg: string) => {
    void qc.invalidateQueries({ queryKey: ['offer'] });
    void qc.invalidateQueries({ queryKey: ['offers'] });
    void qc.invalidateQueries({ queryKey: ['producer'] });
    toast(msg);
  };
  const counter = useMutation({
    mutationFn: (p: number) => producerCounter(id, p),
    onSuccess: () => done(t('offer.sent')),
  });
  const accept = useMutation({
    mutationFn: () => producerAccept(id),
    onSuccess: () => done(t('offer.acceptedProducer')),
  });
  const refuse = useMutation({
    mutationFn: () => producerRefuse(id),
    onSuccess: () => done(t('offer.refused')),
  });
  if (!o) return <main className="h-full bg-surface" />;
  const active = o.status === 'open' || o.status === 'countered';
  const myTurn = o.turn === 'producer';
  const left = expiresIn(o.expiresAt);

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('offer.fromBuyer', { name: o.buyer.name })}
        onBack={() => void navigate({ to: '/producer/offers' })}
      />
      <p className="text-caption text-ink-secondary">
        {o.product?.name} · {o.qtyKg.toLocaleString('fr-FR')} kg
      </p>

      <div className="mt-4 grid grid-cols-2 gap-cardgap">
        <div className="rounded-card bg-gold-soft px-4 py-3">
          <p className="text-badge uppercase text-ink-secondary">
            {o.currentBy === 'buyer' ? t('offer.proposed') : t('offer.yourCounter')}
          </p>
          <p className="text-title1 leading-tight">
            {formatFcfa(o.currentPricePerKg, false)}{' '}
            <span className="text-caption font-semibold text-ink-secondary">FCFA/kg</span>
          </p>
        </div>
        <div className="rounded-card bg-bg px-4 py-3">
          <p className="text-badge uppercase text-ink-secondary">{t('offer.yourPrice')}</p>
          <p className="text-title1 leading-tight">
            {formatFcfa(o.listPricePerKg, false)}{' '}
            <span className="text-caption font-semibold text-ink-secondary">FCFA/kg</span>
          </p>
        </div>
        <div className="rounded-card bg-bg px-4 py-2">
          <p className="text-badge uppercase text-ink-secondary">{t('offer.totalOffered')}</p>
          <p className="text-body font-bold">{formatFcfa(o.currentPricePerKg * o.qtyKg)}</p>
        </div>
        <div className="rounded-card bg-bg px-4 py-2">
          <p className="text-badge uppercase text-ink-secondary">{t('offer.totalAsked')}</p>
          <p className="text-body font-bold">{formatFcfa(o.listPricePerKg * o.qtyKg)}</p>
        </div>
      </div>

      <section className="mt-4 flex items-center gap-3 rounded-card bg-bg px-4 py-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-pill bg-info text-title2 text-white">
          {o.buyer.initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold">{o.buyer.name}</p>
          <p className="text-caption text-ink-secondary">
            {o.buyer.rating ? `★ ${o.buyer.rating} · ` : ''}
            {t('offer.purchases', { n: o.buyer.purchases })}
            {o.buyer.region ? ` · ${REGION_LABEL[o.buyer.region] ?? o.buyer.region}` : ''}
          </p>
        </div>
        {o.buyer.verified ? (
          <span className="rounded-pill bg-primary-soft px-2.5 py-1 text-badge text-primary-dark">
            ✓ {t('product.verified')}
          </span>
        ) : null}
      </section>

      {active ? (
        <p
          className={`mt-3 rounded-card px-4 py-2 text-center text-caption ${left ? 'bg-gold-soft text-ink' : 'bg-destructive-soft text-destructive'}`}
        >
          {left ? t('offer.expiresIn', { t: left }) : t('offer.expired')}
        </p>
      ) : (
        <p className="mt-3 rounded-card bg-bg px-4 py-2 text-center text-caption text-ink-secondary">
          {STATUS_LABEL[o.status]}
        </p>
      )}

      <section className="mt-4">
        <h2 className="text-caption font-bold uppercase tracking-wide text-ink-secondary">
          {t('offer.history')}
        </h2>
        <div className="mt-2">
          <OfferThread offer={o} me="producer" />
        </div>
      </section>

      {active && myTurn ? (
        <section className="mt-4 rounded-card bg-bg px-4 py-4">
          <p className="text-body font-bold">{t('offer.proposeCounter')}</p>
          <div className="mt-2">
            <PriceStepper
              value={price ?? o.listPricePerKg}
              onChange={setPrice}
              label={t('offer.counterPrice')}
            />
          </div>
          <p className="mt-1 text-caption text-ink-secondary">
            {t('offer.counterTotal', {
              total: formatFcfa((price ?? o.listPricePerKg) * o.qtyKg),
              q: o.qtyKg.toLocaleString('fr-FR'),
            })}
          </p>
        </section>
      ) : null}

      <div className="mt-auto flex flex-col gap-2 pt-5">
        {active && myTurn ? (
          <>
            <Button icon="✓" loading={accept.isPending} onClick={() => accept.mutate()}>
              {t('offer.acceptWith', { total: formatFcfa(o.currentPricePerKg * o.qtyKg) })}
            </Button>
            <Button
              variant="secondary"
              icon="↩"
              loading={counter.isPending}
              disabled={price === null || price === o.currentPricePerKg}
              onClick={() => price !== null && counter.mutate(price)}
            >
              {t('offer.counterWith', { p: formatFcfa(price ?? o.listPricePerKg) })}
            </Button>
            <Button
              variant="destructive"
              icon="✕"
              loading={refuse.isPending}
              onClick={() => refuse.mutate()}
            >
              {t('offer.refuse')}
            </Button>
          </>
        ) : active ? (
          <p className="text-center text-caption text-ink-secondary">{t('offer.waitingBuyer')}</p>
        ) : null}
      </div>
    </main>
  );
}
