import { formatFcfa } from '@bazila/shared';
import { useTranslation } from 'react-i18next';
import { emojiFor, REGION_LABEL, type ProductCard as Card } from '../lib/catalog-api.js';

interface Props {
  p: Card;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onAdd: () => void;
}

const base = () =>
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

/** Carte produit du catalogue (US-ACH-001) : photo ou pictogramme, badge BAZILA, prix, cœur, « + ». */
export function ProductCard({ p, onOpen, onToggleFavorite, onAdd }: Props) {
  const { t } = useTranslation();
  return (
    <article className="relative flex flex-col overflow-hidden rounded-card bg-surface shadow-card">
      <button
        type="button"
        onClick={onOpen}
        className="text-left"
        aria-label={`${p.name}, ${formatFcfa(p.pricePerKg)} par kg`}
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
          {p.certified ? (
            <span className="absolute left-2 top-2 rounded-pill bg-primary px-2 py-0.5 text-badge text-white">
              ✓ BAZILA
            </span>
          ) : null}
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
        </div>
      </button>
      <div className="flex items-center justify-between px-3 pb-3">
        <p className="text-title2 leading-none">
          {formatFcfa(p.pricePerKg, false)}{' '}
          <span className="text-caption font-semibold text-ink-secondary">FCFA/kg</span>
        </p>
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
        className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-pill bg-surface/90 text-lg shadow-card"
      >
        {p.isFavorite ? '❤️' : '🤍'}
      </button>
    </article>
  );
}
