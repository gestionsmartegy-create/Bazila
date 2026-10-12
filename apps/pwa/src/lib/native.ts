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
  // Bouton retour Android : page précédente, ou quitter depuis le premier écran.
  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.exitApp();
  });
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  if (Capacitor.getPlatform() === 'android')
    await StatusBar.setBackgroundColor({ color: '#0B6B3A' }).catch(() => undefined);
  // L'écran de démarrage natif reste affiché jusqu'au premier rendu de l'app.
  requestAnimationFrame(() => void SplashScreen.hide({ fadeOutDuration: 200 }));
}
