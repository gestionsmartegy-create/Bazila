import { CATEGORY_LABELS, formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { getMyProduct, patchProduct, suggestPrice } from '../lib/producer-api.js';
import { todayIso } from '../lib/promo.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const QTY_SHORTCUTS = [10, 50, 100, 500];

/** US-PROD-005 · Quantité & prix, guidés par le prix du marché du jour. */
export function ProductQuantityStep() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const product = useQuery({
    queryKey: ['producer', 'product', id],
    queryFn: () => getMyProduct(id),
  });
  const market = useQuery({
    queryKey: ['market', 'suggest', product.data?.name],
    queryFn: () => suggestPrice(product.data!.name),
    enabled: Boolean(product.data?.name),
  });
  const [qty, setQty] = useState(0);
  const [price, setPrice] = useState(0);
  /** Date de récolte (AAAA-MM-JJ), vide si non renseignée. */
  const [harvest, setHarvest] = useState('');
  const [priceMode, setPriceMode] = useState<'market' | 'custom'>('custom');
  const [init, setInit] = useState(false);

  useEffect(() => {
    if (product.data && !init) {
      setQty(product.data.quantityKg);
      setPrice(product.data.pricePerKg);
      setHarvest(product.data.harvestedAt?.slice(0, 10) ?? '');
      setInit(true);
    }
  }, [product.data, init]);
  useEffect(() => {
    if (market.data && price === 0) {
      setPrice(market.data.pricePerKg);
      setPriceMode('market');
    }
  }, [market.data, price]);

  const save = useMutation({
    mutationFn: () =>
      patchProduct(id, { quantityKg: qty, pricePerKg: price, harvestedAt: harvest || null }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['producer'] });
      void navigate({ to: '/producer/products/$id/confirm', params: { id } });
    },
  });
  const ref = market.data?.pricePerKg ?? null;
  const deviation = ref ? Math.round(((price - ref) / ref) * 100) : null;
  const today = todayIso();
  const harvestInFuture = harvest !== '' && harvest > today;
  const valid = qty > 0 && price > 0 && !harvestInFuture;
  const p = product.data;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('pqty.title')}
        onBack={() => void navigate({ to: '/producer/products/$id/photo', params: { id } })}
      />
      <p className="mt-2 text-caption text-ink-secondary">{t('pcreate.step', { n: 2 })}</p>
      {p ? (
        <div className="mt-3 rounded-card bg-bg px-4 py-3">
          <p className="text-body font-bold">{p.name}</p>
          <p className="text-caption text-ink-secondary">{CATEGORY_LABELS[p.category]}</p>
        </div>
      ) : null}

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('pqty.quantity')}</h2>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            aria-label="−"
            className="h-iconbtn w-iconbtn rounded-pill bg-bg text-title2"
            onClick={() => setQty((q) => Math.max(0, q - 10))}
          >
            −
          </button>
          <div className="flex-1 text-center">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={qty}
              onChange={(e) => setQty(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              className="w-full bg-transparent text-center text-price outline-none"
              aria-label={t('pqty.quantity')}
            />
            <p className="text-caption text-ink-secondary">kg</p>
          </div>
          <button
            type="button"
            aria-label="+"
            className="h-iconbtn w-iconbtn rounded-pill bg-primary text-title2 text-white"
            onClick={() => setQty((q) => q + 10)}
          >
            +
          </button>
        </div>
        <div className="mt-2 flex gap-2">
          {QTY_SHORTCUTS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setQty(n)}
              className={`flex-1 rounded-pill py-2 text-caption font-bold ${qty === n ? 'bg-ink text-white' : 'bg-bg'}`}
            >
              {n} kg
            </button>
          ))}
        </div>
      </section>

      <section className="mt-5 rounded-card bg-gold-soft px-4 py-3">
        <p className="text-body font-bold">{t('pqty.marketToday')}</p>
        {market.isPending ? (
          <p className="text-caption text-ink-secondary">…</p>
        ) : market.data ? (
          <>
            <p className="mt-1 text-price leading-none">
              {formatFcfa(market.data.pricePerKg, false)}{' '}
              <span className="text-body font-semibold text-ink-secondary">FCFA/kg</span>
            </p>
            <p className="text-caption text-ink-secondary">
              {market.data.productName} · {market.data.trendPct >= 0 ? '↑ +' : '↓ '}
              {market.data.trendPct}% · {market.data.source}
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                variant={priceMode === 'market' ? 'primary' : 'secondary'}
                icon={<Check size={18} strokeWidth={2} />}
                className="!min-h-[44px] flex-1"
                onClick={() => {
                  setPrice(market.data!.pricePerKg);
                  setPriceMode('market');
                }}
              >
                {t('pqty.acceptPrice')}
              </Button>
              <Button
                variant={priceMode === 'custom' ? 'primary' : 'secondary'}
                className="!min-h-[44px] !w-auto px-4"
                onClick={() => setPriceMode('custom')}
              >
                {t('pqty.modify')}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-caption text-ink-secondary">{t('pqty.noMarket')}</p>
        )}
      </section>

      <section className="mt-5">
        <h2 className="text-body font-bold">{t('pqty.yourPrice')}</h2>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            aria-label="−"
            className="h-iconbtn w-iconbtn rounded-pill bg-bg text-title2"
            onClick={() => {
              setPrice((v) => Math.max(0, v - 5));
              setPriceMode('custom');
            }}
          >
            −
          </button>
          <div className="flex-1 text-center">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={5}
              value={price}
              onChange={(e) => {
                setPrice(Math.max(0, Math.floor(Number(e.target.value) || 0)));
                setPriceMode('custom');
              }}
              className="w-full bg-transparent text-center text-price outline-none"
              aria-label={t('pqty.yourPrice')}
            />
            <p className="text-caption text-ink-secondary">FCFA/kg</p>
          </div>
          <button
            type="button"
            aria-label="+"
            className="h-iconbtn w-iconbtn rounded-pill bg-primary text-title2 text-white"
            onClick={() => {
              setPrice((v) => v + 5);
              setPriceMode('custom');
            }}
          >
            +
          </button>
        </div>
        {deviation !== null && Math.abs(deviation) > 30 ? (
          <p
            className="mt-2 rounded-card bg-destructive-soft px-4 py-2 text-caption text-destructive"
            role="status"
          >
            {deviation > 0
              ? t('pqty.tooHigh', { n: deviation })
              : t('pqty.tooLow', { n: Math.abs(deviation) })}
          </p>
        ) : null}
      </section>

      <section className="mt-5">
        <label className="text-body font-bold" htmlFor="harvest-date">
          {t('pqty.harvest')}
        </label>
        <p className="text-caption text-ink-secondary">{t('pqty.harvestHint')}</p>
        <div className="mt-2 flex items-center gap-2">
          <input
            id="harvest-date"
            type="date"
            max={today}
            value={harvest}
            onChange={(e) => setHarvest(e.target.value)}
            className="min-w-0 flex-1 rounded-button border border-black/10 bg-bg px-3 py-2 text-body"
          />
          {harvest ? (
            <button
              type="button"
              className="text-caption font-bold text-primary"
              onClick={() => setHarvest('')}
            >
              {t('pqty.harvestClear')}
            </button>
          ) : null}
        </div>
        {harvestInFuture ? (
          <p className="mt-2 text-caption text-destructive" role="alert">
            {t('pqty.harvestFuture')}
          </p>
        ) : null}
      </section>

      <div className="mt-auto pt-5">
        <Button icon="›" disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>
          {t('common.next')}
        </Button>
      </div>
    </main>
  );
}
