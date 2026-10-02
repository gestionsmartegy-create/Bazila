import type { OnboardingRole } from '@bazila/shared';
import { useSyncExternalStore } from 'react';

/**
 * État d'onboarding partagé entre les écrans. Jamais dans l'URL (données personnelles),
 * conservé en sessionStorage pour survivre à un rechargement.
 */
export interface OnboardingState {
  role: OnboardingRole | null;
  phone: string | null; // E.164
  onboardingToken: string | null;
  isNewUser: boolean | null;
}

const KEY = 'bazila.onboarding';
const EMPTY: OnboardingState = { role: null, phone: null, onboardingToken: null, isNewUser: null };

function load(): OnboardingState {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<OnboardingState>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

let state = load();
const listeners = new Set<() => void>();

export function setOnboarding(patch: Partial<OnboardingState>) {
  state = { ...state, ...patch };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* stockage indisponible : on reste en mémoire */
  }
  listeners.forEach((l) => l());
}

export function resetOnboarding() {
  setOnboarding(EMPTY);
}

export function useOnboarding(): OnboardingState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
}
