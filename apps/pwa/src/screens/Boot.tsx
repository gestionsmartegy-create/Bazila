import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { getRememberedAccount } from '../lib/session-api.js';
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
    queryFn: getRememberedAccount,
    retry: 0,
    staleTime: 0,
  });

  useEffect(() => {
    if (!splashDone || remembered.isPending) return;
    if (getAccessToken()) void navigate({ to: '/home', replace: true });
    else if (!remembered.data) void navigate({ to: '/onboarding/role', replace: true });
  }, [splashDone, remembered.isPending, remembered.data, navigate]);

  if (!splashDone || remembered.isPending) return <Splash onDone={() => setSplashDone(true)} />;
  if (remembered.data && !getAccessToken()) return <WelcomeBackScreen account={remembered.data} />;
  return <Splash />;
}
