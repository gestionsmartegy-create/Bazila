import { Camera, Check, RotateCw, Sprout, TriangleAlert } from 'lucide-react';
import { Button } from '@bazila/ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../../components/ScreenHeader.js';
import { compressImage } from '../../lib/image.js';
import { uploadKycDocument } from '../../lib/profile-api.js';
import { stopSpeaking } from '../../lib/speak.js';
import { CameraCapture } from './CameraCapture.js';
import { checkPhoto, type PhotoQuality } from './photoQuality.js';
import type { KycStepDef } from './steps.js';

type Phase = 'guide' | 'camera' | 'review';

/**
 * Une étape guidée du KYC, en plein écran :
 * 1. consignes (3 conseils + bouton vocal) ;
 * 2. caméra intégrée avec gabarit (ou appareil photo du téléphone en repli) ;
 * 3. vérification de la photo (alertes flou / sombre) puis envoi, avec « Réessayer » si le réseau coupe.
 */
export function KycStep({
  step,
  index,
  total,
  retake,
  onDone,
  onClose,
}: {
  step: KycStepDef;
  index: number;
  total: number;
  retake: boolean;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('guide');
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [quality, setQuality] = useState<PhotoQuality | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const camInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const key = `kyc.steps.${step.type}`;
  const tips = [1, 2, 3].map((n) => t(`${key}.tip${n}`));

  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    setQuality(null);
    void checkPhoto(photo).then(setQuality);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const take = (blob: Blob) => {
    setFailed(false);
    setPhoto(blob);
    setPhase('review');
  };
  const send = async () => {
    if (!photo) return;
    setSending(true);
    setFailed(false);
    try {
      await uploadKycDocument(step.type, await compressImage(photo, 1600));
      onDone();
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  };
  const fromFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) take(f);
  };

  if (phase === 'camera')
    return (
      <CameraCapture
        facing={step.facing}
        frame={step.frame}
        onCapture={take}
        onCancel={() => setPhase(photo ? 'review' : 'guide')}
        onUnavailable={() => {
          setPhase(photo ? 'review' : 'guide');
          camInput.current?.click();
        }}
      />
    );

  const warnings = quality ? (['blurry', 'dark', 'bright'] as const).filter((w) => quality[w]) : [];

  return (
    <main className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t(`${key}.title`)}
        onBack={phase === 'review' ? () => setPhase('guide') : onClose}
        listen={
          phase === 'guide'
            ? [t(`${key}.title`), t(`${key}.hint`), ...tips].join('. ')
            : [t('kyc.review.question'), ...tips].join('. ')
        }
      />
      <p className="mt-1 text-caption text-ink-secondary">
        {t('kyc.stepOf', { n: index + 1, total })}
      </p>
      <div className="mt-2 flex gap-1" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-pill ${i <= index ? 'bg-primary' : 'bg-bg'}`}
          />
        ))}
      </div>

      {phase === 'guide' ? (
        <>
          {retake ? (
            <p className="mt-4 rounded-card bg-destructive-soft px-4 py-3 text-body text-destructive">
              {t('kyc.retakeThis')}
            </p>
          ) : null}
          <div className="mt-5 grid h-40 place-items-center rounded-card bg-primary-soft">
            <StepIllustration step={step} />
          </div>
          <p className="mt-5 text-body">{t(`${key}.hint`)}</p>
          <ul className="mt-4 flex flex-col gap-3">
            {tips.map((tip) => (
              <li key={tip} className="flex gap-3 text-body">
                <Check
                  size={16}
                  strokeWidth={2.5}
                  className="mt-1 shrink-0 text-primary"
                  aria-hidden
                />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto flex flex-col gap-2 pt-6">
            <Button icon={<Camera size={18} strokeWidth={2} />} onClick={() => setPhase('camera')}>
              {t('kyc.openCamera')}
            </Button>
            <Button variant="ghost" onClick={() => galleryInput.current?.click()}>
              {t('kyc.fromGallery')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="mt-5 overflow-hidden rounded-card bg-bg">
            {preview ? (
              <img src={preview} alt="" className="max-h-[46vh] w-full object-contain" />
            ) : null}
          </div>
          <p className="mt-4 text-body font-semibold">{t('kyc.review.question')}</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-body text-ink-secondary">
            {tips.map((tip) => (
              <li key={tip}>• {tip}</li>
            ))}
          </ul>
          {warnings.length ? (
            <div className="mt-4 rounded-card bg-gold-soft px-4 py-3 text-body" role="status">
              {warnings.map((w) => (
                <p key={w} className="flex items-start gap-2">
                  <TriangleAlert
                    size={16}
                    strokeWidth={1.75}
                    className="mt-1 shrink-0"
                    aria-hidden
                  />
                  {t(`kyc.review.${w}`)}
                </p>
              ))}
            </div>
          ) : null}
          {failed ? (
            <p
              className="mt-4 rounded-card bg-destructive-soft px-4 py-3 text-body text-destructive"
              role="alert"
            >
              {t('kyc.review.failed')}
            </p>
          ) : null}
          <div className="mt-auto flex flex-col gap-2 pt-6">
            <Button
              icon={
                failed ? (
                  <RotateCw size={18} strokeWidth={2} />
                ) : (
                  <Check size={18} strokeWidth={2} />
                )
              }
              loading={sending}
              onClick={() => void send()}
            >
              {failed ? t('kyc.review.retry') : t('kyc.review.use')}
            </Button>
            <Button variant="secondary" disabled={sending} onClick={() => setPhase('camera')}>
              {t('kyc.review.again')}
            </Button>
          </div>
        </>
      )}

      <input
        ref={camInput}
        type="file"
        accept="image/*"
        capture={step.facing}
        className="hidden"
        onChange={fromFile}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={fromFile}
      />
    </main>
  );
}

/** Pictogramme de l'étape : carte recto, carte verso, visage + carte, champ. */
function StepIllustration({ step }: { step: KycStepDef }) {
  const stroke = '#0B6B3A';
  if (step.type === 'farm')
    return <Sprout size={64} strokeWidth={1.5} color={stroke} aria-hidden />;
  if (step.type === 'selfie')
    return (
      <svg viewBox="0 0 120 90" className="h-32" aria-hidden>
        <circle cx="45" cy="32" r="16" fill="none" stroke={stroke} strokeWidth="3" />
        <path d="M18 82c4-18 16-26 27-26s23 8 27 26" fill="none" stroke={stroke} strokeWidth="3" />
        <rect
          x="70"
          y="44"
          width="40"
          height="26"
          rx="4"
          fill="#fff"
          stroke={stroke}
          strokeWidth="3"
        />
        <circle cx="81" cy="57" r="5" fill={stroke} />
        <path d="M90 53h14M90 61h10" stroke={stroke} strokeWidth="2.5" />
      </svg>
    );
  const back = step.type === 'cni_back';
  return (
    <svg viewBox="0 0 120 80" className="h-28" aria-hidden>
      <rect
        x="10"
        y="10"
        width="100"
        height="62"
        rx="7"
        fill="#fff"
        stroke={stroke}
        strokeWidth="3"
      />
      {back ? (
        <>
          <path d="M22 30h76M22 40h76M22 50h56" stroke={stroke} strokeWidth="3" />
          <rect x="22" y="56" width="76" height="8" rx="2" fill={stroke} opacity="0.25" />
        </>
      ) : (
        <>
          <rect x="20" y="22" width="26" height="32" rx="3" fill={stroke} opacity="0.25" />
          <circle cx="33" cy="33" r="6" fill={stroke} />
          <path d="M56 28h42M56 38h36M56 48h40" stroke={stroke} strokeWidth="3" />
        </>
      )}
    </svg>
  );
}
