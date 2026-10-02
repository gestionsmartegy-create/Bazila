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
import { ProfileScreen } from './onboarding/ProfileScreen.js';
import { HomePlaceholder } from './screens/HomePlaceholder.js';
import { PhoneScreen } from './onboarding/PhoneScreen.js';
import { setOnboarding } from './onboarding/store.js';
import { ChooseRole } from './screens/ChooseRole.js';
import { Boot } from './screens/Boot.js';
import { PinSetupScreen } from './onboarding/PinSetupScreen.js';
import { PasskeySetupScreen } from './onboarding/PasskeySetupScreen.js';

const rootRoute = createRootRoute({ component: () => <Outlet /> });

/** Démarrage : splash, puis Bon retour (US-AUTH-001) ou onboarding. */
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Boot });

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

/** US-ONB-005 · Création du profil. */
const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/profile',
  beforeLoad: () => {
    if (!sessionStorage.getItem('bazila.onboarding')) throw redirect({ to: '/onboarding/phone' });
  },
  component: ProfileScreen,
});
/** US-AUTH-002/003 · PIN puis empreinte après le profil. */
const pinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/pin',
  component: PinSetupScreen,
});
const passkeyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/passkey',
  component: PasskeySetupScreen,
});

/** Accueil provisoire jusqu'aux accueils par rôle. */
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/home',
  component: HomePlaceholder,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  roleRoute,
  phoneRoute,
  otpRoute,
  verifiedRoute,
  profileRoute,
  pinRoute,
  passkeyRoute,
  homeRoute,
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
