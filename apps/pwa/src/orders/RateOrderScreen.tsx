import { Star } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { getOrder } from '../lib/orders-api.js';
import { getReview, RATING_LABEL, submitReview } from '../lib/revenue-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

function Stars({
  value,
  onChange,
  size = 36,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  size?: number;
  label: string;
}) {
  return (
    <div className="flex justify-center gap-2" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
          onClick={() => onChange(n)}
          className={`leading-none text-gold ${n <= value ? 'opacity-100' : 'opacity-25'}`}
        >
          <Star size={size} strokeWidth={1.5} fill="currentColor" aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** US-ACH-012 · Évaluer une commande livrée : note globale, trois sous-notes, commentaire. */
export function RateOrderScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const order = useQuery({ queryKey: ['orders', 'detail', id], queryFn: () => getOrder(id) });
  const existing = useQuery({
    queryKey: ['orders', 'review', id],
    queryFn: () => getReview(id),
    staleTime: 0,
  });
  const [rating, setRating] = useState(0);
  const [quality, setQuality] = useState(0);
  const [quantity, setQuantity] = useState(0);
  const [freshness, setFreshness] = useState(0);
  const [comment, setComment] = useState('');
  useEffect(() => {
    const r = existing.data?.review;
    if (r && rating === 0) {
      setRating(r.rating);
      setQuality(r.quality ?? 0);
      setQuantity(r.quantity ?? 0);
      setFreshness(r.freshness ?? 0);
      setComment(r.comment ?? '');
    }
  }, [existing.data, rating]);
  const send = useMutation({
    mutationFn: () =>
      submitReview(id, {
        rating,
        ...(quality ? { quality } : {}),
        ...(quantity ? { quantity } : {}),
        ...(freshness ? { freshness } : {}),
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
      toast(t('rate.sent'));
      void navigate({ to: '/orders/$id', params: { id }, replace: true });
    },
    onError: () => toast(t('rate.error')),
  });
  const o = order.data;
  if (!o) return <main className="h-full bg-surface" />;
  const first = o.items[0];
  const editable =
    !existing.data?.review || new Date(existing.data.review.editableUntil) > new Date();
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('rate.title')}
        onBack={() => void navigate({ to: '/orders/$id', params: { id } })}
      />
      <section className="mt-3 rounded-card bg-bg px-4 py-3">
        <p className="text-body font-bold">{first?.productName}</p>
        <p className="text-caption text-ink-secondary">
          {first?.qtyKg} kg · {o.producers[0]?.name} ·{' '}
          {t('rate.deliveredOn', {
            d: o.deliveredAt
              ? new Date(o.deliveredAt).toLocaleDateString('fr-FR', {
                  day: 'numeric',
                  month: 'long',
                })
              : '',
          })}
        </p>
      </section>
      <section className="mt-6 text-center">
        <h2 className="text-body font-bold">{t('rate.overall')}</h2>
        <div className="mt-3">
          <Stars value={rating} onChange={setRating} label={t('rate.overall')} />
        </div>
        <p className="mt-2 h-6 text-body font-semibold text-primary-dark">
          {rating ? RATING_LABEL[rating] : ''}
        </p>
      </section>
      <section className="mt-4 rounded-card bg-bg p-4">
        {(
          [
            ['quality', quality, setQuality],
            ['quantity', quantity, setQuantity],
            ['freshness', freshness, setFreshness],
          ] as const
        ).map(([k, v, set]) => (
          <div key={k} className="flex items-center justify-between py-2">
            <span className="text-body">{t(`rate.sub.${k}`)}</span>
            <Stars value={v} onChange={set} size={20} label={t(`rate.sub.${k}`)} />
          </div>
        ))}
      </section>
      <label className="mt-4 block text-caption font-bold text-ink-secondary">
        {t('rate.comment')}
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value.slice(0, 300))}
          rows={3}
          placeholder={t('rate.commentPlaceholder')}
          className="mt-1 w-full rounded-card border border-black/10 bg-bg px-3 py-2 text-body font-normal text-ink"
        />
        <span className="block text-right text-[11px] font-normal">{comment.length}/300</span>
      </label>
      {existing.data?.review && !editable ? (
        <p className="mt-2 text-caption text-ink-secondary">{t('rate.locked')}</p>
      ) : null}
      <div className="mt-auto pt-5">
        <Button
          icon={<Star size={18} strokeWidth={2} />}
          disabled={!rating || !editable}
          loading={send.isPending}
          onClick={() => send.mutate()}
        >
          {existing.data?.review ? t('rate.update') : t('rate.send')}
        </Button>
      </div>
    </main>
  );
}
