import { CATEGORY_LABELS, ProductCategory, Region, SENEGAL_REGIONS } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Award, MapPin, Search, Store, Truck, Volume2, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toggle } from '../components/Toggle.js';
import {
  CATEGORY_EMOJI,
  countProducts,
  searchProducts,
  type CatalogFilters,
} from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { setFilters, useFilters } from './filters-store.js';

const QTY_STEPS = [
  { label: '< 100 kg', value: undefined },
  { label: '100–500 kg', value: 100 },
  { label: '500 kg–1 t', value: 500 },
  { label: '> 1 tonne', value: 1000 },
] as const;
const PRICE_MAX = 2000;

function useDebounced<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

/** US-ACH-002 · Recherche & filtres : compteur de résultats en direct, réinitialisation, filtres conservés. */
export function SearchScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const saved = useFilters();
  const [f, setF] = useState<CatalogFilters>(saved);
  const debounced = useDebounced(f);
  const count = useQuery({
    queryKey: ['catalog', 'count', debounced],
    queryFn: () => countProducts(debounced),
    placeholderData: (prev) => prev,
  });
  const suggestions = useQuery({
    queryKey: ['catalog', 'suggest', debounced.q],
    queryFn: () => searchProducts({ q: debounced.q }, 0, 5),
    enabled: Boolean(debounced.q && debounced.q.length >= 2),
  });

  const toggleIn = <T,>(arr: T[] | undefined, v: T) =>
    arr?.includes(v) ? arr.filter((x) => x !== v) : [...(arr ?? []), v];
  const apply = () => {
    setFilters(f);
    void navigate({ to: '/home' });
  };
  const pMin = f.priceMin ?? 0;
  const pMax = f.priceMax ?? PRICE_MAX;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <header className="mt-4 flex items-center gap-3">
        <button
          type="button"
          aria-label={t('common.back')}
          onClick={() => void navigate({ to: '/home' })}
          className="flex h-iconbtn w-iconbtn shrink-0 items-center justify-center rounded-pill bg-bg"
        >
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
        </button>
        <div className="flex h-12 flex-1 items-center gap-2 rounded-card bg-bg px-4">
          <Search
            size={18}
            strokeWidth={1.75}
            aria-hidden
            className="shrink-0 text-ink-secondary"
          />
          <input
            autoFocus
            value={f.q ?? ''}
            onChange={(e) => setF({ ...f, q: e.target.value })}
            placeholder={t('catalog.searchPlaceholder')}
            className="w-full bg-transparent text-body outline-none"
            aria-label={t('search.field')}
            enterKeyHint="search"
            onKeyDown={(e) => e.key === 'Enter' && apply()}
          />
          {f.q ? (
            <button
              type="button"
              aria-label={t('common.clear')}
              onClick={() => setF({ ...f, q: '' })}
              className="text-ink-secondary"
            >
              <X size={18} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-label={t('common.listen')}
          className="flex h-iconbtn w-iconbtn shrink-0 items-center justify-center rounded-pill bg-surface text-ink-secondary shadow-card"
        >
          <Volume2 size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </header>

      {suggestions.data?.items.length ? (
        <ul className="mt-2 divide-y divide-black/5 rounded-card bg-bg">
          {suggestions.data.items.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-body"
                onClick={() => void navigate({ to: '/products/$id', params: { id: s.id } })}
              >
                <span aria-hidden>{CATEGORY_EMOJI[s.category]}</span> {s.name}{' '}
                <span className="ml-auto text-caption text-ink-secondary">{s.producerName}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('catalog.categories')}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {ProductCategory.options.map((c) => {
            const on = f.categories?.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => setF({ ...f, categories: toggleIn(f.categories, c) })}
                className={`rounded-pill px-3.5 py-2 text-body font-semibold ${on ? 'bg-primary text-white' : 'bg-bg'}`}
              >
                {CATEGORY_LABELS[c]}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('search.price')}</h2>
        <div className="mt-2 flex items-center gap-3">
          <label className="flex-1">
            <span className="sr-only">{t('search.priceMin')}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={pMax}
              step={50}
              value={pMin}
              onChange={(e) =>
                setF({
                  ...f,
                  priceMin: Math.max(0, Math.min(Number(e.target.value) || 0, pMax)) || undefined,
                })
              }
              className="h-12 w-full rounded-card bg-bg px-4 text-body"
            />
          </label>
          <span className="text-ink-secondary">—</span>
          <label className="flex-1">
            <span className="sr-only">{t('search.priceMax')}</span>
            <input
              type="number"
              inputMode="numeric"
              min={pMin}
              step={50}
              value={pMax}
              onChange={(e) =>
                setF({
                  ...f,
                  priceMax:
                    Number(e.target.value) >= PRICE_MAX
                      ? undefined
                      : Math.max(pMin, Number(e.target.value) || 0),
                })
              }
              className="h-12 w-full rounded-card bg-bg px-4 text-body"
            />
          </label>
        </div>
        <div className="relative mt-3 h-8">
          <input
            type="range"
            min={0}
            max={PRICE_MAX}
            step={50}
            value={pMin}
            aria-label={t('search.priceMin')}
            onChange={(e) =>
              setF({ ...f, priceMin: Math.min(Number(e.target.value), pMax - 50) || undefined })
            }
            className="pointer-events-none absolute inset-0 w-full appearance-none bg-transparent accent-primary [&::-webkit-slider-thumb]:pointer-events-auto"
          />
          <input
            type="range"
            min={0}
            max={PRICE_MAX}
            step={50}
            value={pMax}
            aria-label={t('search.priceMax')}
            onChange={(e) =>
              setF({
                ...f,
                priceMax:
                  Number(e.target.value) >= PRICE_MAX
                    ? undefined
                    : Math.max(Number(e.target.value), pMin + 50),
              })
            }
            className="pointer-events-none absolute inset-0 w-full appearance-none bg-transparent accent-primary [&::-webkit-slider-thumb]:pointer-events-auto"
          />
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('search.minQty')}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {QTY_STEPS.map((s) => {
            const on = (f.minQtyKg ?? undefined) === s.value;
            return (
              <button
                key={s.label}
                type="button"
                aria-pressed={on}
                onClick={() => setF({ ...f, minQtyKg: s.value })}
                className={`rounded-pill px-3.5 py-2 text-body font-semibold ${on ? 'bg-ink text-white' : 'bg-bg'}`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('search.region')}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {SENEGAL_REGIONS.map((r) => {
            const on = f.regions?.includes(r.code as Region);
            return (
              <button
                key={r.code}
                type="button"
                aria-pressed={on}
                onClick={() => setF({ ...f, regions: toggleIn(f.regions, r.code as Region) })}
                className={`inline-flex items-center gap-1 rounded-pill px-3.5 py-2 text-body font-semibold ${on ? 'bg-ink text-white' : 'bg-bg'}`}
              >
                <MapPin size={14} strokeWidth={1.75} aria-hidden /> {r.name}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('search.options')}</h2>
        <div className="mt-2 divide-y divide-black/5 rounded-card bg-bg">
          {(
            [
              ['certifiedOnly', Award, t('search.certifiedOnly')],
              ['delivery', Truck, t('search.delivery')],
              ['pickup', Store, t('search.pickup')],
              ['availableNow', Zap, t('search.availableNow')],
            ] as const
          ).map(([k, Icon, label]) => (
            <div key={k} className="flex items-center gap-3 px-4 py-3">
              <Icon
                size={20}
                strokeWidth={1.75}
                className="shrink-0 text-ink-secondary"
                aria-hidden
              />
              <span className="flex-1 text-body">{label}</span>
              <Toggle
                label={label}
                checked={Boolean(f[k])}
                onChange={(v) => setF({ ...f, [k]: v || undefined })}
              />
            </div>
          ))}
        </div>
      </section>

      <div className="sticky bottom-0 -mx-page mt-6 flex gap-2 border-t border-black/5 bg-surface px-page pt-3 safe-bottom">
        <Button variant="secondary" className="!w-auto px-5" onClick={() => setF({})}>
          {t('search.reset')}
        </Button>
        <Button icon="›" onClick={apply}>
          {t('search.see', { n: count.data?.total ?? '…' })}
        </Button>
      </div>
    </main>
  );
}
