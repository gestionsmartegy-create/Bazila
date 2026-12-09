import { Award, Camera, Check, Clock, Lock } from 'lucide-react';
import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { fetchKycImage, getKyc, submitKyc, type KycDocType } from '../lib/profile-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { KycStep } from './kyc/KycStep.js';
import { KYC_STEPS } from './kyc/steps.js';

function Thumb({ url }: { url: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchKycImage(url).then((s) => alive && setSrc(s));
    return () => {
      alive = false;
    };
  }, [url]);
  return src ? (
    <img src={src} alt="" className="h-11 w-11 shrink-0 rounded-button object-cover" />
  ) : (
    <span className="h-11 w-11 shrink-0 rounded-button bg-surface" />
  );
}

type RowState = 'done' | 'todo' | 'retake';
const CHIP: Record<RowState, string> = {
  done: 'bg-primary-soft text-primary-dark',
  todo: 'bg-surface text-ink-secondary',
  retake: 'bg-destructive-soft text-destructive',
};

/**
 * US-PROF-003 · Vérification d'identité.
 * Accueil : pourquoi et ce qu'il faut, statut du dossier, étapes (fait / à faire / à reprendre).
 * Chaque étape s'ouvre en parcours guidé plein écran (consignes, caméra avec gabarit, vérification).
 */
