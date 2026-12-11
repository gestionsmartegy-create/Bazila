import { Heart, MapPin, Search, SearchX, SlidersHorizontal, Volume2 } from 'lucide-react';
import { CATEGORY_LABELS, ProductCategory } from '@bazila/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { OfflineBanner } from '../components/OfflineBanner.js';
import { BellButton } from '../components/BellButton.js';
import { TabBar } from '../components/TabBar.js';
import { toast } from '../components/Toast.js';
import {
  CATEGORY_EMOJI,
  getCategories,
  getPromotions,
  searchProducts,
  REGION_LABEL,
  type ProductCard as Card,
} from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getAccessToken } from '../lib/session.js';
import { getMe } from '../lib/users-api.js';
import { addToCart } from './cart-store.js';
import { activeFilterCount, setFilters, useFilters } from './filters-store.js';
import { ProductCard } from './ProductCard.js';
import { useFavoriteToggle } from './useFavoriteToggle.js';

/** US-ACH-001 · Catalogue produits : en-tête, recherche, catégories, grille 2 colonnes, pagination infinie. */
export function CatalogScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const filters = useFilters();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: Boolean(getAccessToken()) });
  const categories = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: getCategories,
    staleTime: 300_000,
  });
  const promotions = useQuery({
    queryKey: ['catalog', 'promotions'],
    queryFn: getPromotions,
    staleTime: 60_000,
  });
  const fav = useFavoriteToggle();
  const pages = useInfiniteQuery({
    queryKey: ['catalog-pages', filters],
    queryFn: ({ pageParam }) => searchProducts(filters, pageParam, 20),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
  });
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (e) =>
        e[0]?.isIntersecting &&
        pages.hasNextPage &&
        !pages.isFetchingNextPage &&
        void pages.fetchNextPage(),
      { rootMargin: '400px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [pages]);

  const items = pages.data?.pages.flatMap((p) => p.items) ?? [];
  const total = pages.data?.pages[0]?.total ?? 0;
  const nFilters = activeFilterCount(filters);
  const selectedCat = filters.categories?.length === 1 ? filters.categories[0] : null;
  const toggleCat = (c: ProductCategory) =>
    setFilters({ ...filters, categories: selectedCat === c ? [] : [c] });
  const region = me.data?.region ? REGION_LABEL[me.data.region] : 'Dakar';
  const promoItems = promotions.data?.items ?? [];
  const cardProps = (p: Card) => ({
    p,
    onOpen: () => void navigate({ to: '/products/$id', params: { id: p.id } }),
    onToggleFavorite: () => fav.mutate(p),
    onAdd: () => {
      void addToCart(p, 1);
      toast(t('catalog.addedToCart', { name: p.name }));
    },
  });

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top">
      <OfflineBanner />
      <header className="mt-3 flex items-start justify-between">
        <div>
          <p className="flex items-center gap-1 text-caption text-ink-secondary">
            <MapPin size={14} strokeWidth={1.75} aria-hidden /> {region}, Sénégal
          </p>
          <h1 className="text-title1">
            {t('catalog.hello')} {me.data?.firstName ?? ''}
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label={t('common.listen')}
            className="flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
          >
            <Volume2 size={20} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={t('favorites.title')}
            onClick={() => void navigate({ to: '/favorites' })}
            className="relative flex h-iconbtn w-iconbtn items-center justify-center rounded-pill bg-surface shadow-card"
          >
            <Heart size={20} strokeWidth={1.75} aria-hidden />
          </button>
          {getAccessToken() ? (
            <BellButton />
          ) : (
            <button
              type="button"
              onClick={() => void navigate({ to: '/onboarding/role' })}
              className="flex h-iconbtn items-center rounded-pill bg-primary px-4 text-body font-semibold text-white shadow-card"
            >
              {t('catalog.signIn')}
            </button>
          )}
        </div>
      </header>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => void navigate({ to: '/search' })}
          className="flex h-12 flex-1 items-center gap-2 rounded-card bg-surface px-4 text-body text-ink-secondary shadow-card"
        >
          <Search size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />{' '}
          <span className="truncate">{filters.q || t('catalog.searchPlaceholder')}</span>
        </button>
        <button
          type="button"
          aria-label={t('catalog.filters')}
          onClick={() => void navigate({ to: '/search' })}
          className="relative flex h-12 w-12 items-center justify-center rounded-card bg-primary text-white"
        >
          <SlidersHorizontal size={20} strokeWidth={1.75} aria-hidden />
          {nFilters ? (
            <span className="absolute -right-1 -top-1 min-w-[18px] rounded-pill bg-gold px-1 text-center text-[10px] font-bold leading-[18px] text-ink">
              {nFilters}
            </span>
          ) : null}
        </button>
      </div>

      {promoItems.length ? (
        <section className="mt-5" aria-labelledby="promotions-title">
          <h2 id="promotions-title" className="text-body font-bold">
            {t('catalog.promotions')}
          </h2>
          <p className="text-caption text-ink-secondary">{t('catalog.promotionsHint')}</p>
          <div className="-mx-page mt-2 flex gap-cardgap overflow-x-auto px-page pb-1">
            {promoItems.map((p) => (
              <ProductCard key={p.id} {...cardProps(p)} className="w-40 shrink-0" />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('catalog.categories')}</h2>
        <div className="-mx-page mt-2 flex gap-2 overflow-x-auto px-page pb-1">
          {ProductCategory.options.map((c) => {
            const on = selectedCat === c;
            const count = categories.data?.find((x) => x.key === c)?.count;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => toggleCat(c)}
                className={`flex shrink-0 items-center gap-1.5 rounded-pill px-3.5 py-2 text-body font-semibold ${on ? 'bg-primary text-white' : 'bg-surface text-ink shadow-card'}`}
              >
                <span aria-hidden>{CATEGORY_EMOJI[c]}</span> {CATEGORY_LABELS[c]}
                {count !== undefined ? (
                  <span className={`text-caption ${on ? 'text-white/80' : 'text-ink-secondary'}`}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5 pb-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-body font-bold">{t('catalog.available')}</h2>
          <p className="text-caption text-ink-secondary">
            {pages.isPending ? '…' : t('catalog.results', { n: total })}
          </p>
        </div>
        {pages.isError ? (
          <p className="mt-4 rounded-card bg-destructive-soft px-4 py-3 text-body text-destructive">
            {t('catalog.error')}
          </p>
        ) : items.length === 0 && !pages.isPending ? (
          <div className="mt-8 text-center text-ink-secondary">
            <SearchX
              size={40}
              strokeWidth={1.5}
              className="mx-auto text-ink-secondary"
              aria-hidden
            />
            <p className="mt-2 text-body">{t('catalog.empty')}</p>
            {nFilters || filters.q ? (
              <button
                type="button"
                className="mt-3 text-body font-semibold text-primary"
                onClick={() => setFilters({})}
              >
                {t('search.reset')}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-cardgap">
            {items.map((p) => (
              <ProductCard key={p.id} {...cardProps(p)} />
            ))}
            {pages.isPending
              ? Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="aspect-[3/4] animate-pulse rounded-card bg-surface" />
                ))
              : null}
          </div>
        )}
        <div ref={sentinel} className="h-6" />
        {pages.isFetchingNextPage ? (
          <p className="text-center text-caption text-ink-secondary">…</p>
        ) : null}
      </section>
      <TabBar />
    </main>
  );
}
