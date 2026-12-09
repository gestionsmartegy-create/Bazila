import { CATEGORY_LABELS, formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { BadgeCheck, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { emojiFor, REGION_LABEL } from '../lib/catalog-api.js';
import { getSummary, photoSrc, publishProduct } from '../lib/producer-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import { getMe } from '../lib/users-api.js';

/** US-PROD-006 · Vérifier et publier : revenu potentiel, commission BAZILA, net. */
export function ProductConfirmStep() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.surface);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const summary = useQuery({
    queryKey: ['producer', 'summary', id],
    queryFn: () => getSummary(id),
  });
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const publish = useMutation({
    mutationFn: () => publishProduct(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['producer'] });
      void qc.invalidateQueries({ queryKey: ['catalog-pages'] });
      toast(t('pconfirm.published'));
      void navigate({ to: '/home', replace: true });
    },
  });
  const s = summary.data;
  if (!s) return <main className="h-full bg-surface" />;
  const p = s.product;
  const location = [me.data?.commune, me.data?.region ? REGION_LABEL[me.data.region] : null]
    .filter(Boolean)
    .join(', ');
  const isPublished = p.status === 'active';

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-surface px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('pconfirm.title')}
        onBack={() => void navigate({ to: '/producer/products/$id/quantity', params: { id } })}
      />
      <p className="mt-2 text-caption text-ink-secondary">{t('pcreate.step', { n: 3 })}</p>

      <section className="mt-3 overflow-hidden rounded-card bg-bg shadow-card">
        <div className="relative flex h-40 items-center justify-center bg-primary-soft">
          {p.photoUrls[0] ? (
            <img src={photoSrc(p.photoUrls[0])} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-6xl">{emojiFor(p)}</span>
          )}
          {me.data && me.data.kycStatus === 'approved' ? (
            <span className="absolute left-3 top-3 flex items-center gap-1 rounded-pill bg-primary px-2 py-0.5 text-badge text-white">
              <BadgeCheck size={14} strokeWidth={2} aria-hidden /> BAZILA
            </span>
          ) : null}
        </div>
        <div className="px-4 py-3">
          <h2 className="text-title2">{p.name}</h2>
          <p className="text-caption text-ink-secondary">
            {CATEGORY_LABELS[p.category]}
            {location ? ` · ${location}` : ''}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-cardgap">
            <div className="rounded-card bg-surface px-3 py-2">
              <p className="text-badge uppercase text-ink-secondary">{t('pconfirm.quantity')}</p>
              <p className="text-title2">{p.quantityKg.toLocaleString('fr-FR')} kg</p>
            </div>
            <div className="rounded-card bg-surface px-3 py-2">
              <p className="text-badge uppercase text-ink-secondary">{t('pconfirm.price')}</p>
              <p className="text-title2">{formatFcfa(p.pricePerKg)}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 rounded-card bg-bg px-4 py-4">
        <h3 className="text-body font-bold">{t('pconfirm.summary')}</h3>
        <div className="mt-2 flex justify-between text-body">
          <span>{t('pconfirm.gross')}</span>
          <span>{formatFcfa(s.gross)}</span>
        </div>
        <div className="mt-1 flex justify-between text-body text-ink-secondary">
          <span>{t('pconfirm.commission', { n: s.commissionPercent })}</span>
          <span>−{formatFcfa(s.commission)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t border-black/5 pt-2 text-title2 text-primary-dark">
          <span>{t('pconfirm.net')}</span>
          <span>{formatFcfa(s.net)}</span>
        </div>
      </section>

      {publish.isError ? (
        <p className="mt-3 text-caption text-destructive" role="alert">
          {t('phone.errors.network')}
        </p>
      ) : null}
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Button
          icon={<Send size={18} strokeWidth={2} />}
          loading={publish.isPending}
          disabled={p.missing.length > 0}
          onClick={() => publish.mutate()}
        >
          {isPublished ? t('pconfirm.saveChanges') : t('pconfirm.publish')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            toast(t('pconfirm.draftSaved'));
            void navigate({ to: '/producer/products' });
          }}
        >
          {t('pconfirm.saveDraft')}
        </Button>
      </div>
    </main>
  );
}
