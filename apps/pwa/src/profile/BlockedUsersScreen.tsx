import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { UserX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ListRow, Section } from '../components/ListRow.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { toast } from '../components/Toast.js';
import { getBlocks, unblockUser } from '../lib/moderation-api.js';
import { SCREEN_BG, useScreenBackground } from '../lib/screen-background.js';

/** Règle App Store 1.2 : liste des utilisateurs bloqués, avec déblocage. */
export function BlockedUsersScreen() {
  const { t } = useTranslation();
  useScreenBackground(SCREEN_BG.app);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['blocks'], queryFn: getBlocks });
  const unblock = useMutation({
    mutationFn: (u: { userId: string; name: string }) => unblockUser(u.userId),
    onSuccess: async (_r, u) => {
      toast(t('moderation.unblocked', { name: u.name }));
      await Promise.all(
        ['blocks', 'catalog', 'catalog-pages', 'product', 'favorites'].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      );
    },
    onError: () => toast(t('moderation.error')),
  });
  const items = q.data?.items ?? [];
  return (
    <main className="flex h-full flex-col overflow-y-auto bg-bg px-page safe-top safe-bottom">
      <ScreenHeader
        title={t('moderation.blockedTitle')}
        onBack={() => void navigate({ to: '/profile/privacy' })}
      />
      {q.isSuccess && items.length === 0 ? (
        <p className="mt-6 text-body text-ink-secondary">{t('moderation.blockedEmpty')}</p>
      ) : (
        <Section title={t('moderation.blockedHint', { n: items.length })}>
          {items.map((u) => (
            <ListRow
              key={u.userId}
              icon={<UserX size={20} strokeWidth={1.75} className="text-ink-secondary" />}
              title={u.name}
              subtitle={t('moderation.blockedSince', {
                date: new Date(u.blockedAt).toLocaleDateString('fr-FR'),
              })}
              right={
                <button
                  type="button"
                  disabled={unblock.isPending}
                  onClick={() => unblock.mutate(u)}
                  className="rounded-pill bg-bg px-3 py-1.5 text-caption font-bold text-primary"
                >
                  {t('moderation.unblock')}
                </button>
              }
            />
          ))}
        </Section>
      )}
    </main>
  );
}
