import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Apps Android et iOS (ADR 003, US-MOB-002). Le contenu web vient de `pnpm build:native`
 * (dossier dist-native) ; l'origine de la page est https://localhost (Android) et
 * capacitor://localhost (iOS), autorisées par l'API (NATIVE_APP_ORIGINS).
 */
const config: CapacitorConfig = {
  appId: 'sn.bazila.market',
  appName: 'BAZILA',
  webDir: 'dist-native',
  backgroundColor: '#0B6B3A',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: process.env.BAZILA_INSPECTABLE === '1',
  },
  // Builds de test seulement : permet d'ouvrir la console de la WebView depuis Safari (Mac) ou Chrome.
  ios: {
    contentInset: 'never',
    webContentsDebuggingEnabled: process.env.BAZILA_INSPECTABLE === '1',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: false,
      backgroundColor: '#0B6B3A',
      showSpinner: false,
    },
    StatusBar: { overlaysWebView: false, style: 'DARK', backgroundColor: '#0B6B3A' },
  },
};

export default config;
