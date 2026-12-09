import { CircleAlert } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Dernier filet : une erreur de rendu ne laisse plus une page blanche (vu dans l'app iOS).
 * Le message technique est affiché pour pouvoir le remonter ; « Recharger » repart de l'accueil.
 * Volontairement sans i18n ni design system : doit s'afficher même si ceux-ci sont en cause.
 */
export class CrashBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[BAZILA] crash', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    return error ? <CrashScreen error={error} /> : this.props.children;
  }
}

/** Écran de secours, partagé avec les erreurs d'écran du routeur. */
export function CrashScreen({ error }: { error: Error }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 bg-surface px-page text-center safe-top safe-bottom">
      <CircleAlert size={40} strokeWidth={1.5} className="text-ink-secondary" aria-hidden />
      <h1 className="text-title1">Oups, un problème est survenu</h1>
      <p className="text-body text-ink-secondary">
        Rechargez l’application. Si cela se reproduit, faites une capture de cet écran.
      </p>
      <pre className="max-h-40 w-full overflow-auto whitespace-pre-wrap rounded-card bg-bg p-3 text-left text-caption text-ink-secondary">
        {`${error.name}: ${error.message}\n${location.pathname}`}
      </pre>
      <button
        type="button"
        className="w-full rounded-button bg-primary px-4 py-3 text-body font-semibold text-white"
        onClick={() => location.replace('/')}
      >
        Recharger
      </button>
    </main>
  );
}
