import { formatFcfa } from '@bazila/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { expiresIn, type OfferDetail, type Party } from '../lib/offers-api.js';

const rel = (iso: string) => {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return "à l'instant";
  if (diff < 3_600_000) return `il y a ${Math.floor(diff / 60_000)} min`;
  const today = d.toDateString() === new Date().toDateString();
  return `${today ? "Aujourd'hui" : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

/** Fil de négociation façon chat : mes propositions à droite (vert), celles de l'autre partie à gauche. */
export function OfferThread({ offer, me }: { offer: OfferDetail; me: Party }) {
  const { t } = useTranslation();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  const other = me === 'buyer' ? offer.producer.name : offer.buyer.name;
  const left = expiresIn(offer.expiresAt);
  return (
    <div className="flex flex-col gap-3">
      {offer.messages.map((m) => {
        const mine = m.author === me;
        const total = m.pricePerKg !== null && m.qtyKg !== null ? m.pricePerKg * m.qtyKg : null;
        if (m.kind === 'accept' || m.kind === 'refuse' || m.kind === 'cancel')
          return (
            <p key={m.id} className="text-center text-caption text-ink-secondary">
              {t(`offer.event.${m.kind}`, { who: mine ? t('offer.you') : other })} ·{' '}
              {rel(m.createdAt)}
            </p>
          );
        return (
          <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[80%] rounded-card px-4 py-3 ${mine ? 'bg-primary text-white' : 'bg-bg text-ink'}`}
            >
              <p className={`text-caption ${mine ? 'text-white/80' : 'text-ink-secondary'}`}>
                {mine
                  ? m.kind === 'offer'
                    ? t('offer.myOffer')
                    : t('offer.myCounter')
                  : m.kind === 'offer'
                    ? t('offer.offerFrom', { name: other.split(' ')[0] })
                    : t('offer.counterFrom', { name: other.split(' ')[0] })}
              </p>
              <p className="text-title1 leading-tight">
                {formatFcfa(m.pricePerKg ?? 0, false)}{' '}
                <span className="text-body font-semibold">FCFA/kg</span>
              </p>
              {total !== null ? (
                <p className={`text-caption ${mine ? 'text-white/80' : 'text-ink-secondary'}`}>
                  {t('offer.forQty', { q: m.qtyKg })} = {formatFcfa(total)}
                </p>
              ) : null}
              <p className={`mt-1 text-[11px] ${mine ? 'text-white/70' : 'text-ink-secondary'}`}>
                {rel(m.createdAt)}
              </p>
            </div>
          </div>
        );
      })}
      {offer.status === 'open' || offer.status === 'countered' ? (
        <p
          className={`rounded-card px-4 py-2 text-center text-caption ${left ? 'bg-gold-soft text-ink' : 'bg-destructive-soft text-destructive'}`}
        >
          {left ? t('offer.expiresIn', { t: left }) : t('offer.expired')}
        </p>
      ) : null}
    </div>
  );
}
