import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, gcTime: 24 * 60 * 60_000, retry: 1 } },
});

/** À appeler quand l'utilisateur courant change : tout ce qui dépend de la session est oublié. */
export function resetUserQueries() {
  void queryClient.removeQueries({ queryKey: ['me'] });
  void queryClient.removeQueries({ queryKey: ['franchise-request'] });
  void queryClient.removeQueries({ queryKey: ['remembered'] });
  void queryClient.removeQueries({ queryKey: ['inbox'] });
}
