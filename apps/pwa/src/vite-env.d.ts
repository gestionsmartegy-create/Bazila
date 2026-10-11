declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** `native` pour le build des apps Android et iOS (ADR 003). */
  readonly VITE_TARGET?: 'web' | 'native';
}
