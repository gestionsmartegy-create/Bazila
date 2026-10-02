import { OnboardingRole } from '@bazila/shared';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { OtpScreen } from './onboarding/OtpScreen.js';
import { VerifiedScreen } from './onboarding/VerifiedScreen.js';
import { ScreenHeader } from './components/ScreenHeader.js';
import { Button } from '@bazila/ui';
import { PhoneScreen } from './onboarding/PhoneScreen.js';
import { resetOnboarding, setOnboarding, useOnboarding } from './onboarding/store.js';
import { ChooseRole } from './screens/ChooseRole.js';
import { Splash } from './screens/Splash.js';

const rootRoute = createRootRoute({ component: () => <Outlet /> });

/** Splash puis redirection (US-ONB-001). La reprise de session arrivera avec US-AUTH-001. */
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: function Index() {
    return (
      <Splash onDone={() => void router.navigate({ to: '/onboarding/role', replace: true })} />
    );
  },
});

const roleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/role',
  component: function Role() {
    return (
      <ChooseRole
        onContinue={(role: OnboardingRole) => {
          setOnboarding({ role });
          void router.navigate({ to: '/onboarding/phone' });
        }}
      />
    );
  },
});

const phoneRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/phone',
  component: PhoneScreen,
});
const otpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/otp',
  component: OtpScreen,
});

/** Numéro vérifié + proposition d'installation (US-ONB-006). */
const verifiedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/verified',
  component: VerifiedScreen,
});

/** Placeholders navigables jusqu'à US-ONB-005 et US-AUTH-001. */
const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/profile',
  beforeLoad: () => {
    if (!sessionStorage.getItem('bazila.onboarding')) throw redirect({ to: '/onboarding/phone' });
  },
  component: function Profile() {
    const { phone } = useOnboarding();
    return (
      <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
        <ScreenHeader
          title="Créer mon profil"
          onBack={() => void router.navigate({ to: '/onboarding/verified' })}
        />
        <section className="mt-10 text-center">
          <p className="text-title2">Bientôt disponible</p>
          <p className="mt-2 text-body text-ink-secondary">
            Photo, prénom, nom et langue (US-ONB-005). Numéro vérifié : {phone}.
          </p>
        </section>
        <div className="mt-auto flex flex-col gap-2 pt-5">
          <Button icon="›" onClick={() => void router.navigate({ to: '/home' })}>
            Passer pour l'instant
          </Button>
        </div>
      </main>
    );
  },
});
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/home',
  component: function Home() {
    const { role } = useOnboarding();
    return (
      <main className="flex h-full flex-col bg-surface px-page safe-top safe-bottom">
        <ScreenHeader title="Accueil" />
        <section className="mt-10 text-center">
          <p className="text-title2">Accueil {role ?? ''} : à venir</p>
          <p className="mt-2 text-body text-ink-secondary">
            Catalogue (US-ACH-001), tableau de bord producteur (US-PROD-001) et kiosque (US-FRA-001)
            arrivent dans les prochaines livraisons.
          </p>
        </section>
        <div className="mt-auto flex flex-col gap-2 pt-5">
          <Button
            variant="secondary"
            icon="↺"
            onClick={() => {
              resetOnboarding();
              void router.navigate({ to: '/onboarding/role' });
            }}
          >
            Recommencer l'onboarding
          </Button>
        </div>
      </main>
    );
  },
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  roleRoute,
  phoneRoute,
  otpRoute,
  verifiedRoute,
  profileRoute,
  homeRoute,
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
