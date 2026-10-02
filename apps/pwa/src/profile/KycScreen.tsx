import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { compressAvatar } from '../lib/image.js';
import {
  deleteKycDocument,
  fetchKycImage,
  getKyc,
  submitKyc,
  uploadKycDocument,
  type KycDocType,
} from '../lib/profile-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

const STEPS: { type: KycDocType; icon: string; capture: 'environment' | 'user' }[] = [
  { type: 'cni_front', icon: '🪪', capture: 'environment' },
  { type: 'cni_back', icon: '🪪', capture: 'environment' },
  { type: 'selfie', icon: '🤳', capture: 'user' },
  { type: 'farm', icon: '🌾', capture: 'environment' },
];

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
    <img src={src} alt="" className="h-12 w-12 rounded-button object-cover" />
  ) : (
    <span className="h-12 w-12 rounded-button bg-bg" />
  );
}

/** US-PROF-003 · Vérification d'identité : pièces par étape, soumission, statut de validation. */
export function KycScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const kyc = useQuery({ queryKey: ['me', 'kyc'], queryFn: getKyc });
  const [pending, setPending] = useState<KycDocType | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [captureFor, setCaptureFor] = useState<(typeof STEPS)[number] | null>(null);

  const upload = useMutation({
    mutationFn: async ({ type, file }: { type: KycDocType; file: File }) =>
      uploadKycDocument(type, await compressAvatar(file, 1280)),
    onSettled: () => {
      setPending(null);
      void qc.invalidateQueries({ queryKey: ['me', 'kyc'] });
    },
  });
  const remove = useMutation({
    mutationFn: deleteKycDocument,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['me', 'kyc'] }),
  });
  const submit = useMutation({
    mutationFn: submitKyc,
    onSuccess: () => {
      toast(t('kyc.submitted'));
      void qc.invalidateQueries({ queryKey: ['me'] });
    },
  });

  if (!kyc.data) return <main className="h-full bg-surface" />;
  const d = kyc.data;
  const locked = d.status === 'pending' || d.status === 'approved';
  const steps = STEPS.filter((s) => d.required.includes(s.type));
  const done = (type: KycDocType) => d.documents.find((x) => x.type === type);
  const complete = steps.every((s) => done(s.type));

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={t('kyc.title')} onBack={() => void navigate({ to: '/profile' })} />
      <p className="mt-4 rounded-card bg-primary-soft px-4 py-3 text-body text-primary-dark">
        {t('kyc.intro')}
      </p>

      {d.status === 'rejected' && d.rejectionReason ? (
        <p
          className="mt-3 rounded-card bg-destructive-soft px-4 py-3 text-body text-destructive"
          role="alert"
        >
          {t('kyc.rejected', { reason: d.rejectionReason })}
        </p>
      ) : null}

      <ol className="mt-5 flex flex-col gap-3">
        {steps.map((s, i) => {
          const doc = done(s.type);
          return (
            <li key={s.type} className="flex items-center gap-3 rounded-card bg-bg px-4 py-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-surface text-xl"
                aria-hidden
              >
                {doc ? '✅' : s.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold">
                  {i + 1}. {t(`kyc.steps.${s.type}.title`)}
                </p>
                <p className="text-caption text-ink-secondary">
                  {doc ? t('kyc.done') : t(`kyc.steps.${s.type}.hint`)}
                </p>
              </div>
              {doc ? (
                <div className="flex items-center gap-2">
                  <Thumb url={doc.url} />
                  {!locked ? (
                    <button
                      type="button"
                      aria-label={t('common.delete')}
                      className="text-destructive"
                      onClick={() => remove.mutate(doc.id)}
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
              ) : !locked ? (
                <button
                  type="button"
                  className="rounded-pill bg-primary px-3 py-2 text-caption font-bold text-white disabled:opacity-50"
                  disabled={pending !== null}
                  onClick={() => {
                    setCaptureFor(s);
                    setTimeout(() => fileRef.current?.click(), 0);
                  }}
                >
                  {pending === s.type ? '…' : t('kyc.take')}
                </button>
              ) : null}
            </li>
          );
        })}
        <li className="flex items-center gap-3 rounded-card bg-bg px-4 py-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-surface text-xl"
            aria-hidden
          >
            {d.status === 'approved' ? '🏅' : '🕒'}
          </span>
          <div className="flex-1">
            <p className="text-body font-semibold">
              {steps.length + 1}. {t('kyc.validation')}
            </p>
            <p className="text-caption text-ink-secondary">{t('kyc.validationHint')}</p>
          </div>
          <span
            className={`rounded-pill px-2.5 py-1 text-badge ${d.status === 'approved' ? 'bg-primary text-white' : d.status === 'pending' ? 'bg-gold-soft text-ink' : 'bg-surface text-ink-secondary'}`}
          >
            {t(`kyc.status.${d.status}`)}
          </span>
        </li>
      </ol>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture={captureFor?.capture}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && captureFor) {
            setPending(captureFor.type);
            upload.mutate({ type: captureFor.type, file: f });
          }
          e.target.value = '';
        }}
      />

      <div className="mt-auto pt-5">
        {!locked ? (
          <Button
            icon="✓"
            disabled={!complete}
            loading={submit.isPending}
            onClick={() => submit.mutate()}
          >
            {t('kyc.submit')}
          </Button>
        ) : null}
      </div>
    </main>
  );
}
