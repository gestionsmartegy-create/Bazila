import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

/**
 * Mise à jour du service worker (US-ONB-006). Le mode « prompt » laisse la nouvelle version en
 * attente tant que l'utilisateur ne l'a pas acceptée : sans ce bandeau, elle ne s'activait qu'à la
 * fermeture complète de toutes les fenêtres, d'où « fermer et rouvrir deux fois ».
 */
let needRefresh = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    needRefresh = true;
    notify();
  },
  onRegisteredSW(_url, registration) {
    // Vérification périodique : utile pour une app installée qui reste ouverte longtemps.
    if (registration) setInterval(() => void registration.update(), 60 * 60_000);
  },
});

export const useNeedRefresh = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => needRefresh,
    () => false,
  );

/** Active la nouvelle version et recharge la page. */
export const applyUpdate = () => void updateSW(true);
