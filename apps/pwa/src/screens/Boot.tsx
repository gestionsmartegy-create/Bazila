import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { getRememberedAccounts } from '../lib/session-api.js';
import { getLockedUntil } from '../lib/lock.js';
import { getAccessToken } from '../lib/session.js';
import { Splash } from './Splash.js';
import { WelcomeBackScreen } from './WelcomeBackScreen.js';

/**
 * Démarrage : splash ≥ 1,5 s pendant qu'on interroge l'appareil mémorisé.
 * Session déjà ouverte dans cet onglet → accueil ; compte mémorisé → Bon retour ; sinon → onboarding.
 */
export function Boot() {
  const navigate = useNavigate();
  const [splashDone, setSplashDone] = useState(false);
  const remembered = useQuery({
    queryKey: ['remembered'],
    queryFn: getRememberedAccounts,
    retry: 0,
    staleTime: 0,
  });

  useEffect(() => {
    if (!splashDone || remembered.isPending) return;
    if (getLockedUntil()) void navigate({ to: '/locked', replace: true });
    else if (getAccessToken()) void navigate({ to: '/home', replace: true });
    else if (!remembered.data?.length) void navigate({ to: '/onboarding/role', replace: true });
  }, [splashDone, remembered.isPending, remembered.data, navigate]);

  if (!splashDone || remembered.isPending) return <Splash onDone={() => setSplashDone(true)} />;
  if (remembered.data?.length && !getAccessToken() && !getLockedUntil())
    return <WelcomeBackScreen accounts={remembered.data} />;
  return <Splash />;
}
