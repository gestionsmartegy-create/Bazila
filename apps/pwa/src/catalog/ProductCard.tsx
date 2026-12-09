import { BadgeCheck, Heart } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { useTranslation } from 'react-i18next';
import { emojiFor, REGION_LABEL, type ProductCard as Card } from '../lib/catalog-api.js';
import { daysLeft, discountBadge } from '../lib/promo.js';

interface Props {
  p: Card;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onAdd: () => void;
  /** Largeur fixe pour les listes horizontales (section Promotions). */
  className?: string;
}

const base = () =>
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

/** Carte produit du catalogue (US-ACH-001) : photo ou pictogramme, badge BAZILA, prix, cœur, « + ». */
export function ProductCard({ p, onOpen, onToggleFavorite, onAdd, className = '' }: Props) {
  const { t } = useTranslation();
  const promo = p.promo ?? null;
  const left = promo ? daysLeft(promo.until) : 0;
  return (
    <article
      className={`relative flex flex-col overflow-hidden rounded-card bg-surface shadow-card ${className}`}
    >
      <button
        type="button"
        onClick={onOpen}
        className="text-left"
        aria-label={
          promo
            ? `${p.name}, ${formatFcfa(p.pricePerKg)} par kg au lieu de ${formatFcfa(promo.regularPricePerKg)}`
            : `${p.name}, ${formatFcfa(p.pricePerKg)} par kg`
        }
      >
        <div className="relative flex aspect-square items-center justify-center bg-primary-soft">
          {p.photoUrl ? (
            <img
              src={`${base()}${p.photoUrl}`}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-[56px]" aria-hidden>
              {emojiFor(p)}
            </span>
          )}
          <span className="absolute left-2 top-2 flex flex-col items-start gap-1">
            {promo ? (
              <span className="rounded-pill bg-destructive px-2 py-0.5 text-badge text-white">
                {discountBadge(promo.discountPct)}
              </span>
            ) : null}
            {p.certified ? (
              <span className="flex items-center gap-1 rounded-pill bg-primary px-2 py-0.5 text-badge text-white">
                <BadgeCheck size={12} strokeWidth={2.25} aria-hidden /> BAZILA
              </span>
            ) : null}
          </span>
          {!p.available ? (
            <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-1 text-center text-badge text-white">
              {t('catalog.unavailable')}
            </span>
          ) : null}
        </div>
        <div className="px-3 pb-2 pt-2.5">
          <h3 className="truncate text-body font-bold">{p.name}</h3>
          <p className="truncate text-caption text-ink-secondary">
            {p.commune ?? (p.region ? REGION_LABEL[p.region] : '')}
          </p>
          {promo ? (
            <p className="truncate text-caption font-semibold text-destructive">
              {left <= 1 ? t('catalog.lastDay') : t('catalog.endsIn', { count: left })}
            </p>
          ) : null}
        </div>
      </button>
      <div className="flex items-center justify-between px-3 pb-3">
        <div className="min-w-0">
          {promo ? (
            <p className="text-caption text-ink-secondary">
              <s>{formatFcfa(promo.regularPricePerKg)}</s>
            </p>
          ) : null}
          <p className={`text-title2 leading-none ${promo ? 'text-destructive' : ''}`}>
            {formatFcfa(p.pricePerKg, false)}{' '}
            <span className="text-caption font-semibold text-ink-secondary">FCFA/kg</span>
          </p>
        </div>
        <button
          type="button"
          aria-label={t('catalog.addToCart')}
          disabled={!p.available}
          onClick={onAdd}
          className="flex h-9 w-9 items-center justify-center rounded-pill bg-primary text-xl font-bold text-white active:bg-primary-dark disabled:bg-primary-muted"
        >
          +
        </button>
      </div>
      <button
        type="button"
        aria-pressed={p.isFavorite}
        aria-label={p.isFavorite ? t('catalog.removeFavorite') : t('catalog.addFavorite')}
        onClick={onToggleFavorite}
        className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-pill bg-surface/90 shadow-card"
      >
        <Heart
          size={18}
          strokeWidth={1.75}
          aria-hidden
          className={p.isFavorite ? 'fill-destructive text-destructive' : 'text-ink-secondary'}
        />
      </button>
    </article>
  );
}
