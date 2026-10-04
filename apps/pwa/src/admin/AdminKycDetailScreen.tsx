import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  ACTION_LABEL,
  approveKyc,
  DOC_LABEL,
  fetchAdminImage,
  getKycDetail,
  rejectKyc,
  relativeDay,
  ROLE_LABEL,
} from '../lib/admin-api.js';
import { REGION_LABEL } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

function Doc({
  url,
  label,
  tall = false,
  onOpen,
}: {
  url: string;
  label: string;
  tall?: boolean;
  onOpen: (src: string) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchAdminImage(url)
      .then((s) => alive && setSrc(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <figure className="min-w-0">
      <button
        type="button"
        onClick={() => src && onOpen(src)}
        className={`block w-full overflow-hidden rounded-card bg-bg ${tall ? 'aspect-[3/4]' : 'aspect-[16/10]'}`}
        aria-label={`${label} — zoom`}
      >
        {src ? <img src={src} alt={label} className="h-full w-full object-cover" /> : null}
      </button>
      <figcaption className="mt-1 text-center text-caption text-ink-secondary">{label}</figcaption>
    </figure>
  );
}

/** US-ADM-003 · Dossier KYC : pièces, comparaison selfie / CNI, historique, approuver / refuser avec motif. */
export function AdminKycDetailScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { userId } = useParams({ strict: false }) as { userId: string };
  const search = useSearch({ strict: false }) as { reject?: number };
  const q = useQuery({
    queryKey: ['admin', 'kyc', 'detail', userId],
    queryFn: () => getKycDetail(userId),
    staleTime: 0,
  });
  const [zoom, setZoom] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(Boolean(search.reject));
  const [reason, setReason] = useState('illisible');
  const [details, setDetails] = useState('');
  const done = (msg: string) => {
    void qc.invalidateQueries({ queryKey: ['admin'] });
    toast(msg);
    void navigate({ to: '/admin/kyc' });
  };
  const approve = useMutation({
    mutationFn: () => approveKyc(userId),
    onSuccess: () => done(t('akyc.approved')),
  });
  const reject = useMutation({
    mutationFn: () =>
      rejectKyc(userId, details.trim() ? { reason, details: details.trim() } : { reason }),
    onSuccess: () => done(t('akyc.rejected')),
  });
  const d = q.data;
  if (!d) return <main className="h-full bg-surface" />;
  const byType = Object.fromEntries(d.documents.map((x) => [x.type, x]));
  const u = d.user;
  const pending = u.kycStatus === 'pending';
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader title={u.name} onBack={() => void navigate({ to: '/admin/kyc' })} />
      <p className="text-caption text-ink-secondary">
        {u.roles.map((r) => ROLE_LABEL[r] ?? r).join(' · ')}
        {u.region ? ` · ${REGION_LABEL[u.region] ?? u.region}` : ''} · {u.phone}
      </p>
      <p className="mt-1 text-caption">
        <span
          className={`rounded-pill px-2 py-0.5 text-badge ${u.kycStatus === 'approved' ? 'bg-primary-soft text-primary-dark' : u.kycStatus === 'rejected' ? 'bg-destructive-soft text-destructive' : 'bg-gold-soft text-ink'}`}
        >
          {t(`kyc.status.${u.kycStatus}`)}
        </span>
        {u.kycSubmittedAt ? (
          <span className="ml-2 text-ink-secondary">
            {t('akyc.submitted', { when: relativeDay(u.kycSubmittedAt) })}
          </span>
        ) : null}
      </p>

      <section className="mt-4">
        <h2 className="text-caption font-bold uppercase tracking-wide text-ink-secondary">
          {t('akyc.compare')}
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {byType['selfie'] ? (
            <Doc url={byType['selfie'].url} label={DOC_LABEL['selfie']!} tall onOpen={setZoom} />
          ) : (
            <p className="text-caption text-ink-secondary">
              {t('akyc.missing', { doc: DOC_LABEL['selfie'] })}
            </p>
          )}
          {byType['cni_front'] ? (
            <Doc
              url={byType['cni_front'].url}
              label={DOC_LABEL['cni_front']!}
              tall
              onOpen={setZoom}
            />
          ) : (
            <p className="text-caption text-ink-secondary">
              {t('akyc.missing', { doc: DOC_LABEL['cni_front'] })}
            </p>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {byType['cni_back'] ? (
            <Doc url={byType['cni_back'].url} label={DOC_LABEL['cni_back']!} onOpen={setZoom} />
          ) : null}
          {byType['farm'] ? (
            <Doc url={byType['farm'].url} label={DOC_LABEL['farm']!} onOpen={setZoom} />
          ) : null}
        </div>
      </section>

      {d.history.length ? (
        <section className="mt-5">
          <h2 className="text-caption font-bold uppercase tracking-wide text-ink-secondary">
            {t('akyc.history')}
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {d.history.map((h) => (
              <li key={h.id} className="rounded-card bg-bg px-3 py-2 text-caption">
                <span className="font-bold">{ACTION_LABEL[h.action] ?? h.action}</span> ·{' '}
                {new Date(h.createdAt).toLocaleString('fr-FR', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {h.details && 'details' in h.details && h.details['details'] ? (
                  <span className="text-ink-secondary"> — {String(h.details['details'])}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {pending ? (
        rejecting ? (
          <section className="mt-5 rounded-card bg-destructive-soft p-4">
            <h2 className="text-body font-bold text-destructive">{t('akyc.rejectTitle')}</h2>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={t('akyc.reason')}
            >
              {d.reasons.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  role="radio"
                  aria-checked={reason === r.code}
                  onClick={() => setReason(r.code)}
                  className={`rounded-pill px-3 py-1.5 text-caption font-semibold ${reason === r.code ? 'bg-destructive text-white' : 'bg-surface text-ink'}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder={t('akyc.detailsPlaceholder')}
              aria-label={t('akyc.details')}
              className="mt-3 w-full rounded-card border border-black/10 bg-surface px-3 py-2 text-body"
            />
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setRejecting(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                icon="✕"
                className="flex-1"
                loading={reject.isPending}
                onClick={() => reject.mutate()}
              >
                {t('akyc.confirmReject')}
              </Button>
            </div>
          </section>
        ) : (
          <div className="mt-auto flex flex-col gap-2 pt-5">
            <Button icon="✓" loading={approve.isPending} onClick={() => approve.mutate()}>
              {t('akyc.approve')}
            </Button>
            <Button variant="destructive" icon="✕" onClick={() => setRejecting(true)}>
              {t('akyc.reject')}
            </Button>
          </div>
        )
      ) : null}

      {zoom ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-label="Zoom"
          onClick={() => setZoom(null)}
        >
          <img src={zoom} alt="" className="max-h-full max-w-full object-contain" />
          <button
            type="button"
            className="absolute right-4 top-4 rounded-pill bg-white/20 px-3 py-1.5 text-body font-bold text-white safe-top"
            onClick={() => setZoom(null)}
          >
            ✕
          </button>
        </div>
      ) : null}
    </main>
  );
}
