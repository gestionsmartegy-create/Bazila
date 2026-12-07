import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor } from '../lib/catalog-api.js';
import { getMyProduct, photoSrc, startPromotion, stopPromotion } from '../lib/producer-api.js';
import {
  daysLeft,
  discountBadge,
  discountPct,
  MAX_DISCOUNT_PCT,
  MAX_PROMO_DAYS,
  minPromoPrice,
  PROMO_NOTE_MAX,
  promoErrorKey,
  promoPriceIssue,
  shortDate,
} from '../lib/promo.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const PRICE_STEP = 5;
/** Prix proposé par défaut : environ 20 % de remise, arrondi au pas de 5 FCFA. */
const suggestedPrice = (regular: number) =>
  Math.max(minPromoPrice(regular), Math.floor((regular * 0.8) / PRICE_STEP) * PRICE_STEP);

/** Brader un invendu : prix bradé (remise plafonnée à 70 %), durée de 1 à 14 jours, message court. */
export function ProductPromotionScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const product = useQuery({
    queryKey: ['producer', 'product', id],
    queryFn: () => getMyProduct(id),
  });
  const [price, setPrice] = useState(0);
  const [days, setDays] = useState(3);
  const [note, setNote] = useState('');
  const p = product.data;
  useEffect(() => {
    if (p && price === 0) setPrice(suggestedPrice(p.pricePerKg));
  }, [p, price]);

  const inv = () => {
    void qc.invalidateQueries({ queryKey: ['producer'] });
    void qc.invalidateQueries({ queryKey: ['catalog'] });
    void qc.invalidateQueries({ queryKey: ['catalog-pages'] });
  };
  const start = useMutation({
    mutationFn: () =>
      startPromotion(id, {
        pricePerKg: price,
        days,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['producer', 'product', id], updated);
      inv();
      toast(t('ppromo.started'));
    },
    onError: (e) => toast(t(promoErrorKey(e))),
  });
  const stop = useMutation({
    mutationFn: () => stopPromotion(id),
    onSuccess: (updated) => {
      qc.setQueryData(['producer', 'product', id], updated);
      inv();
      toast(t('ppromo.stopped'));
    },
    onError: (e) => toast(t(promoErrorKey(e))),
  });

  const back = () =>
    history.length > 1 ? history.back() : void navigate({ to: '/producer/promotions' });

  if (product.isError)
    return (
      <main className="flex h-full flex-col bg-surface px-page safe-top">
        <ScreenHeader title={t('ppromo.title')} onBack={back} />
        <p className="mt-10 text-center text-body text-ink-secondary">
          {t('ppromo.errors.notFound')}
        </p>
      </main>
    );
  if (!p) return <main className="h-full bg-surface" />;

  const regular = p.pricePerKg;
  const issue = promoPriceIssue(price, regular);
  const pct = discountPct(price, regular);
  const promo = p.promo;
  const left = promo ? daysLeft(promo.until) : 0;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={promo ? t('ppromo.current') : t('ppromo.title')} onBack={back} />

      <section className="mt-3 flex items-center gap-3 rounded-card bg-bg px-3 py-3">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-button bg-primary-soft text-3xl">
          {p.photoUrls[0] ? (
            <img src={photoSrc(p.photoUrls[0])} alt="" className="h-full w-full object-cover" />
          ) : (
            emojiFor(p)
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-bold">{p.name}</span>
          <span className="block text-caption text-ink-secondary">
            {p.quantityKg.toLocaleString('fr-FR')} kg · {t('ppromo.regularPrice')}{' '}
            {formatFcfa(regular)}/kg
          </span>
          {p.harvestedAt ? (
            <span className="block text-caption text-ink-secondary">
              {t('pproducts.harvested', { date: shortDate(p.harvestedAt) })}
            </span>
          ) : null}
        </span>
      </section>

      {promo ? (
        <>
          <section className="mt-5 rounded-card bg-gold-soft px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-price leading-none">
                {formatFcfa(promo.pricePerKg, false)}{' '}
                <span className="text-body font-semibold text-ink-secondary">FCFA/kg</span>
              </p>
              <span className="rounded-pill bg-destructive px-2.5 py-1 text-badge text-white">
                {discountBadge(promo.discountPct)}
              </span>
            </div>
            <p className="mt-1 text-caption text-ink-secondary">
              <s>{formatFcfa(promo.regularPricePerKg)}/kg</s>
            </p>
            <p className="mt-3 text-body font-bold">
              {left <= 1 ? t('ppromo.lastDay') : t('ppromo.endsIn', { count: left })}
            </p>
            <p className="text-caption text-ink-secondary">
              {t('ppromo.endsOn', { date: shortDate(promo.until) })}
            </p>
            {promo.note ? <p className="mt-2 text-body">« {promo.note} »</p> : null}
          </section>
          <div className="mt-auto pt-5">
            <Button variant="destructive" loading={stop.isPending} onClick={() => stop.mutate()}>
              {t('ppromo.stop')}
            </Button>
          </div>
        </>
      ) : p.status !== 'active' ? (
        <p className="mt-6 rounded-card bg-bg px-4 py-4 text-body text-ink-secondary" role="status">
          {t('ppromo.inactive')}
        </p>
      ) : (
        <>
          <p className="mt-4 text-caption text-ink-secondary">{t('ppromo.intro')}</p>

          <section className="mt-5">
            <h2 className="text-body font-bold">{t('ppromo.promoPrice')}</h2>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                aria-label="−"
                className="h-iconbtn w-iconbtn rounded-pill bg-bg text-title2"
                onClick={() => setPrice((v) => Math.max(0, v - PRICE_STEP))}
              >
                −
              </button>
              <div className="flex-1 text-center">
                <input
                  type="number"
                  inputMode="numeric"
                  min={minPromoPrice(regular)}
                  max={regular - 1}
                  step={PRICE_STEP}
                  value={price}
                  onChange={(e) => setPrice(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                  className="w-full bg-transparent text-center text-price outline-none"
                  aria-label={t('ppromo.promoPrice')}
                />
                <p className="text-caption text-ink-secondary">FCFA/kg</p>
              </div>
              <button
                type="button"
                aria-label="+"
                className="h-iconbtn w-iconbtn rounded-pill bg-primary text-title2 text-white"
                onClick={() => setPrice((v) => v + PRICE_STEP)}
              >
                +
              </button>
            </div>
            <p className="mt-2 text-center text-body">
              <s className="text-ink-secondary">{formatFcfa(regular)}/kg</s>{' '}
              {pct > 0 ? (
                <strong className="text-destructive">{t('ppromo.off', { n: pct })}</strong>
              ) : null}
            </p>
            <p
              className={`mt-2 rounded-card px-4 py-2 text-caption ${issue ? 'bg-destructive-soft text-destructive' : 'bg-bg text-ink-secondary'}`}
              role={issue ? 'alert' : undefined}
            >
              {issue === 'not_a_discount'
                ? t('ppromo.errors.notADiscount')
                : issue === 'discount_too_deep'
                  ? t('ppromo.errors.tooDeep')
                  : t('ppromo.cap', {
                      max: MAX_DISCOUNT_PCT,
                      min: `${formatFcfa(minPromoPrice(regular))}/kg`,
                    })}
            </p>
          </section>

          <section className="mt-5">
            <h2 className="text-body font-bold">{t('ppromo.duration')}</h2>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                aria-label="−"
                className="h-iconbtn w-iconbtn rounded-pill bg-bg text-title2"
                onClick={() => setDays((d) => Math.max(1, d - 1))}
                disabled={days <= 1}
              >
                −
              </button>
              <p className="flex-1 text-center text-title2" aria-live="polite">
                {t('ppromo.days', { count: days })}
              </p>
              <button
                type="button"
                aria-label="+"
                className="h-iconbtn w-iconbtn rounded-pill bg-primary text-title2 text-white"
                onClick={() => setDays((d) => Math.min(MAX_PROMO_DAYS, d + 1))}
                disabled={days >= MAX_PROMO_DAYS}
              >
                +
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              {[1, 3, 7, 14].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={days === n}
                  onClick={() => setDays(n)}
                  className={`flex-1 rounded-pill py-2 text-caption font-bold ${days === n ? 'bg-ink text-white' : 'bg-bg'}`}
                >
                  {t('ppromo.days', { count: n })}
                </button>
              ))}
            </div>
          </section>

          <section className="mt-5">
            <label className="text-body font-bold" htmlFor="promo-note">
              {t('ppromo.note')}
            </label>
            <input
              id="promo-note"
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, PROMO_NOTE_MAX))}
              placeholder={t('ppromo.notePlaceholder')}
              maxLength={PROMO_NOTE_MAX}
              className="mt-2 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(['noteSuggestion1', 'noteSuggestion2', 'noteSuggestion3'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setNote(t(`ppromo.${k}`))}
                  className="rounded-pill bg-bg px-3 py-1 text-caption font-semibold"
                >
                  {t(`ppromo.${k}`)}
                </button>
              ))}
            </div>
          </section>

          <div className="mt-auto pt-5">
            <Button
              disabled={issue !== null}
              loading={start.isPending}
              onClick={() => start.mutate()}
            >
              {t('ppromo.start')}
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
