import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  Ellipsis,
  Heart,
  MapPin,
  Minus,
  Plus,
  ShoppingCart,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '../components/Toast.js';
import { emojiFor, getProduct, REGION_LABEL } from '../lib/catalog-api.js';
import { daysLeft, discountBadge, shortDate } from '../lib/promo.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getPublicSettings } from '../lib/session-api.js';
import { avatarSrc } from '../lib/users-api.js';
import { addToCart } from './cart-store.js';
import { CreateOfferSheet } from '../offers/CreateOfferSheet.js';
import { ReportSheet } from './ReportSheet.js';
import { useFavoriteToggle } from './useFavoriteToggle.js';

const base = () =>
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

/** US-ACH-003 · Fiche produit. */
export function ProductScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const { id } = useParams({ from: '/products/$id' });
  const product = useQuery({ queryKey: ['product', id], queryFn: () => getProduct(id) });
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: getPublicSettings,
    staleTime: 3_600_000,
  });
  const fav = useFavoriteToggle();
  const [qty, setQty] = useState(5);
  const [offerOpen, setOfferOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const p = product.data;
  if (product.isError)
    return (
      <main className="flex h-full items-center justify-center bg-surface px-page text-center text-body text-ink-secondary">
        {t('product.notFound')}
      </main>
    );
  if (!p) return <main className="h-full bg-surface" />;
  const max = Math.max(1, p.quantityKg);
  const q = Math.min(qty, max);
  const canNegotiate = p.quantityKg >= (settings.data?.negotiationMinKg ?? 50);
  const promo = p.promo ?? null;
  const left = promo ? daysLeft(promo.until) : 0;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface safe-bottom">
      <div className="relative flex aspect-[4/3] items-center justify-center bg-primary-soft">
        {p.photoUrls[0] ? (
          <img src={`${base()}${p.photoUrls[0]}`} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="text-[120px]" aria-hidden>
            {emojiFor(p)}
          </span>
        )}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-page safe-top">
          <button
            type="button"
            aria-label={t('common.back')}
            onClick={() => (history.length > 1 ? history.back() : void navigate({ to: '/home' }))}
            className="mt-2 flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface/90 shadow-card"
          >
            <ArrowLeft size={20} strokeWidth={1.75} />
          </button>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              aria-pressed={p.isFavorite}
              aria-label={p.isFavorite ? t('catalog.removeFavorite') : t('catalog.addFavorite')}
              onClick={() => fav.mutate(p)}
              className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface/90 shadow-card"
            >
              <Heart
                size={20}
                strokeWidth={1.75}
                className={p.isFavorite ? 'fill-destructive text-destructive' : ''}
              />
            </button>
            <button
              type="button"
              aria-label={t('product.more')}
              aria-haspopup="dialog"
              onClick={() => setMoreOpen(true)}
              className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface/90 shadow-card"
            >
              <Ellipsis size={20} strokeWidth={1.75} />
            </button>
          </div>
        </div>
        {p.certified ? (
          <span className="absolute bottom-3 left-page flex items-center gap-1 rounded-pill bg-primary px-3 py-1 text-badge text-white">
            <BadgeCheck size={14} strokeWidth={2} aria-hidden /> {t('product.certified')}
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-4 px-page pt-4">
        {p.producer.blockedByMe ? (
          <p
            role="note"
            className="flex items-start gap-2 rounded-card bg-bg px-4 py-3 text-caption text-ink-secondary"
          >
            <Ban size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
            {t('product.blockedBanner')}
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-title1">{p.name}</h1>
            <p className="flex items-center gap-1 text-body text-ink-secondary">
              <MapPin size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />{' '}
              {[p.commune, p.region ? REGION_LABEL[p.region] : null].filter(Boolean).join(', ')}
            </p>
            <p className="mt-1 text-body">
              {p.ratingAvg !== null ? (
                <>
                  <span className="text-gold">{'★'.repeat(Math.round(p.ratingAvg))}</span>{' '}
                  <strong>{p.ratingAvg.toFixed(1)}</strong>{' '}
                  <span className="text-ink-secondary">
                    ({t('product.reviews', { n: p.ratingCount })})
                  </span>
                </>
              ) : (
                <span className="text-ink-secondary">{t('product.noReviews')}</span>
              )}
            </p>
          </div>
          <div className="shrink-0 text-right">
            {promo ? (
              <p className="text-body text-ink-secondary">
                <s>{formatFcfa(promo.regularPricePerKg, false)}</s>{' '}
                <span className="rounded-pill bg-destructive px-2 py-0.5 text-badge text-white">
                  {discountBadge(promo.discountPct)}
                </span>
              </p>
            ) : null}
            <p className={`text-price leading-none ${promo ? 'text-destructive' : ''}`}>
              {formatFcfa(p.pricePerKg, false)}
            </p>
            <p className="text-caption text-ink-secondary">FCFA / kg</p>
          </div>
        </div>

        {promo ? (
          <section className="rounded-card bg-destructive-soft px-4 py-3" role="note">
            <p className="text-body font-bold text-destructive">
              {t('product.promo', { pct: discountBadge(promo.discountPct) })} ·{' '}
              {left <= 1 ? t('catalog.lastDay') : t('catalog.endsIn', { count: left })}
            </p>
            <p className="text-caption text-ink-secondary">
              {t('product.promoUntil', { date: shortDate(promo.until) })}
            </p>
            {promo.note ? <p className="mt-1 text-body">« {promo.note} »</p> : null}
          </section>
        ) : null}
        {p.harvestedAt ? (
          <p className="text-body text-ink-secondary">
            {t('product.harvested', { date: shortDate(p.harvestedAt) })}
          </p>
        ) : null}

        <section className="flex items-center gap-3 rounded-card bg-bg px-4 py-3">
          <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-pill bg-primary text-title2 text-white">
            {p.producer.avatarUrl ? (
              <img
                src={avatarSrc(p.producer.avatarUrl) ?? ''}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              p.producer.initial
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-bold">{p.producer.name}</p>
            <p className="text-caption text-ink-secondary">
              {t('product.producerSince', { n: p.producer.yearsOnBazila })}
            </p>
          </div>
          {p.producer.verified ? (
            <span className="flex items-center gap-1 rounded-pill bg-primary-soft px-2.5 py-1 text-badge text-primary-dark">
              <BadgeCheck size={14} strokeWidth={2} aria-hidden /> {t('product.verified')}
            </span>
          ) : null}
        </section>

        <div className="grid grid-cols-2 gap-cardgap">
          <div className="rounded-card bg-primary-soft px-4 py-3">
            <p className="text-badge uppercase text-ink-secondary">{t('product.available')}</p>
            <p className="text-title2">
              {p.available
                ? `${p.quantityKg.toLocaleString('fr-FR')} kg`
                : t('catalog.unavailable')}
            </p>
          </div>
          <div className="rounded-card bg-bg px-4 py-3">
            <p className="text-badge uppercase text-ink-secondary">{t('product.delivery')}</p>
            <p className="text-title2">
              {p.deliveryAvailable
                ? p.deliveryDelay
                : p.pickupAvailable
                  ? t('product.pickupOnly')
                  : '—'}
            </p>
          </div>
        </div>

        {p.description ? <p className="text-body text-ink-secondary">{p.description}</p> : null}

        {canNegotiate && p.available ? (
          <section className="flex items-center gap-3 rounded-card border border-gold/40 bg-gold-soft px-4 py-3">
            <div className="flex-1">
              <p className="text-body font-bold">{t('product.pro')}</p>
              <p className="text-caption text-ink-secondary">
                {t('product.proHint', { n: settings.data?.negotiationMinKg ?? 50 })}
              </p>
            </div>
            <button
              type="button"
              className="rounded-pill bg-gold px-4 py-2 text-caption font-bold text-ink"
              onClick={() => setOfferOpen(true)}
            >
              {t('product.negotiate')}
            </button>
          </section>
        ) : null}
      </div>

      <div className="sticky bottom-0 mt-auto flex items-center gap-3 border-t border-black/5 bg-surface px-page pt-3 safe-bottom">
        <div className="flex items-center gap-2 rounded-card bg-bg px-2 py-1.5">
          <button
            type="button"
            aria-label="−"
            className="flex h-10 w-10 items-center justify-center rounded-pill bg-surface"
            onClick={() => setQty((v) => Math.max(1, Math.min(v, max) - 1))}
            disabled={!p.available}
          >
            <Minus size={18} strokeWidth={2} />
          </button>
          <span className="min-w-[44px] text-center text-title2 tabular-nums">{q}</span>
          <button
            type="button"
            aria-label="+"
            className="flex h-10 w-10 items-center justify-center rounded-pill bg-surface"
            onClick={() => setQty((v) => Math.min(max, v + 1))}
            disabled={!p.available || q >= max}
          >
            <Plus size={18} strokeWidth={2} />
          </button>
        </div>
        <Button
          icon={<ShoppingCart size={18} strokeWidth={2} />}
          disabled={!p.available}
          onClick={() => {
            void addToCart(p, q);
            toast(t('product.added', { q, name: p.name }));
            // L'ajout clôt l'action sur ce produit : retour à l'écran précédent (demande du propriétaire, #3)
            if (history.length > 1) history.back();
            else void navigate({ to: '/home' });
          }}
        >
          {t('catalog.addToCart')}
        </Button>
      </div>
      <CreateOfferSheet
        product={p}
        minKg={settings.data?.negotiationMinKg ?? 50}
        open={offerOpen}
        onClose={() => setOfferOpen(false)}
      />
      <ReportSheet product={p} open={moreOpen} onClose={() => setMoreOpen(false)} />
    </main>
  );
}
