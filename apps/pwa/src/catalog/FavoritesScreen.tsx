import { formatFcfa } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Bell, Heart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { TabBar } from '../components/TabBar.js';
import { toast } from '../components/Toast.js';
import { emojiFor, getFavorites } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { addToCart } from './cart-store.js';
import { useFavoriteToggle } from './useFavoriteToggle.js';

/** US-ACH-004 · Mes favoris, avec alerte de retour en stock. */
export function FavoritesScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const favs = useQuery({ queryKey: ['favorites'], queryFn: getFavorites });
  const toggle = useFavoriteToggle();
  const items = favs.data?.items ?? [];
  const unavailable = items.filter((p) => !p.available);

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <ScreenHeader
        title={t('favorites.title')}
        onBack={() => void navigate({ to: '/home' })}
        right={
          <span className="text-caption text-ink-secondary">
            {t('favorites.count', { n: items.length })}
          </span>
        }
      />
      {items.length === 0 && !favs.isPending ? (
        <div className="mt-16 text-center text-ink-secondary">
          <Heart size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('favorites.empty')}</p>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-cardgap">
          {items.map((p) => (
            <li
              key={p.id}
              className={`flex items-center gap-3 rounded-card bg-surface px-3 py-3 shadow-card ${p.available ? '' : 'opacity-70'}`}
            >
              <button
                type="button"
                onClick={() => void navigate({ to: '/products/$id', params: { id: p.id } })}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-button bg-primary-soft text-3xl"
                aria-label={p.name}
              >
                {emojiFor(p)}
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-bold">{p.name}</p>
                <p className="truncate text-caption text-ink-secondary">
                  {t('favorites.by', { name: p.producerName })}
                </p>
                <p className="text-body font-bold text-primary-dark">
                  {formatFcfa(p.pricePerKg, false)}{' '}
                  <span className="text-caption text-ink-secondary">FCFA/kg</span>
                </p>
                {!p.available ? (
                  <span className="mt-1 inline-block rounded-pill bg-bg px-2 py-0.5 text-badge text-ink-secondary">
                    {t('catalog.unavailable')}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  aria-label={t('catalog.removeFavorite')}
                  onClick={() => toggle.mutate(p)}
                >
                  <Heart
                    size={20}
                    strokeWidth={1.75}
                    className="fill-destructive text-destructive"
                  />
                </button>
                {p.available ? (
                  <button
                    type="button"
                    aria-label={t('catalog.addToCart')}
                    onClick={() => {
                      void addToCart(p, 1);
                      toast(t('catalog.addedToCart', { name: p.name }));
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-pill bg-primary text-xl font-bold text-white"
                  >
                    +
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {unavailable.length ? (
        <p className="mt-4 flex items-start gap-2 rounded-card bg-gold-soft px-4 py-3 text-caption text-ink">
          <Bell size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
          {t('favorites.restockAlert', { names: unavailable.map((p) => p.name).join(', ') })}
        </p>
      ) : null}
      <div className="pb-4" />
      <TabBar />
    </main>
  );
}
