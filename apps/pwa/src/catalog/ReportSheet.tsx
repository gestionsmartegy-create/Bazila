import { Button } from '@bazila/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban, Flag } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '../components/Toast.js';
import type { ProductDetail } from '../lib/catalog-api.js';
import {
  blockUser,
  REPORT_REASONS,
  reportContent,
  type ReportReason,
  unblockUser,
} from '../lib/moderation-api.js';

interface Props {
  product: ProductDetail;
  open: boolean;
  onClose: () => void;
}

/** Règle App Store 1.2 : signaler une annonce, bloquer ou débloquer son producteur. */
export function ReportSheet({ product, open, onClose }: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [step, setStep] = useState<'menu' | 'report'>('menu');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const name = product.producer.name;
  const blocked = Boolean(product.producer.blockedByMe);

  const close = () => {
    setStep('menu');
    setReason(null);
    setDetails('');
    onClose();
  };
  const refresh = () =>
    Promise.all(
      ['product', 'catalog', 'catalog-pages', 'favorites', 'blocks'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    );

  const report = useMutation({
    mutationFn: () =>
      reportContent({
        target: 'product',
        id: product.id,
        reason: reason!,
        ...(details.trim() ? { details: details.trim() } : {}),
      }),
    onSuccess: (r) => {
      toast(t('moderation.sent', { ref: r.reference }));
      close();
    },
    onError: () => toast(t('moderation.error')),
  });
  const block = useMutation({
    mutationFn: () => (blocked ? unblockUser(product.producer.id) : blockUser(product.producer.id)),
    onSuccess: async () => {
      toast(t(blocked ? 'moderation.unblocked' : 'moderation.blocked', { name }));
      await refresh();
      close();
    },
    onError: () => toast(t('moderation.error')),
  });

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/40"
      role="presentation"
      onClick={close}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-pill bg-black/15" aria-hidden />
        {step === 'menu' ? (
          <>
            <h2 id="report-title" className="sr-only">
              {t('product.more')}
            </h2>
            <ul className="flex flex-col pb-2">
              <li>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 py-3 text-left active:bg-black/5"
                  onClick={() => setStep('report')}
                >
                  <Flag size={20} strokeWidth={1.75} className="shrink-0 text-ink-secondary" />
                  <span className="flex-1">
                    <span className="block text-body font-semibold">{t('moderation.report')}</span>
                    <span className="block text-caption text-ink-secondary">
                      {t('moderation.reportHint')}
                    </span>
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  disabled={block.isPending}
                  className="flex w-full items-center gap-3 py-3 text-left active:bg-black/5"
                  onClick={() => block.mutate()}
                >
                  <Ban
                    size={20}
                    strokeWidth={1.75}
                    className={`shrink-0 ${blocked ? 'text-ink-secondary' : 'text-destructive'}`}
                  />
                  <span className="flex-1">
                    <span
                      className={`block text-body font-semibold ${blocked ? '' : 'text-destructive'}`}
                    >
                      {blocked
                        ? `${t('moderation.unblock')} ${name}`
                        : t('moderation.block', { name })}
                    </span>
                    {blocked ? null : (
                      <span className="block text-caption text-ink-secondary">
                        {t('moderation.blockHint')}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            </ul>
            <div className="pb-4">
              <Button variant="ghost" onClick={close}>
                {t('common.cancel')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2 id="report-title" className="text-title2">
              {t('moderation.reportTitle')}
            </h2>
            <p className="text-caption text-ink-secondary">{t('moderation.reportHint')}</p>
            <fieldset className="mt-3 flex flex-col">
              <legend className="sr-only">{t('moderation.reportTitle')}</legend>
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  className="flex min-h-[48px] items-center gap-3 border-b border-black/5 text-body"
                >
                  <input
                    type="radio"
                    name="reason"
                    value={r}
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="h-5 w-5 accent-primary"
                  />
                  {t(`moderation.reasons.${r}`)}
                </label>
              ))}
            </fieldset>
            <label className="mt-3 block text-caption font-semibold">
              {t('moderation.details')}
              <textarea
                value={details}
                maxLength={500}
                rows={3}
                onChange={(e) => setDetails(e.target.value)}
                className="mt-1 w-full rounded-card border border-black/10 bg-bg px-3 py-2 text-body"
              />
            </label>
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button disabled={!reason} loading={report.isPending} onClick={() => report.mutate()}>
                {t('moderation.send')}
              </Button>
              <Button variant="ghost" onClick={close}>
                {t('common.cancel')}
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
