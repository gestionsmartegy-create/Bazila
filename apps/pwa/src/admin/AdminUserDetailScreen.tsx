import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ListRow, Section } from '../components/ListRow.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import {
  ACTION_LABEL,
  certifyUser,
  decideFranchise,
  getAdminUser,
  logoutAllDevices,
  markVisitDone,
  reactivateUser,
  relativeDay,
  ROLE_LABEL,
  setUserRole,
  suspendUser,
} from '../lib/admin-api.js';
import { REGION_LABEL } from '../lib/catalog-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-ADM-005 · Fiche utilisateur : profil, rôles, KYC, appareils, actions journalisées. */
export function AdminUserDetailScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { id } = useParams({ strict: false }) as { id: string };
  const q = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () => getAdminUser(id),
    staleTime: 0,
  });
  const refresh = (msg: string) => {
    void qc.invalidateQueries({ queryKey: ['admin'] });
    toast(msg);
  };
  const suspend = useMutation({
    mutationFn: () => suspendUser(id),
    onSuccess: () => refresh(t('auser.suspendedToast')),
  });
  const reactivate = useMutation({
    mutationFn: () => reactivateUser(id),
    onSuccess: () => refresh(t('auser.reactivatedToast')),
  });
  const logout = useMutation({
    mutationFn: () => logoutAllDevices(id),
    onSuccess: () => refresh(t('auser.loggedOutToast')),
  });
  const role = useMutation({
    mutationFn: ({ r, a }: { r: string; a: 'add' | 'remove' }) => setUserRole(id, r, a),
    onSuccess: () => refresh(t('auser.roleToast')),
  });
  const franchise = useMutation({
    mutationFn: ({ fid, d }: { fid: string; d: 'approve' | 'reject' }) => decideFranchise(fid, d),
    onSuccess: (r) =>
      refresh(
        r.status === 'approved' ? t('auser.franchiseApproved') : t('auser.franchiseRejected'),
      ),
  });
  const certify = useMutation({
    mutationFn: (v: boolean) => certifyUser(id, v),
    onSuccess: (r) => refresh(r.isCertified ? t('auser.labelGranted') : t('auser.labelRevoked')),
  });
  const visitDone = useMutation({
    mutationFn: markVisitDone,
    onSuccess: () => refresh(t('auser.visitDone')),
  });
  const d = q.data;
  if (!d) return <main className="h-full bg-bg" />;
  const u = d.user;
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader title={u.name} onBack={() => void navigate({ to: '/admin/users' })} />
      <p className="text-caption text-ink-secondary">
        {u.phone}
        {u.region ? ` · ${REGION_LABEL[u.region] ?? u.region}` : ''} ·{' '}
        {t('auser.since', {
          d: new Date(u.memberSince).toLocaleDateString('fr-FR', {
            month: 'short',
            year: 'numeric',
          }),
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {u.roles.map((r) => (
          <span
            key={r}
            className="rounded-pill bg-surface px-2.5 py-1 text-caption font-semibold shadow-card"
          >
            {ROLE_LABEL[r] ?? r}
          </span>
        ))}
        {u.isSuspended ? (
          <span className="rounded-pill bg-destructive-soft px-2.5 py-1 text-caption font-bold text-destructive">
            {t('ausers.suspended')}
          </span>
        ) : null}
      </div>

      {d.franchiseRequest?.status === 'pending' ? (
        <section className="mt-4 rounded-card bg-gold-soft p-4">
          <h2 className="text-body font-bold">🏪 {t('auser.franchisePending')}</h2>
          <p className="text-caption text-ink-secondary">
            {relativeDay(d.franchiseRequest.createdAt)}
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              variant="destructive"
              className="flex-1"
              icon="✕"
              loading={franchise.isPending}
              onClick={() => franchise.mutate({ fid: d.franchiseRequest!.id, d: 'reject' })}
            >
              {t('akyc.reject')}
            </Button>
            <Button
              className="flex-1"
              icon="✓"
              loading={franchise.isPending}
              onClick={() => franchise.mutate({ fid: d.franchiseRequest!.id, d: 'approve' })}
            >
              {t('akyc.approve')}
            </Button>
          </div>
        </section>
      ) : null}

      <Section title={t('auser.profile')}>
        <ListRow
          icon="🪪"
          title={t('profileHome.kyc')}
          subtitle={`${t(`kyc.status.${u.kycStatus}`)} · ${t('auser.docs', { n: d.kycDocCount })}`}
          onClick={() => void navigate({ to: '/admin/kyc/$userId', params: { userId: u.id } })}
        />
        <ListRow icon="📦" title={t('auser.products')} subtitle={String(d.productsCount)} />
        <ListRow icon="🤝" title={t('auser.offers')} subtitle={String(d.offersCount)} />
        <ListRow
          icon="📱"
          title={t('auser.devices')}
          subtitle={
            d.devices.length
              ? d.devices
                  .map(
                    (x) =>
                      `${x.deviceName ?? t('auser.unknownDevice')} · ${relativeDay(x.lastUsedAt)}`,
                  )
                  .join(' · ')
              : t('auser.noDevices')
          }
        />
        {u.email ? <ListRow icon="✉️" title="E-mail" subtitle={u.email} /> : null}
      </Section>

      <Section title={t('auser.actions')}>
        {u.isSuspended ? (
          <ListRow
            icon="✅"
            title={t('auser.reactivate')}
            subtitle={t('auser.reactivateHint')}
            onClick={() => reactivate.mutate()}
          />
        ) : (
          <ListRow
            icon="⛔"
            tone="danger"
            title={t('auser.suspend')}
            subtitle={t('auser.suspendHint')}
            onClick={() => suspend.mutate()}
          />
        )}
        <ListRow
          icon="🔌"
          title={t('auser.logoutAll')}
          subtitle={t('auser.logoutAllHint', { n: d.devices.length })}
          onClick={() => logout.mutate()}
        />
        {u.roles.includes('producteur') || u.roles.includes('franchise') ? (
          <ListRow
            icon="🏅"
            title={u.isCertified ? t('auser.revokeLabel') : t('auser.grantLabel')}
            subtitle={t('auser.labelHint')}
            onClick={() => certify.mutate(!u.isCertified)}
          />
        ) : null}
        {d.visitRequests
          .filter((v) => v.status === 'pending')
          .map((v) => (
            <ListRow
              key={v.id}
              icon="📅"
              title={t('auser.visitPending', { slot: v.slot })}
              subtitle={t('auser.visitHint')}
              onClick={() => visitDone.mutate(v.id)}
            />
          ))}
        <ListRow
          icon="🧑🏾‍💼"
          title={u.roles.includes('agent') ? t('auser.removeAgent') : t('auser.addAgent')}
          subtitle={t('auser.agentHint')}
          onClick={() =>
            role.mutate({ r: 'agent', a: u.roles.includes('agent') ? 'remove' : 'add' })
          }
        />
        {u.roles.includes('franchise') ? (
          <ListRow
            icon="🏪"
            tone="danger"
            title={t('auser.removeFranchise')}
            onClick={() => role.mutate({ r: 'franchise', a: 'remove' })}
          />
        ) : null}
      </Section>

      <Section title={t('auser.history')}>
        {d.history.length ? (
          d.history.map((h) => (
            <ListRow
              key={h.id}
              icon="📝"
              title={ACTION_LABEL[h.action] ?? h.action}
              subtitle={`${new Date(h.createdAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${h.details?.['reason'] ? ` · ${String(h.details['reason'])}` : ''}${h.details?.['role'] ? ` · ${ROLE_LABEL[String(h.details['role'])] ?? ''}` : ''}`}
            />
          ))
        ) : (
          <ListRow icon="📝" title={t('auser.noHistory')} />
        )}
      </Section>
      <div className="pb-4" />
    </main>
  );
}
