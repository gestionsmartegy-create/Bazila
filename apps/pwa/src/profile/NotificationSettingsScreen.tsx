import { NOTIFICATION_EVENTS, NOTIFICATION_GROUPS, type NotificationPrefs } from '@bazila/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { Toggle } from '../components/Toggle.js';
import { getNotificationPrefs, putNotificationPrefs } from '../lib/profile-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-PROF-005 · Notifications : interrupteur global, Push / SMS par événement, SMS de paiement verrouillé. */
export function NotificationSettingsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: ['me', 'notifications'], queryFn: getNotificationPrefs });
  const save = useMutation({
    mutationFn: putNotificationPrefs,
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: ['me', 'notifications'] });
      qc.setQueryData(['me', 'notifications'], next);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['me', 'notifications'] }),
  });
  if (!prefs.data) return <main className="h-full bg-bg" />;
  const p: NotificationPrefs = prefs.data;
  const set = (key: string, ch: 'push' | 'sms', v: boolean) =>
    save.mutate({
      ...p,
      events: { ...p.events, [key]: { ...(p.events[key] ?? { push: true, sms: true }), [ch]: v } },
    });

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('notifications.title')}
        onBack={() => void navigate({ to: '/profile' })}
      />
      <div className="mt-5 flex items-center justify-between rounded-card bg-surface px-4 py-4 shadow-card">
        <div>
          <p className="text-body font-bold">{t('notifications.all')}</p>
          <p className="text-caption text-ink-secondary">
            {p.enabled ? t('notifications.allOn') : t('notifications.allOff')}
          </p>
        </div>
        <Toggle
          label={t('notifications.all')}
          checked={p.enabled}
          onChange={(v) => save.mutate({ ...p, enabled: v })}
        />
      </div>

      {(Object.keys(NOTIFICATION_GROUPS) as (keyof typeof NOTIFICATION_GROUPS)[]).map((g) => (
        <section key={g} className="mt-5">
          <h2 className="mb-2 px-1 text-caption font-bold uppercase tracking-wide text-ink-secondary">
            {NOTIFICATION_GROUPS[g]}
          </h2>
          <div className="divide-y divide-black/5 rounded-card bg-surface shadow-card">
            {NOTIFICATION_EVENTS.filter((e) => e.group === g).map((e) => {
              const v = p.events[e.key] ?? { push: true, sms: true };
              const smsLocked = 'smsLocked' in e && e.smsLocked;
              return (
                <div key={e.key} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold">{e.label}</p>
                    {e.hint ? <p className="text-caption text-ink-secondary">{e.hint}</p> : null}
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-badge text-ink-secondary">PUSH</span>
                    <Toggle
                      label={`${e.label} push`}
                      checked={p.enabled && v.push}
                      disabled={!p.enabled}
                      onChange={(x) => set(e.key, 'push', x)}
                    />
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-badge text-ink-secondary">SMS</span>
                    <Toggle
                      label={`${e.label} SMS`}
                      checked={smsLocked || (p.enabled && v.sms)}
                      disabled={smsLocked || !p.enabled}
                      onChange={(x) => set(e.key, 'sms', x)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <p className="mt-4 pb-4 text-caption text-ink-secondary">{t('notifications.footnote')}</p>
    </main>
  );
}
