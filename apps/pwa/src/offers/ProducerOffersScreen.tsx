import { formatFcfa } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Bell, Handshake, Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ProducerTabBar } from '../components/ProducerTabBar.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import {
  getProducerOffers,
  producerAccept,
  producerRefuse,
  STATUS_LABEL,
  type OfferDto,
} from '../lib/offers-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-PROD-007 · Offres reçues : cartes avec Refuser / Contre-offre / Accepter, puis historique. */
export function ProducerOffersScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['offers', 'producer'],
    queryFn: getProducerOffers,
    refetchInterval: 20_000,
  });
  const inv = (msg: string) => {
    void qc.invalidateQueries({ queryKey: ['offers'] });
    void qc.invalidateQueries({ queryKey: ['producer'] });
    toast(msg);
  };
  const accept = useMutation({
    mutationFn: producerAccept,
    onSuccess: () => inv(t('offer.acceptedProducer')),
  });
  const refuse = useMutation({
    mutationFn: producerRefuse,
    onSuccess: () => inv(t('offer.refused')),
  });
  const d = q.data;

  const Card = ({ o }: { o: OfferDto }) => {
    const active = o.status === 'open' || o.status === 'countered';
    const myTurn = o.turn === 'producer';
    return (
      <li
        className={`rounded-card bg-surface p-4 shadow-card ${o.isNew ? 'ring-2 ring-gold' : ''}`}
      >
        <button
          type="button"
          className="flex w-full items-start gap-3 text-left"
          onClick={() => void navigate({ to: '/producer/offers/$id', params: { id: o.id } })}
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
              {t('offer.demand', { q: o.qtyKg.toLocaleString('fr-FR') })}
            </span>
          </span>
          {o.isNew && active ? (
            <span className="flex items-center gap-1 rounded-pill bg-gold-soft px-2.5 py-1 text-badge text-ink">
              <Bell size={14} strokeWidth={1.75} aria-hidden /> {t('offer.new')}
            </span>
          ) : !active ? (
            <span className="rounded-pill bg-bg px-2.5 py-1 text-badge text-ink-secondary">
              {STATUS_LABEL[o.status]}
            </span>
          ) : null}
        </button>
        <div className="mt-3 grid grid-cols-2 gap-cardgap">
          <div>
            <p className="text-badge uppercase text-ink-secondary">{t('offer.buyer')}</p>
            <p className="text-body font-semibold">{o.buyer.name}</p>
            <p className="text-caption text-ink-secondary">
              {o.buyer.rating ? `${o.buyer.rating} · ` : ''}
              {t('offer.purchases', { n: o.buyer.purchases })}
            </p>
          </div>
          <div className="text-right">
            <p className="text-badge uppercase text-ink-secondary">
              {o.currentBy === 'buyer' ? t('offer.proposed') : t('offer.yourCounter')}
            </p>
            <p className="text-title1 leading-none">
              {formatFcfa(o.currentPricePerKg, false)}{' '}
              <span className="text-caption font-semibold text-ink-secondary">FCFA/kg</span>
            </p>
            <p className="text-caption text-ink-secondary">
              {t('offer.vsYourPrice', { p: formatFcfa(o.listPricePerKg, false) })}
            </p>
          </div>
        </div>
        {active && myTurn ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              className="rounded-button bg-destructive-soft py-2.5 text-caption font-bold text-destructive"
              onClick={() => refuse.mutate(o.id)}
            >
              {t('offer.refuse')}
            </button>
            <button
              type="button"
              className="rounded-button bg-bg py-2.5 text-caption font-bold text-ink"
              onClick={() => void navigate({ to: '/producer/offers/$id', params: { id: o.id } })}
            >
              {t('offer.counter')}
            </button>
            <button
              type="button"
              className="rounded-button bg-primary py-2.5 text-caption font-bold text-white"
              onClick={() => accept.mutate(o.id)}
            >
              {t('offer.accept')}
            </button>
          </div>
        ) : active ? (
          <p className="mt-3 text-center text-caption text-ink-secondary">
            {t('offer.waitingBuyer')}
          </p>
        ) : null}
      </li>
    );
  };

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader title={t('poffers.title')} />
      {d && d.open.length === 0 && d.closed.length === 0 ? (
        <div className="mt-16 text-center text-ink-secondary">
          <Handshake size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('poffers.empty')}</p>
        </div>
      ) : (
        <>
          <ul className="mt-4 flex flex-col gap-cardgap">
            {(d?.open ?? []).map((o) => (
              <Card key={o.id} o={o} />
            ))}
          </ul>
          {d?.closed.length ? (
            <>
              <h2 className="mt-6 text-caption font-bold uppercase tracking-wide text-ink-secondary">
                {t('poffers.closed')}
              </h2>
              <ul className="mt-2 flex flex-col gap-cardgap pb-4">
                {d.closed.map((o) => (
                  <Card key={o.id} o={o} />
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
      <ProducerTabBar />
    </main>
  );
}
