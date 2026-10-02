import { OnboardingRole } from '@bazila/shared';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { OtpScreen } from './onboarding/OtpScreen.js';
import { PhoneScreen } from './onboarding/PhoneScreen.js';
import { setOnboarding, useOnboarding } from './onboarding/store.js';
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

/** Placeholders jusqu'à US-ONB-005 et US-AUTH-001. */
const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/profile',
  beforeLoad: () => {
    if (!sessionStorage.getItem('bazila.onboarding')) throw redirect({ to: '/onboarding/phone' });
  },
  component: function Profile() {
    const { phone, isNewUser } = useOnboarding();
    return (
      <main className="flex h-full flex-col items-center justify-center px-page text-center">
        <p className="text-title2">Numéro vérifié ✅</p>
        <p className="mt-2 text-body text-ink-secondary">
          {phone} · {isNewUser ? 'nouveau compte' : 'compte existant'}. Création du profil :
          US-ONB-005.
        </p>
      </main>
    );
  },
});
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/home',
  component: () => (
    <main className="flex h-full items-center justify-center px-page text-center">
      <p className="text-title2">
        Accueil par rôle : à venir (US-AUTH-001, US-PROD-001, US-ACH-001).
      </p>
    </main>
  ),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  roleRoute,
  phoneRoute,
  otpRoute,
  profileRoute,
  homeRoute,
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
