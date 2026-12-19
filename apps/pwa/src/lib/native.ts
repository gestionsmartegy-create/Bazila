/**
 * Démarrage dans les apps Android et iOS (US-MOB-002). Chargé seulement par le build natif
 * (import dynamique dans main.tsx) : la PWA ne télécharge pas les plugins Capacitor.
 */
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export async function startNative() {
  if (!Capacitor.isNativePlatform()) return;
  // L'écran de démarrage natif reste affiché jusqu'au premier rendu de l'app. Il est masqué quoi
  // qu'il arrive ensuite : un plugin qui échoue ne doit jamais laisser l'app bloquée dessus.
  requestAnimationFrame(
    () => void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => undefined),
  );
  try {
    // Bouton retour Android : page précédente, ou quitter depuis le premier écran.
    await App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) window.history.back();
      else void App.exitApp();
    });
    // Retour d'un paiement : la page web de retour renvoie vers bazila://orders/<id>/payment?result=…
    await App.addListener('appUrlOpen', ({ url }) => {
      const path = appPathFromUrl(url);
      if (path) void import('../router.js').then(({ router }) => router.history.push(path));
    });
    await StatusBar.setStyle({ style: Style.Dark });
    if (Capacitor.getPlatform() === 'android')
      await StatusBar.setBackgroundColor({ color: '#0B6B3A' });
  } catch {
    // Démarrage dégradé (barre d'état par défaut) plutôt qu'un écran figé.
  }
}

/** `bazila://orders/<id>/payment?result=success` → `/orders/<id>/payment?result=success` (seuls chemins connus). */
export function appPathFromUrl(url: string): string | null {
  const m = /^bazila:\/\/(orders\/[0-9a-f-]{36}\/payment)(\?result=(?:success|error))?$/i.exec(url);
  return m ? `/${m[1]}${m[2] ?? ''}` : null;
}