export function KycScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const kyc = useQuery({ queryKey: ['me', 'kyc'], queryFn: getKyc });
  const [active, setActive] = useState<KycDocType | null>(null);
  // Photos reprises pendant cette visite (après un refus, elles ne sont plus « à reprendre »).
  const [redone, setRedone] = useState<Set<KycDocType>>(() => new Set());

  const submit = useMutation({
    mutationFn: submitKyc,
    onSuccess: () => {
      toast(t('kyc.submitted'));
      setRedone(new Set());
      void qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: () => toast(t('kyc.submitFailed')),
  });

  if (!kyc.data) return <main className="h-full bg-surface" />;
  const d = kyc.data;
  const locked = d.status === 'pending' || d.status === 'approved';
  const steps = KYC_STEPS.filter((s) => d.required.includes(s.type));
  const docOf = (type: KycDocType) => d.documents.find((x) => x.type === type);
  const retake = new Set(d.status === 'rejected' ? (d.retake ?? []) : []);
  const stateOf = (type: KycDocType): RowState =>
    retake.has(type) && !redone.has(type) ? 'retake' : docOf(type) ? 'done' : 'todo';
  const next = steps.find((s) => stateOf(s.type) !== 'done');
  const doneCount = steps.filter((s) => stateOf(s.type) === 'done').length;
  const cap = formatFcfa(d.withdrawalCapFcfa ?? 100_000);

  const finishStep = (type: KycDocType) => {
    setRedone((r) => new Set(r).add(type));
    void qc.invalidateQueries({ queryKey: ['me', 'kyc'] });
    const after = steps.find(
      (s) => s.type !== type && (retake.has(s.type) && !redone.has(s.type) ? true : !docOf(s.type)),
    );
    if (after) setActive(after.type);
    else {
      setActive(null);
      toast(t('kyc.allReady'));
    }
  };

  const activeStep = steps.find((s) => s.type === active);
  if (activeStep)
    return (
      <KycStep
        key={activeStep.type}
        step={activeStep}
        index={steps.indexOf(activeStep)}
        total={steps.length}
        retake={stateOf(activeStep.type) === 'retake'}
        onDone={() => finishStep(activeStep.type)}
        onClose={() => setActive(null)}
      />
    );

  const intro =
    d.status === 'approved'
      ? t('kyc.approvedBody')
      : d.status === 'pending'
        ? t('kyc.pendingBody')
        : t('kyc.introBody', { cap });

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('kyc.title')}
        onBack={() => void navigate({ to: '/profile' })}
        listen={[t('kyc.title'), intro, locked ? '' : t('kyc.needs')].join('. ')}
      />

      {d.status === 'approved' ? (
        <section className="mt-4 rounded-card bg-primary-soft px-4 py-4">
          <p className="flex items-center gap-2 text-title2 text-primary-dark">
            <Award size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
            {t('kyc.approvedTitle')}
          </p>
          <p className="mt-1 text-body text-primary-dark">{intro}</p>
        </section>
      ) : d.status === 'pending' ? (
        <section className="mt-4 rounded-card bg-gold-soft px-4 py-4">
          <p className="flex items-center gap-2 text-title2">
            <Clock size={20} strokeWidth={1.75} className="shrink-0" aria-hidden />
            {t('kyc.pendingTitle')}
          </p>
          <p className="mt-1 text-body">{intro}</p>
        </section>
      ) : d.status === 'rejected' ? (
        <section className="mt-4 rounded-card bg-destructive-soft px-4 py-4" role="alert">
          <p className="text-title2 text-destructive">{t('kyc.rejectedTitle')}</p>
          <p className="mt-1 text-body text-destructive">
            {t('kyc.rejectedReason', { reason: d.rejectionReason ?? '' })}
          </p>
          <p className="mt-2 text-body">
            {retake.size
              ? t('kyc.rejectedRetake', {
                  docs: [...retake].map((r) => t(`kyc.steps.${r}.short`)).join(', '),
                })
              : t('kyc.rejectedAny')}
          </p>
        </section>
      ) : (
        <section className="mt-4 rounded-card bg-primary-soft px-4 py-4 text-primary-dark">
          <p className="text-title2">{t('kyc.introTitle')}</p>
          <p className="mt-1 text-body">{intro}</p>
          <p className="mt-3 text-body font-semibold">{t('kyc.needs')}</p>
        </section>
      )}

      <div className="mt-6 flex items-baseline justify-between">
        <h2 className="text-body font-bold">{t('kyc.stepsTitle')}</h2>
        <span className="text-caption text-ink-secondary">
          {t('kyc.progress', { done: doneCount, total: steps.length })}
        </span>
      </div>
      <ol className="mt-3 flex flex-col gap-2">
        {steps.map((s, i) => {
          const doc = docOf(s.type);
          const state = stateOf(s.type);
          const content = (
            <>
              {doc && state === 'done' ? (
                <Thumb url={doc.url} />
              ) : (
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-surface"
                  aria-hidden
                >
                  <s.icon size={20} strokeWidth={1.75} className="text-ink-secondary" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold">
                  {i + 1}. {t(`kyc.steps.${s.type}.title`)}
                </span>
                <span className="block text-caption text-ink-secondary">
                  {state === 'done' && !locked
                    ? t('kyc.tapToReplace')
                    : t(`kyc.steps.${s.type}.hint`)}
                </span>
              </span>
              <span className={`shrink-0 rounded-pill px-2.5 py-1 text-badge ${CHIP[state]}`}>
                {t(`kyc.state.${state}`)}
              </span>
              {!locked ? (
                <span className="shrink-0 text-ink-secondary" aria-hidden>
                  ›
                </span>
              ) : null}
            </>
          );
          return (
            <li key={s.type}>
              {locked ? (
                <div className="flex items-center gap-3 rounded-card bg-bg px-3 py-3">
                  {content}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setActive(s.type)}
                  className="flex w-full items-center gap-3 rounded-card bg-bg px-3 py-3 text-left active:bg-primary-soft"
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
        <li className="flex items-center gap-3 rounded-card bg-bg px-3 py-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-surface text-ink-secondary"
            aria-hidden
          >
            {d.status === 'approved' ? (
              <Award size={20} strokeWidth={1.75} />
            ) : (
              <Clock size={20} strokeWidth={1.75} />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">
              {steps.length + 1}. {t('kyc.validation')}
            </span>
            <span className="block text-caption text-ink-secondary">{t('kyc.validationHint')}</span>
          </span>
          <span
            className={`shrink-0 rounded-pill px-2.5 py-1 text-badge ${d.status === 'approved' ? 'bg-primary text-white' : d.status === 'pending' ? 'bg-gold-soft text-ink' : d.status === 'rejected' ? 'bg-destructive-soft text-destructive' : 'bg-surface text-ink-secondary'}`}
          >
            {t(`kyc.status.${d.status}`)}
          </span>
        </li>
      </ol>

      {!locked ? (
        <p className="mt-4 text-caption text-ink-secondary">
          <Lock size={14} strokeWidth={1.75} className="mr-1 inline align-[-2px]" aria-hidden />
          {t('kyc.privacy')}
        </p>
      ) : null}

      <div className="mt-auto pt-5">
        {!locked ? (
          next ? (
            <Button
              icon={<Camera size={18} strokeWidth={2} />}
              onClick={() => setActive(next.type)}
            >
              {t(ctaKey(next.type, stateOf, doneCount))}
            </Button>
          ) : (
            <Button
              icon={<Check size={18} strokeWidth={2} />}
              loading={submit.isPending}
              onClick={() => submit.mutate()}
            >
              {t('kyc.submit')}
            </Button>
          )
        ) : null}
      </div>
    </main>
  );
}

function ctaKey(type: KycDocType, stateOf: (t: KycDocType) => RowState, doneCount: number) {
  if (stateOf(type) === 'retake') return 'kyc.cta.retake';
  return doneCount === 0 ? 'kyc.cta.start' : 'kyc.cta.continue';
}
