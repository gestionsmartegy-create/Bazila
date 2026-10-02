import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { addFavorite, removeFavorite, type ProductCard } from '../lib/catalog-api.js';
import { getAccessToken } from '../lib/session.js';
import { toast } from '../components/Toast.js';
import { useTranslation } from 'react-i18next';

/** Bascule favori avec mise à jour optimiste de toutes les listes en cache (US-ACH-004). */
export function useFavoriteToggle() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: async (p: ProductCard) => {
      if (!getAccessToken()) {
        void navigate({ to: '/onboarding/role' });
        throw new Error('auth');
      }
      return p.isFavorite ? removeFavorite(p.id) : addFavorite(p.id);
    },
    onMutate: async (p) => {
      const flip = (c: ProductCard) => (c.id === p.id ? { ...c, isFavorite: !p.isFavorite } : c);
      // Seules les listes `{ items }` sont concernées : les clés « catalog » couvrent aussi catégories et compteurs.
      qc.setQueriesData({ queryKey: ['catalog'] }, (old: unknown) =>
        old && typeof old === 'object' && Array.isArray((old as { items?: unknown }).items)
          ? {
              ...(old as { items: ProductCard[] }),
              items: (old as { items: ProductCard[] }).items.map(flip),
            }
          : old,
      );
      qc.setQueriesData<{ pages: { items: ProductCard[] }[] }>(
        { queryKey: ['catalog-pages'] },
        (old) =>
          old
            ? { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map(flip) })) }
            : old,
      );
      qc.setQueryData<ProductCard>(['product', p.id], (old) =>
        old ? { ...old, isFavorite: !p.isFavorite } : old,
      );
      if (!p.isFavorite) toast(t('catalog.favoriteAdded'));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['favorites'] });
    },
  });
}
