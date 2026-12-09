import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Award, Check, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { getLabel, nextTrainingModule, type LabelDto } from '../lib/market-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const ADVANTAGES = ['badge', 'priority', 'premium', 'price', 'support'] as const;

/** US-PROD-012 · Progression vers le label « Producteur Certifié BAZILA ». */
export function LabelScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['producer', 'label'], queryFn: getLabel });
  const next = useMutation({
    mutationFn: nextTrainingModule,
    onSuccess: (d) => {
      qc.setQueryData(['producer', 'label'], d);
      toast(t('label.moduleDone'));
    },
  });
  const d = q.data;
  const detail = (s: LabelDto['steps'][number]) => {
    if (s.key === 'training' && s.detail && 'module' in s.detail)
      return s.done
        ? t('label.trainingDone')
        : t('label.trainingProgress', { m: s.detail.module + 1, total: s.detail.total });
    if (s.key === 'sales' && s.detail && 'count' in s.detail && !s.done)
      return t('label.salesProgress', { n: s.detail.count, min: s.detail.min });
    if (s.key === 'rating' && s.detail && 'rating' in s.detail && !s.done)
      return s.detail.rating === null
        ? t('label.noRating')
        : t('label.ratingProgress', { r: s.detail.rating });
    if ((s.key === 'inspection' || s.key === 'final') && !s.done) return t('label.byAdmin');
    return null;
  };

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg safe-top safe-bottom">
      <div className="bg-surface px-page pb-4">
        <ScreenHeader title={t('label.title')} onBack={() => void navigate({ to: '/home' })} />
        <section className="mt-4 flex items-center gap-4 rounded-card bg-gradient-to-br from-gold to-[#F28C00] px-4 py-4 text-white shadow-card">
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-button bg-white/25"
            aria-hidden
          >
            <Award size={28} strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-title2">{t('label.hero')}</p>
            <p className="text-caption text-white/90">
              {d?.certified
                ? t('label.certified')
                : t('label.inProgress', { pct: d?.progressPct ?? 0 })}
            </p>
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-pill bg-white/30"
              role="progressbar"
              aria-valuenow={d?.progressPct ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-pill bg-white"
                style={{ width: `${d?.progressPct ?? 0}%` }}
              />
            </div>
          </div>
        </section>
      </div>

      <section className="px-page pt-4">
        <h2 className="text-body font-bold">{t('label.steps')}</h2>
        <ol className="mt-3 flex flex-col gap-cardgap">
          {(d?.steps ?? []).map((s, i) => (
            <li
              key={s.key}
              className={`flex items-center gap-3 rounded-card bg-surface px-4 py-3 shadow-card ${s.current ? 'ring-2 ring-gold' : ''}`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-button text-body font-bold ${s.done ? 'bg-primary text-white' : s.current ? 'bg-gold text-white' : 'bg-bg text-ink-secondary'}`}
                aria-hidden
              >
                {s.done ? <Check size={18} strokeWidth={2} /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-body font-semibold ${!s.done && !s.current ? 'text-ink-secondary' : ''}`}
                >
                  {t(`label.step.${s.key}`)}
                </p>
                {detail(s) ? <p className="text-caption text-ink-secondary">{detail(s)}</p> : null}
                {s.key === 'training' && !s.done ? (
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-pill bg-bg">
                    <div
                      className="h-full rounded-pill bg-gold"
                      style={{ width: `${s.progressPct ?? 0}%` }}
                    />
                  </div>
                ) : null}
              </div>
              {s.key === 'training' && s.current ? (
                <div className="flex flex-col items-end gap-1">
                  <span className="text-caption font-bold text-gold">{s.progressPct ?? 0}%</span>
                  <button
                    type="button"
                    className="rounded-pill bg-gold px-3 py-1.5 text-caption font-bold text-white"
                    disabled={next.isPending}
                    onClick={() => next.mutate()}
                  >
                    {t('label.continue')}
                  </button>
                </div>
              ) : s.done ? (
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-pill bg-primary-soft text-caption text-primary"
                  aria-hidden
                >
                  <Check size={14} strokeWidth={2} />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-page mt-5 mb-4 rounded-card bg-gold-soft px-4 py-4">
        <h2 className="text-body font-bold">{t('label.advantages')}</h2>
        <ul className="mt-2 flex flex-col gap-1.5">
          {ADVANTAGES.map((k) => (
            <li key={k} className="flex items-start gap-2 text-caption text-ink">
              <Check
                size={14}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-primary"
                aria-hidden
              />
              {t(`label.adv.${k}`)}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-caption text-ink-secondary">{t('label.trainingNote')}</p>
      </section>
      <div className="px-page pb-4">
        <Button
          variant="secondary"
          icon={<TrendingUp size={18} strokeWidth={2} />}
          onClick={() => void navigate({ to: '/market' })}
        >
          {t('market.title')}
        </Button>
      </div>
    </main>
  );
}
