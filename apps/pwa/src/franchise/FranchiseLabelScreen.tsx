import { Award, CalendarDays, Camera, Check, Clock, Hourglass, UserRound, X } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  cancelVisit,
  getKioskLabel,
  requestVisit,
  uploadLabelPhoto,
  VISIT_SLOTS,
  type KioskLabel,
} from '../lib/franchise-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-FRA-006 · Label BAZILA du kiosque : 5 critères, photos, demande de visite d'un agent. */
export function FranchiseLabelScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['franchise', 'label'], queryFn: getKioskLabel });
  const [sheet, setSheet] = useState(false);
  const [slot, setSlot] = useState(VISIT_SLOTS[2]!);
  const pending = useRef<'kiosk' | 'display'>('kiosk');
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (d: KioskLabel) => qc.setQueryData(['franchise', 'label'], d);
  const upload = useMutation({
    mutationFn: ({ kind, blob }: { kind: 'kiosk' | 'display'; blob: Blob }) =>
      uploadLabelPhoto(kind, blob),
    onSuccess: (d) => (set(d), toast(t('flabel.photoSaved'))),
    onError: () => toast(t('flabel.photoError')),
  });
  const visit = useMutation({
    mutationFn: () => requestVisit(slot),
    onSuccess: (d) => (set(d), setSheet(false), toast(t('flabel.visitRequested'))),
  });
  const cancel = useMutation({
    mutationFn: cancelVisit,
    onSuccess: (d) => (set(d), toast(t('flabel.visitCancelled'))),
  });
  const d = q.data;
  if (!d) return <main className="h-full bg-surface" />;
  const pick = (kind: 'kiosk' | 'display') => {
    pending.current = kind;
    fileRef.current?.click();
  };
  const action = (key: KioskLabel['steps'][number]['key'], done: boolean) => {
    if (done) return null;
    if (key === 'kiosk_photo')
      return (
        <button
          type="button"
          className="flex items-center gap-1 rounded-pill bg-primary-soft px-3 py-1.5 text-caption font-bold text-primary-dark"
          onClick={() => pick('kiosk')}
        >
          <Camera size={14} strokeWidth={1.75} aria-hidden />
          {t('flabel.addPhoto')}
        </button>
      );
    if (key === 'display_photo')
      return (
        <button
          type="button"
          className="flex items-center gap-1 rounded-pill bg-primary-soft px-3 py-1.5 text-caption font-bold text-primary-dark"
          onClick={() => pick('display')}
        >
          <Camera size={14} strokeWidth={1.75} aria-hidden />
          {t('flabel.addPhoto')}
        </button>
      );
    if (key === 'identity')
      return (
        <button
          type="button"
          className="rounded-pill bg-primary-soft px-3 py-1.5 text-caption font-bold text-primary-dark"
          onClick={() => void navigate({ to: '/profile/kyc' })}
        >
          {t('flabel.doKyc')}
        </button>
      );
    return null;
  };

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('flabel.title')} onBack={() => void navigate({ to: '/home' })} />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={t('flabel.addPhoto')}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload.mutate({ kind: pending.current, blob: f });
          e.target.value = '';
        }}
      />
      <section className="mt-6 flex flex-col items-center text-center">
        <span
          className="flex h-24 w-24 items-center justify-center rounded-card bg-primary-soft text-primary"
          aria-hidden
        >
          <Award size={40} strokeWidth={1.5} />
        </span>
        <h2 className="mt-4 text-display">{t('flabel.hero')}</h2>
        <p className="mt-1 text-body text-ink-secondary">
          {d.certified ? t('flabel.certifiedHint') : t('flabel.heroHint')}
        </p>
      </section>

      <section className="mt-5 rounded-card bg-bg p-4">
        <h3 className="text-body font-bold">{t('flabel.criteria')}</h3>
        <ul className="mt-3 flex flex-col gap-3">
          {d.steps.map((s) => (
            <li key={s.key} className="flex items-center gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-pill text-caption ${s.done ? 'bg-primary-soft text-primary' : 'bg-surface text-ink-secondary'}`}
                aria-hidden
              >
                {s.done ? (
                  <Check size={14} strokeWidth={2.5} />
                ) : s.pending ? (
                  <Hourglass size={14} strokeWidth={1.75} />
                ) : (
                  <Clock size={14} strokeWidth={1.75} />
                )}
              </span>
              <span
                className={`flex-1 text-body ${s.done ? 'font-semibold' : 'text-ink-secondary'}`}
              >
                {t(`flabel.step.${s.key}`)}
                {s.key === 'agent_visit' && s.pending && d.visitRequest ? (
                  <span className="block text-caption text-gold">
                    {t('flabel.visitPending', { slot: d.visitRequest.slot })}
                  </span>
                ) : null}
              </span>
              {action(s.key, s.done)}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-card bg-primary-soft px-4 py-3">
        <div className="flex items-baseline justify-between">
          <p className="text-body font-bold">{t('flabel.progress')}</p>
          <p className="text-body font-bold text-primary-dark">{d.progressPct}%</p>
        </div>
        <div
          className="mt-2 h-2 w-full overflow-hidden rounded-pill bg-white/70"
          role="progressbar"
          aria-valuenow={d.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-pill bg-primary" style={{ width: `${d.progressPct}%` }} />
        </div>
        <p className="mt-1 text-caption text-ink-secondary">
          {t('flabel.progressHint', { n: d.done, total: d.total })}
        </p>
      </section>

      <div className="mt-auto flex flex-col gap-2 pt-5">
        {d.certified ? null : d.visitRequest ? (
          <Button
            variant="secondary"
            icon={<X size={18} strokeWidth={2} />}
            loading={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {t('flabel.cancelVisit')}
          </Button>
        ) : (
          <Button icon={<UserRound size={18} strokeWidth={2} />} onClick={() => setSheet(true)}>
            {t('flabel.requestVisit')}
          </Button>
        )}
      </div>

      {sheet ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setSheet(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="visit-title"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-pill bg-black/15" aria-hidden />
            <h2 id="visit-title" className="text-title2">
              {t('flabel.requestVisit')}
            </h2>
            <p className="text-caption text-ink-secondary">{t('flabel.slotHint')}</p>
            <div
              className="mt-3 flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={t('flabel.slot')}
            >
              {VISIT_SLOTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={slot === s}
                  onClick={() => setSlot(s)}
                  className={`rounded-pill px-3 py-1.5 text-caption font-semibold ${slot === s ? 'bg-primary text-white' : 'bg-bg text-ink'}`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                icon={<CalendarDays size={18} strokeWidth={2} />}
                loading={visit.isPending}
                onClick={() => visit.mutate()}
              >
                {t('flabel.confirmVisit', { slot })}
              </Button>
              <Button variant="ghost" onClick={() => setSheet(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
