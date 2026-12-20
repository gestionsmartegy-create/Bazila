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
 * Si l'API ne répond pas (réseau lent ou bloqué), on passe à l'onboarding après BOOT_MAX_MS :
 * le splash ne doit jamais rester affiché indéfiniment (rejet App Store 2.1, décembre 2026).
 */
export const BOOT_MAX_MS = 6_000;

export function Boot() {
  const navigate = useNavigate();
  const [splashDone, setSplashDone] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const remembered = useQuery({
    queryKey: ['remembered'],
    queryFn: getRememberedAccounts,
    retry: 0,
    staleTime: 0,
  });

  useEffect(() => {
    const id = setTimeout(() => setGaveUp(true), BOOT_MAX_MS);
    return () => clearTimeout(id);
  }, []);
  const waiting = remembered.isPending && !gaveUp;

  useEffect(() => {
    if (!splashDone || waiting) return;
    if (getLockedUntil()) void navigate({ to: '/locked', replace: true });
    else if (getAccessToken()) void navigate({ to: '/home', replace: true });
    else if (!remembered.data?.length) void navigate({ to: '/onboarding/role', replace: true });
  }, [splashDone, waiting, remembered.data, navigate]);

  if (!splashDone || waiting) return <Splash onDone={() => setSplashDone(true)} />;
  if (remembered.data?.length && !getAccessToken() && !getLockedUntil())
    return <WelcomeBackScreen accounts={remembered.data} />;
  return <Splash />;
}
