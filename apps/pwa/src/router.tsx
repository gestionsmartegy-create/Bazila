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
import { NewDeviceScreen } from './onboarding/NewDeviceScreen.js';
import { PinLoginScreen } from './onboarding/PinLoginScreen.js';
import { LockedScreen } from './screens/LockedScreen.js';
import { SwitchRoleScreen } from './screens/SwitchRoleScreen.js';
import { AccountsScreen } from './screens/AccountsScreen.js';
import { ProfileHomeScreen } from './profile/ProfileHomeScreen.js';
import { EditProfileScreen } from './profile/EditProfileScreen.js';
import { KycScreen } from './profile/KycScreen.js';
import { FarmScreen } from './profile/FarmScreen.js';
import { NotificationSettingsScreen } from './profile/NotificationSettingsScreen.js';
import { PrivacyScreen } from './profile/PrivacyScreen.js';
import { ChangePinScreen } from './profile/ChangePinScreen.js';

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

/** US-AUTH-004/005/006/007 */
const newDeviceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/new-device',
  component: NewDeviceScreen,
});
const pinLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding/pin-login',
  component: PinLoginScreen,
});
const lockedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/locked',
  component: LockedScreen,
});
const roleSwitchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/role',
  component: SwitchRoleScreen,
});
const accountsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/accounts',
  component: AccountsScreen,
});

/** US-PROF-001..006 */
const profileHomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile',
  component: ProfileHomeScreen,
});
const editProfileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/edit',
  component: EditProfileScreen,
});
const kycRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/kyc',
  component: KycScreen,
});
const farmRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/farm',
  component: FarmScreen,
});
const notifRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/notifications',
  component: NotificationSettingsScreen,
});
const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/privacy',
  component: PrivacyScreen,
});
const changePinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/pin',
  component: ChangePinScreen,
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
  newDeviceRoute,
  pinLoginRoute,
  profileRoute,
  pinRoute,
  passkeyRoute,
  lockedRoute,
  roleSwitchRoute,
  accountsRoute,
  profileHomeRoute,
  editProfileRoute,
  kycRoute,
  farmRoute,
  notifRoute,
  privacyRoute,
  changePinRoute,
  homeRoute,
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
