import {
  Ban,
  Download,
  Eye,
  Fingerprint,
  Grid3x3,
  History,
  KeyRound,
  MapPin,
  ScanFace,
  Smartphone,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Button } from '@bazila/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListRow, Section } from '../components/ListRow.js';
import { toast } from '../components/Toast.js';
import { Toggle } from '../components/Toggle.js';
import {
  cancelDeletion,
  deletePasskey,
  downloadExport,
  getDevices,
  getPasskeys,
  patchMe,
  requestDeletion,
  revokeDevice,
} from '../lib/profile-api.js';
import { queryClient } from '../lib/query-client.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';
import {
  biometricEnabled,
  biometricKind,
  disableBiometric,
  setDeclined,
} from '../lib/biometric.js';
import { isNative } from '../lib/platform.js';
import { platformAuthenticatorAvailable, registerPasskey } from '../lib/session-api.js';
import { setAccessToken } from '../lib/session.js';
import { getMe } from '../lib/users-api.js';
import { resetOnboarding } from '../onboarding/store.js';

const rel = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** US-PROF-006 · Confidentialité & Sécurité. */
export function PrivacyScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const devices = useQuery({ queryKey: ['me', 'devices'], queryFn: getDevices });
  const passkeys = useQuery({ queryKey: ['me', 'passkeys'], queryFn: getPasskeys });
  const bio = useQuery({
    queryKey: ['platform-auth'],
    queryFn: platformAuthenticatorAvailable,
    staleTime: Infinity,
  });
  // US-MOB-005 · Dans l'app : biométrie native du téléphone à la place de la passkey.
  const native = useQuery({
    queryKey: ['biometric', 'settings', me.data?.id],
    queryFn: async () => {
      const kind = await biometricKind();
      return { kind, on: kind ? await biometricEnabled(me.data!.id) : false };
    },
    enabled: isNative() && Boolean(me.data),
  });
  const nativeOff = useMutation({
    mutationFn: async () => {
      await disableBiometric(me.data!.id);
      setDeclined(me.data!.id, true); // ne plus la proposer à chaque connexion
    },
    onSuccess: () => {
      toast(t('biometric.off'));
      void native.refetch();
    },
  });
  const [showDevices, setShowDevices] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<0 | 1 | 2>(0);

  const inv = () => void qc.invalidateQueries({ queryKey: ['me'] });
  const patch = useMutation({ mutationFn: patchMe, onSuccess: inv });
  const enroll = useMutation({
    mutationFn: registerPasskey,
    onSuccess: () => {
      toast(t('privacy.passkeyOn'));
      inv();
    },
  });
  const unenroll = useMutation({
    mutationFn: async () => {
      for (const k of passkeys.data ?? []) await deletePasskey(k.id);
      try {
        localStorage.removeItem('bazila.passkeyEnrolled');
      } catch {
        /* ignore */
      }
    },
    onSuccess: inv,
  });
  const revoke = useMutation({ mutationFn: revokeDevice, onSuccess: inv });
  const exp = useMutation({
    mutationFn: downloadExport,
    onSuccess: () => toast(t('privacy.exportStarted')),
  });
  const del = useMutation({
    mutationFn: requestDeletion,
    onSuccess: () => {
      resetOnboarding();
      setAccessToken(null);
      void navigate({ to: '/onboarding/role', replace: true });
    },
  });
  const undel = useMutation({ mutationFn: cancelDeletion, onSuccess: inv });

  const clearHistory = () => {
    void queryClient.removeQueries({ queryKey: ['catalog'] });
    void caches
      ?.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('catalog') || k.startsWith('images'))
            .map((k) => caches.delete(k)),
        ),
      );
    toast(t('privacy.historyCleared'));
  };

  const u = me.data;
  if (!u) return <main className="h-full bg-bg" />;
  const hasPasskey = (passkeys.data?.length ?? 0) > 0;

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeaderWrap
        title={t('privacy.title')}
        onBack={() => void navigate({ to: '/profile' })}
      />

      <Section title={t('privacy.security')}>
        {isNative() ? (
          <ListRow
            icon={
              native.data?.kind === 'face-id' ? (
                <ScanFace size={20} strokeWidth={1.75} className="text-ink-secondary" />
              ) : (
                <Fingerprint size={20} strokeWidth={1.75} className="text-ink-secondary" />
              )
            }
            title={
              native.data?.kind ? t(`biometric.name.${native.data.kind}`) : t('privacy.biometric')
            }
            subtitle={
              native.data && !native.data.kind
                ? t('privacy.noSensor')
                : native.data?.on
                  ? t('biometric.on')
                  : t('privacy.disabled')
            }
            right={
              <Toggle
                label={t('privacy.biometric')}
                checked={Boolean(native.data?.on)}
                disabled={!native.data?.kind || nativeOff.isPending}
                onChange={(v) =>
                  v ? void navigate({ to: '/profile/biometric' }) : nativeOff.mutate()
                }
              />
            }
          />
        ) : (
          <ListRow
            icon={<KeyRound size={20} strokeWidth={1.75} className="text-ink-secondary" />}
            title={t('privacy.biometric')}
            subtitle={
              bio.data === false
                ? t('privacy.noSensor')
                : hasPasskey
                  ? t('privacy.enabled', { n: passkeys.data?.length ?? 0 })
                  : t('privacy.disabled')
            }
            right={
              <Toggle
                label={t('privacy.biometric')}
                checked={hasPasskey}
                disabled={bio.data === false || enroll.isPending || unenroll.isPending}
                onChange={(v) => (v ? enroll.mutate() : unenroll.mutate())}
              />
            }
          />
        )}
        <ListRow
          icon={<Grid3x3 size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.pin')}
          subtitle={t('privacy.pinHint')}
          onClick={() => void navigate({ to: '/profile/pin' })}
        />
        <ListRow
          icon={<Smartphone size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.devices')}
          subtitle={t('privacy.devicesCount', { n: devices.data?.length ?? 0 })}
          onClick={() => setShowDevices((s) => !s)}
        />
        {showDevices
          ? (devices.data ?? []).map((d) => (
              <div key={d.id} className="flex items-center gap-3 bg-bg/60 px-4 py-2 pl-[68px]">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body">
                    {d.deviceName ?? t('newDevice.unknownDevice')}{' '}
                    {d.current ? (
                      <span className="rounded-pill bg-primary px-2 py-0.5 text-badge text-white">
                        {t('privacy.thisDevice')}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-caption text-ink-secondary">{rel(d.lastUsedAt)}</p>
                </div>
                {!d.current ? (
                  <button
                    type="button"
                    className="text-caption font-bold text-destructive"
                    onClick={() => revoke.mutate(d.id)}
                  >
                    {t('privacy.revoke')}
                  </button>
                ) : null}
              </div>
            ))
          : null}
      </Section>

      <Section title={t('privacy.privacy')}>
        <ListRow
          icon={<Eye size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.visibility')}
          subtitle={
            u.profileVisibility === 'all'
              ? t('privacy.visibilityAll')
              : t('privacy.visibilityVerified')
          }
          right={
            <Toggle
              label={t('privacy.visibility')}
              checked={u.profileVisibility === 'all'}
              onChange={(v) => patch.mutate({ profileVisibility: v ? 'all' : 'verified' })}
            />
          }
        />
        <ListRow
          icon={<MapPin size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.location')}
          subtitle={
            u.locationSharing === 'region' ? t('privacy.locationRegion') : t('privacy.locationNone')
          }
          right={
            <Toggle
              label={t('privacy.location')}
              checked={u.locationSharing === 'region'}
              onChange={(v) => patch.mutate({ locationSharing: v ? 'region' : 'none' })}
            />
          }
        />
        <ListRow
          icon={<History size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.history')}
          subtitle={t('privacy.historyHint')}
          onClick={clearHistory}
          right={<span className="text-caption font-bold text-primary">{t('privacy.clear')}</span>}
        />
        <ListRow
          icon={<Ban size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.blocked')}
          subtitle={t('privacy.blockedHint')}
          onClick={() => void navigate({ to: '/profile/blocked' })}
        />
      </Section>

      <Section title={t('privacy.data')}>
        <ListRow
          icon={<Download size={20} strokeWidth={1.75} className="text-ink-secondary" />}
          title={t('privacy.export')}
          subtitle={t('privacy.exportHint')}
          onClick={() => exp.mutate()}
        />
        {u.deletionRequestedAt ? (
          <ListRow
            icon={<Undo2 size={20} strokeWidth={1.75} className="text-ink-secondary" />}
            title={t('privacy.cancelDeletion')}
            subtitle={t('privacy.deletionPending')}
            onClick={() => undel.mutate()}
          />
        ) : (
          <ListRow
            icon={<Trash2 size={20} strokeWidth={1.75} className="text-destructive" />}
            title={t('privacy.delete')}
            subtitle={t('privacy.deleteHint')}
            tone="danger"
            onClick={() => setConfirmDelete(1)}
          />
        )}
      </Section>

      {confirmDelete > 0 ? (
        <div className="mt-4 rounded-card bg-destructive-soft px-4 py-4">
          <p className="text-body font-bold text-destructive">
            {confirmDelete === 1 ? t('privacy.deleteConfirm1') : t('privacy.deleteConfirm2')}
          </p>
          <p className="mt-1 text-caption text-ink-secondary">{t('privacy.deleteGrace')}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="secondary" onClick={() => setConfirmDelete(0)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              loading={del.isPending}
              onClick={() => (confirmDelete === 1 ? setConfirmDelete(2) : del.mutate())}
            >
              {confirmDelete === 1 ? t('common.continue') : t('privacy.deleteNow')}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="pb-6" />
    </main>
  );
}

import { ScreenHeader } from '../components/ScreenHeader.js';
function ScreenHeaderWrap(props: { title: string; onBack: () => void }) {
  return <ScreenHeader {...props} />;
}
