import { formatFcfa } from '@bazila/shared';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  getDisputes,
  mediateDispute,
  relativeDay,
  resolveDispute,
  type DisputeDto,
  type DisputeStatus,
} from '../lib/admin-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-ADM-004 · Litiges : filtres, cartes avec urgence, remboursement total / partiel, médiation. */
export function AdminDisputesScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<DisputeStatus>('open');
  const q = useQuery({
    queryKey: ['admin', 'disputes', tab],
    queryFn: () => getDisputes(tab),
    staleTime: 0,
  });
  const [refundFor, setRefundFor] = useState<DisputeDto | null>(null);
  const [mode, setMode] = useState<'refund_full' | 'refund_partial' | 'rejected'>('refund_full');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [mediateFor, setMediateFor] = useState<DisputeDto | null>(null);
  const [medNote, setMedNote] = useState('');
  const inv = (msg: string) => {
    void qc.invalidateQueries({ queryKey: ['admin'] });
    toast(msg);
  };
  const resolve = useMutation({
    mutationFn: () =>
      resolveDispute(refundFor!.id, {
        resolution: mode,
        ...(mode === 'refund_partial' ? { refundFcfa: Number(amount) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => (setRefundFor(null), setNote(''), inv(t('adisputes.resolved'))),
    onError: () => toast(t('adisputes.error')),
  });
  const mediate = useMutation({
    mutationFn: () => mediateDispute(mediateFor!.id, medNote.trim()),
    onSuccess: () => (setMediateFor(null), setMedNote(''), inv(t('adisputes.mediated'))),
    onError: () => toast(t('adisputes.error')),
  });
  const counts = q.data?.counts;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('adisputes.title')}
        onBack={() => void navigate({ to: '/home' })}
        right={
          counts?.open ? (
            <span className="rounded-pill bg-destructive-soft px-2.5 py-1 text-caption font-bold text-destructive">
              {t('adisputes.openCount', { n: counts.open })}
            </span>
          ) : null
        }
      />
      <div className="mt-3 grid grid-cols-3 rounded-card bg-surface p-1 shadow-card" role="tablist">
        {(['open', 'in_progress', 'resolved'] as DisputeStatus[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-button py-2 text-caption font-bold ${tab === k ? 'bg-bg text-ink shadow-card' : 'text-ink-secondary'}`}
          >
            {t(`adisputes.tab.${k}`)}
            {counts ? ` (${counts[k]})` : ''}
          </button>
        ))}
      </div>
      <ul className="mt-3 flex flex-col gap-cardgap pb-4">
        {(q.data?.items ?? []).map((d) => (
          <li
            key={d.id}
            className={`rounded-card bg-surface p-4 shadow-card ${d.urgent ? 'ring-2 ring-destructive' : ''}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-body font-bold">{d.typeLabel}</p>
                <p className="text-caption text-ink-secondary">
                  #{d.reference} · {relativeDay(d.createdAt)}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-pill px-2.5 py-1 text-[11px] font-bold ${d.status === 'resolved' ? 'bg-primary-soft text-primary-dark' : d.urgent ? 'bg-destructive-soft text-destructive' : d.status === 'in_progress' ? 'bg-gold-soft text-ink' : 'bg-bg text-ink'}`}
              >
                {d.status === 'resolved'
                  ? `✓ ${t('adisputes.tab.resolved')}`
                  : d.urgent
                    ? `🔴 ${t('adisputes.urgent')}`
                    : t(`adisputes.tab.${d.status}`)}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-caption">
              <p>
                <span className="text-ink-secondary">{t('adisputes.buyer')}</span>
                <br />
                <span className="font-semibold">{d.buyer.name}</span>
              </p>
              <p>
                <span className="text-ink-secondary">{t('adisputes.producer')}</span>
                <br />
                <span className="font-semibold">{d.producer.name}</span>
              </p>
            </div>
            {d.order ? (
              <p className="mt-2 text-caption text-ink-secondary">
                {d.order.product} ·{' '}
                <span className="font-bold text-ink">{formatFcfa(d.order.totalFcfa)}</span> · #
                {d.order.reference}
              </p>
            ) : null}
            <p className="mt-2 rounded-card bg-bg px-3 py-2 text-caption">« {d.description} »</p>
            {d.adminNote ? (
              <p className="mt-1 text-caption text-ink-secondary">🛡️ {d.adminNote}</p>
            ) : null}
            {d.status === 'resolved' ? (
              <p className="mt-2 text-caption font-semibold text-primary-dark">
                {d.resolution === 'rejected'
                  ? t('adisputes.noRefund')
                  : t('adisputes.refunded', { amount: formatFcfa(d.refundFcfa) })}
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="rounded-button bg-primary py-2.5 text-caption font-bold text-white"
                  onClick={() => {
                    setRefundFor(d);
                    setMode('refund_full');
                    setAmount(String(d.order?.totalFcfa ?? 0));
                  }}
                >
                  💸 {t('adisputes.refund')}
                </button>
                <button
                  type="button"
                  className="rounded-button bg-bg py-2.5 text-caption font-bold text-ink"
                  onClick={() => setMediateFor(d)}
                >
                  💬 {t('adisputes.mediation')}
                </button>
              </div>
            )}
          </li>
        ))}
        {q.data && q.data.items.length === 0 ? (
          <li className="mt-10 text-center text-body text-ink-secondary">{t('adisputes.empty')}</li>
        ) : null}
      </ul>

      {refundFor ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setRefundFor(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">
              {t('adisputes.resolveTitle', { ref: refundFor.reference })}
            </h2>
            <p className="text-caption text-ink-secondary">
              {t('adisputes.resolveHint', { total: formatFcfa(refundFor.order?.totalFcfa ?? 0) })}
            </p>
            <div className="mt-3 flex flex-col gap-2" role="radiogroup">
              {(['refund_full', 'refund_partial', 'rejected'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-card border-2 px-4 py-2.5 text-left text-body ${mode === m ? 'border-primary bg-primary-soft' : 'border-transparent bg-bg'}`}
                >
                  {t(`adisputes.mode.${m}`)}
                </button>
              ))}
            </div>
            {mode === 'refund_partial' ? (
              <input
                type="number"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-label={t('adisputes.amount')}
                className="mt-2 w-full rounded-button border border-black/10 bg-bg px-3 py-2 text-body font-bold tabular-nums"
              />
            ) : null}
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={600}
              placeholder={t('adisputes.notePlaceholder')}
              aria-label={t('adisputes.note')}
              className="mt-2 w-full rounded-card border border-black/10 bg-bg px-3 py-2 text-body"
            />
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                icon="✓"
                disabled={mode === 'refund_partial' && !(Number(amount) > 0)}
                loading={resolve.isPending}
                onClick={() => resolve.mutate()}
              >
                {t('adisputes.confirmResolve')}
              </Button>
              <Button variant="ghost" onClick={() => setRefundFor(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
      {mediateFor ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          role="presentation"
          onClick={() => setMediateFor(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-[28px] bg-surface px-page pt-5 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-title2">
              {t('adisputes.mediationTitle', { ref: mediateFor.reference })}
            </h2>
            <p className="text-caption text-ink-secondary">{t('adisputes.mediationHint')}</p>
            <textarea
              value={medNote}
              onChange={(e) => setMedNote(e.target.value)}
              rows={3}
              maxLength={600}
              placeholder={t('adisputes.mediationPlaceholder')}
              aria-label={t('adisputes.note')}
              className="mt-3 w-full rounded-card border border-black/10 bg-bg px-3 py-2 text-body"
            />
            <div className="mt-4 flex flex-col gap-2 pb-4">
              <Button
                icon="💬"
                disabled={medNote.trim().length < 5}
                loading={mediate.isPending}
                onClick={() => mediate.mutate()}
              >
                {t('adisputes.sendMediation')}
              </Button>
              <Button variant="ghost" onClick={() => setMediateFor(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
