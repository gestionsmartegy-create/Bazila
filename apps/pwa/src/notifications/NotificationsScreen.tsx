import { Bell } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../components/ScreenHeader.js';
import {
  dayGroup,
  getInbox,
  markAllRead,
  markRead,
  TYPE_ACCENT,
  TYPE_ICON,
  type NotificationDto,
} from '../lib/inbox-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** US-NOTIF-001 · Centre de notifications groupé par jour, « Tout lire », tap → écran concerné. */
export function NotificationsScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['inbox'], queryFn: getInbox, refetchInterval: 30_000 });
  const inv = () => void qc.invalidateQueries({ queryKey: ['inbox'] });
  const readAll = useMutation({ mutationFn: markAllRead, onSuccess: inv });
  const readOne = useMutation({ mutationFn: markRead, onSuccess: inv });
  const items = q.data?.items ?? [];
  const groups = items.reduce<{ label: string; items: NotificationDto[] }[]>((acc, n) => {
    const label = dayGroup(n.createdAt);
    const g = acc.find((x) => x.label === label);
    if (g) g.items.push(n);
    else acc.push({ label, items: [n] });
    return acc;
  }, []);
  const open = (n: NotificationDto) => {
    if (!n.read) readOne.mutate(n.id);
    if (n.link) void navigate({ to: n.link });
  };

  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('inbox.title')}
        onBack={() => (history.length > 1 ? history.back() : void navigate({ to: '/home' }))}
        right={
          q.data?.unread ? (
            <button
              type="button"
              className="text-caption font-bold text-primary"
              disabled={readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              {t('inbox.readAll')}
            </button>
          ) : null
        }
      />
      {q.data && items.length === 0 ? (
        <div className="mt-16 text-center text-ink-secondary">
          <Bell size={40} strokeWidth={1.5} className="mx-auto" aria-hidden />
          <p className="mt-2 text-body">{t('inbox.empty')}</p>
        </div>
      ) : null}
      {groups.map((g) => (
        <section key={g.label} className="mt-4 shrink-0">
          <h2 className="text-caption font-bold uppercase tracking-wide text-ink-secondary">
            {g.label}
          </h2>
          <ul className="mt-2 flex flex-col gap-cardgap">
            {g.items.map((n) => {
              const Icon = TYPE_ICON[n.type];
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => open(n)}
                    className={`flex w-full items-start gap-3 rounded-card border-l-4 bg-surface px-4 py-3 text-left shadow-card ${TYPE_ACCENT[n.type]} ${n.read ? 'opacity-70' : ''}`}
                  >
                    <Icon
                      size={20}
                      strokeWidth={1.75}
                      className="mt-0.5 shrink-0 text-ink-secondary"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`text-body ${n.read ? 'font-semibold' : 'font-bold'}`}>
                          {n.title}
                        </span>
                        <time
                          className="shrink-0 text-caption text-ink-secondary"
                          dateTime={n.createdAt}
                        >
                          {new Date(n.createdAt).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </time>
                      </span>
                      <span className="mt-0.5 block text-caption text-ink-secondary">{n.body}</span>
                    </span>
                    {!n.read ? (
                      <span
                        className="mt-2 h-2 w-2 shrink-0 rounded-pill bg-primary"
                        aria-label={t('inbox.unread')}
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div className="pb-4" />
    </main>
  );
}
