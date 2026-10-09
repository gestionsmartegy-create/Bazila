import type { Permission } from '@bazila/shared';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { getMe } from './admin-api';
import { getToken, onSessionChange } from './session';

export const useToken = () =>
  useSyncExternalStore(
    (cb) => {
      const off = onSessionChange(cb);
      return () => void off();
    },
    getToken,
    () => null,
  );

/** Membre de l'équipe connecté, avec ses permissions (l'interface masque, l'API refuse). */
export function useMe() {
  const token = useToken();
  return useQuery({
    queryKey: ['me', token],
    queryFn: getMe,
    enabled: Boolean(token),
    staleTime: 60_000,
  });
}
export function useCan() {
  const me = useMe();
  return (p: Permission) => Boolean(me.data?.permissions.includes(p));
}
