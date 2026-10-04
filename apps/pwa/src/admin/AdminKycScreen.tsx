import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  approveKyc,
  DOC_LABEL,
  getKycQueue,
  relativeDay,
  ROLE_ICON,
  ROLE_LABEL,
} from '../lib/admin-api.js';
import { REGION_LABEL } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

type Tab = 'pending' | 'approved' | 'rejected';

/** US-ADM-003 · File de validation KYC : onglets, cartes prioritaires, approbation rapide. */
export function AdminKycScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('pending');
  const q = useQuery({
    queryKey: ['admin', 'kyc', tab],
    queryFn: () => getKycQueue(tab),
    staleTime: 0,
  });
  const approve = useMutation({
    mutationFn: approveKyc,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      toast(t('akyc.approved'));
    },
  });
  const counts = q.data?.counts;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('akyc.title')}
        onBack={() => void navigate({ to: '/home' })}
        right={
          counts?.pending ? (
            <span className="rounded-pill bg-destructive-soft px-2.5 py-1 text-caption font-bold text-destructive">
              {t('akyc.pendingBadge', { n: counts.pending })}
            </span>
          ) : null
        }
      />
      <div className="mt-3 grid grid-cols-3 rounded-card bg-surface p-1 shadow-card" role="tablist">
        {(['pending', 'approved', 'rejected'] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-button py-2 text-caption font-bold ${tab === k ? 'bg-bg text-ink shadow-card' : 'text-ink-secondary'}`}
          >
            {t(`akyc.tab.${k}`)}
            {k === 'pending' && counts ? ` (${counts.pending})` : ''}
          </button>
        ))}
      </div>
      {tab === 'pending' ? (
        <p className="mt-2 text-caption text-ink-secondary">{t('akyc.sla')}</p>
      ) : null}
      <ul className="mt-3 flex flex-col gap-cardgap pb-4">
        {(q.data?.items ?? []).map(({ user: u, docTypes, submittedAt, priority }) => (
          <li key={u.id} className="rounded-card bg-surface p-4 shadow-card">
            <div className="flex items-start gap-3">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-button bg-bg text-2xl"
                aria-hidden
              >
                {ROLE_ICON[u.roles.find((r) => r !== 'acheteur') ?? u.roles[0] ?? 'acheteur']}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-body font-bold">
                  <span className="truncate">{u.name}</span>
                  {priority && tab === 'pending' ? (
                    <span className="rounded-pill bg-gold-soft px-2 py-0.5 text-[10px] font-bold text-ink">
                      {t('akyc.priority')}
                    </span>
                  ) : null}
                </p>
                <p className="text-caption text-ink-secondary">
                  {u.roles.map((r) => ROLE_LABEL[r] ?? r).join(' · ')}
                  {u.region ? ` · ${REGION_LABEL[u.region] ?? u.region}` : ''}
                </p>
                <p className="text-caption text-ink-secondary">
                  KYC:{' '}
                  {docTypes.length
                    ? docTypes.map((d) => DOC_LABEL[d] ?? d).join(' + ')
                    : t('akyc.noDocs')}{' '}
                  · {relativeDay(submittedAt)}
                </p>
                {tab === 'rejected' && u.kycRejectionReason ? (
                  <p className="mt-1 text-caption text-destructive">{u.kycRejectionReason}</p>
                ) : null}
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="flex-1 rounded-button bg-primary-soft py-2.5 text-caption font-bold text-primary-dark"
                onClick={() =>
                  void navigate({ to: '/admin/kyc/$userId', params: { userId: u.id } })
                }
              >
                👁 {t('akyc.view')}
              </button>
              {tab === 'pending' ? (
                <>
                  <button
                    type="button"
                    className="flex-1 rounded-button bg-primary py-2.5 text-caption font-bold text-white"
                    disabled={approve.isPending}
                    onClick={() => approve.mutate(u.id)}
                  >
                    ✓ {t('akyc.approve')}
                  </button>
                  <button
                    type="button"
                    aria-label={t('akyc.reject')}
                    className="w-11 rounded-button bg-destructive-soft text-body text-destructive"
                    onClick={() =>
                      void navigate({
                        to: '/admin/kyc/$userId',
                        params: { userId: u.id },
                        search: { reject: 1 } as never,
                      })
                    }
                  >
                    ✕
                  </button>
                </>
              ) : null}
            </div>
          </li>
        ))}
        {q.data && q.data.items.length === 0 ? (
          <li className="mt-10 text-center text-body text-ink-secondary">{t('akyc.empty')}</li>
        ) : null}
      </ul>
    </main>
  );
}
