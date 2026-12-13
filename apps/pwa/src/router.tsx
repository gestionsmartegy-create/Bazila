import { WifiOff } from 'lucide-react';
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
import { BlockedUsersScreen } from './profile/BlockedUsersScreen.js';
import { ChangePinScreen } from './profile/ChangePinScreen.js';
import { BiometricEnableScreen } from './profile/BiometricEnableScreen.js';
import { CatalogScreen } from './catalog/CatalogScreen.js';
import { SearchScreen } from './catalog/SearchScreen.js';
import { ProductScreen } from './catalog/ProductScreen.js';
import { FavoritesScreen } from './catalog/FavoritesScreen.js';
import { CartScreen } from './catalog/CartScreen.js';
import { OrdersScreen } from './orders/OrdersScreen.js';
import { CheckoutScreen } from './orders/CheckoutScreen.js';
import { MockWaveScreen } from './orders/MockWaveScreen.js';
import { CashConfirmLinkScreen } from './orders/CashConfirmLinkScreen.js';
import { PaymentReturnScreen } from './orders/PaymentReturnScreen.js';
import { OrderTrackingScreen } from './orders/OrderTrackingScreen.js';
import { ProducerOrdersScreen } from './orders/ProducerOrdersScreen.js';
import { FranchiseOrdersScreen } from './orders/FranchiseOrdersScreen.js';
import { FranchiseStockScreen } from './kiosk/FranchiseStockScreen.js';
import { FranchiseReportScreen } from './kiosk/FranchiseReportScreen.js';
import { CounterSaleScreen } from './kiosk/CounterSaleScreen.js';
import { RateOrderScreen } from './orders/RateOrderScreen.js';
import { ProducerRevenueScreen } from './revenue/ProducerRevenueScreen.js';
import { WithdrawScreen } from './revenue/WithdrawScreen.js';
import { AddressesScreen } from './cart/AddressesScreen.js';
import { AddressFormScreen } from './cart/AddressFormScreen.js';
import { ProducerDashboard } from './producer/ProducerDashboard.js';
import { CommissionCreditScreen } from './producer/CommissionCreditScreen.js';
import { MyProductsScreen } from './producer/MyProductsScreen.js';
import { ProductPhotoStep } from './producer/ProductPhotoStep.js';
import { ProductQuantityStep } from './producer/ProductQuantityStep.js';
import { ProductConfirmStep } from './producer/ProductConfirmStep.js';
import { BuyerOfferScreen } from './offers/BuyerOfferScreen.js';
import { MarketScreen } from './market/MarketScreen.js';
import { NotificationsScreen } from './notifications/NotificationsScreen.js';
import { AdminDashboard } from './admin/AdminDashboard.js';
import { FranchiseHome } from './franchise/FranchiseHome.js';
import { FranchiseLabelScreen } from './franchise/FranchiseLabelScreen.js';
import { AdminKycScreen } from './admin/AdminKycScreen.js';
import { AdminKycDetailScreen } from './admin/AdminKycDetailScreen.js';
import { AdminUsersScreen } from './admin/AdminUsersScreen.js';
import { AdminUserDetailScreen } from './admin/AdminUserDetailScreen.js';
import { AdminSettingsScreen } from './admin/AdminSettingsScreen.js';
import { AdminReportsScreen } from './admin/AdminReportsScreen.js';
import { AdminDisputesScreen } from './admin/AdminDisputesScreen.js';
import { LabelScreen } from './producer/LabelScreen.js';
import { ProducerPromotionsScreen } from './producer/ProducerPromotionsScreen.js';
import { ProductPromotionScreen } from './producer/ProductPromotionScreen.js';
import { ProducerOffersScreen } from './offers/ProducerOffersScreen.js';
import { ProducerOfferDetailScreen } from './offers/ProducerOfferDetailScreen.js';
import { getActiveRole } from './lib/active-role.js';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getMe } from './lib/users-api.js';
import { getAccessToken, setAccessToken } from './lib/session.js';
import { ApiError } from './lib/api.js';
import { CrashScreen } from './components/CrashScreen.js';
import { isGuestPath } from './lib/guest.js';

const rootRoute = createRootRoute({
  beforeLoad: ({ location }) => {
    if (!getAccessToken() && !isGuestPath(location.pathname))
      throw redirect({ to: '/onboarding/role' });
  },
  component: () => <Outlet />,
});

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
        onBrowse={() => void router.navigate({ to: '/home' })}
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

/** Numéro vérifié (US-ONB-004). */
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
const blockedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/blocked',
  component: BlockedUsersScreen,
});
const changePinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/pin',
  component: ChangePinScreen,
});
/** US-MOB-005 · Activer Face ID / l'empreinte (apps natives). */
const biometricEnableRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profile/biometric',
  component: BiometricEnableScreen,
});

/** Accueil : catalogue pour les acheteurs (US-ACH-001) ; placeholder pour les autres rôles en attendant leurs tableaux de bord. */
/** Profil introuvable (réseau, serveur) : on le dit et on propose de réessayer. */
function HomeLoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const detail =
    error instanceof ApiError
      ? `HTTP ${error.status}`
      : error instanceof Error
        ? error.message
        : '';
  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 bg-surface px-page text-center safe-top safe-bottom">
      <WifiOff size={40} strokeWidth={1.5} className="text-ink-secondary" aria-hidden />
      <h1 className="text-title1">Impossible de charger votre compte</h1>
      <p className="text-body text-ink-secondary">Vérifiez votre connexion puis réessayez.</p>
      <p className="text-caption text-ink-secondary">{detail}</p>
      <button
        type="button"
        className="w-full rounded-button bg-primary px-4 py-3 text-body font-semibold text-white"
        onClick={onRetry}
      >
        Réessayer
      </button>
    </main>
  );
}

function HomeByRole() {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: Boolean(getAccessToken()) });
  const expired = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    // Session refusée (expirée, appareil oublié) : retour à « Bon retour » plutôt qu'un écran vide.
    if (!expired) return;
    setAccessToken(null);
    void router.navigate({ to: '/', replace: true });
  }, [expired]);
  if (!getAccessToken()) return <CatalogScreen />;
  if (me.isError) {
    if (expired) return null;
    return <HomeLoadError error={me.error} onRetry={() => void me.refetch()} />;
  }
  if (!me.data)
    return (
      <main className="flex h-full items-center justify-center bg-bg" aria-busy>
        <span className="h-8 w-8 animate-spin rounded-pill border-4 border-primary-soft border-t-primary" />
      </main>
    );
  const role = getActiveRole(me.data.roles);
  if (role === 'acheteur') return <CatalogScreen />;
  if (role === 'producteur') return <ProducerDashboard />;
  if (role === 'admin') return <AdminDashboard />;
  if (role === 'franchise') return <FranchiseHome />;
  return <HomePlaceholder />;
}
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/home',
  component: HomeByRole,
});
const searchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/search',
  component: SearchScreen,
});
const productRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/products/$id',
  component: ProductScreen,
});
const favoritesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/favorites',
  component: FavoritesScreen,
});
const cartRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cart',
  component: CartScreen,
});
const ordersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/orders',
  component: OrdersScreen,
});

/** US-ACH-006 */
const addressesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/addresses',
  component: AddressesScreen,
  validateSearch: (s: Record<string, unknown>) => (s['pick'] ? { pick: '1' } : {}),
});
const addressNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/addresses/new',
  component: () => <AddressFormScreen mode="new" />,
  validateSearch: (s: Record<string, unknown>) => (s['pick'] ? { pick: '1' } : {}),
});
const addressEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/addresses/$id',
  component: () => <AddressFormScreen mode="edit" />,
});

/** US-PROD-001..006 */
const producerProductsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/products',
  component: MyProductsScreen,
});
const producerNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/products/new',
  component: ProductPhotoStep,
});
const producerPhotoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/products/$id/photo',
  component: ProductPhotoStep,
});
const producerQuantityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/products/$id/quantity',
  component: ProductQuantityStep,
});
const producerConfirmRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/products/$id/confirm',
  component: ProductConfirmStep,
});
/** Promotions : brader les invendus (rubrique du tableau de bord et fiche par produit). */
const producerPromotionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/promotions',
  component: ProducerPromotionsScreen,
});
const producerPromotionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/products/$id/promotion',
  component: ProductPromotionScreen,
});
const producerOffersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/offers',
  component: ProducerOffersScreen,
});
const producerOfferDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/offers/$id',
  component: ProducerOfferDetailScreen,
});
const buyerOfferRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/offers/$id',
  component: BuyerOfferScreen,
});
const notificationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notifications',
  component: NotificationsScreen,
});
const marketRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/market',
  component: MarketScreen,
});
const producerLabelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/label',
  component: LabelScreen,
});
const producerRevenueRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/revenue',
  component: ProducerRevenueScreen,
});

const adminKycRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/kyc',
  component: AdminKycScreen,
});
const adminKycDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/kyc/$userId',
  component: AdminKycDetailScreen,
});
const adminUsersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/users',
  component: AdminUsersScreen,
});
const adminUserDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/users/$id',
  component: AdminUserDetailScreen,
});
const adminSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/settings',
  component: AdminSettingsScreen,
});
const adminReportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/reports',
  component: AdminReportsScreen,
});
const franchiseLabelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/franchise/label',
  component: FranchiseLabelScreen,
});
const franchiseOrdersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/franchise/orders',
  component: FranchiseOrdersScreen,
});
const franchiseStockRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/franchise/stock',
  component: FranchiseStockScreen,
});
const franchiseReportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/franchise/reports',
  component: FranchiseReportScreen,
});
const checkoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/checkout',
  component: CheckoutScreen,
});
const mockWaveRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pay/mock/$paymentId',
  component: MockWaveScreen,
});
/** Lien SMS : l'acheteur confirme la réception d'une commande payée à la livraison, sans compte. */
const cashConfirmLinkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/c/$token',
  component: CashConfirmLinkScreen,
});
const orderPaymentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/orders/$id/payment',
  component: PaymentReturnScreen,
  validateSearch: (s: Record<string, unknown>) =>
    typeof s['result'] === 'string' ? { result: s['result'] } : {},
});
const orderDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/orders/$id',
  component: OrderTrackingScreen,
});
const producerOrdersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/orders',
  component: ProducerOrdersScreen,
});
const producerOrderDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/orders/$id',
  component: ProducerOrdersScreen,
});
const producerCreditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/credit',
  component: CommissionCreditScreen,
});
const producerWithdrawRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/producer/withdraw',
  component: WithdrawScreen,
});
const orderReviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/orders/$id/review',
  component: RateOrderScreen,
});
const franchiseSaleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/franchise/sale',
  component: CounterSaleScreen,
});
const adminDisputesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/disputes',
  component: AdminDisputesScreen,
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
  blockedRoute,
  changePinRoute,
  biometricEnableRoute,
  homeRoute,
  searchRoute,
  productRoute,
  favoritesRoute,
  cartRoute,
  ordersRoute,
  checkoutRoute,
  mockWaveRoute,
  cashConfirmLinkRoute,
  orderPaymentRoute,
  orderDetailRoute,
  producerOrdersRoute,
  producerOrderDetailRoute,
  addressesRoute,
  addressNewRoute,
  addressEditRoute,
  producerProductsRoute,
  producerNewRoute,
  producerPhotoRoute,
  producerQuantityRoute,
  producerConfirmRoute,
  producerPromotionsRoute,
  producerPromotionRoute,
  producerOffersRoute,
  producerOfferDetailRoute,
  buyerOfferRoute,
  marketRoute,
  notificationsRoute,
  adminKycRoute,
  adminKycDetailRoute,
  adminUsersRoute,
  adminUserDetailRoute,
  adminSettingsRoute,
  adminReportsRoute,
  adminDisputesRoute,
  franchiseLabelRoute,
  franchiseOrdersRoute,
  franchiseStockRoute,
  franchiseReportsRoute,
  franchiseSaleRoute,
  producerLabelRoute,
  producerRevenueRoute,
  producerWithdrawRoute,
  producerCreditRoute,
  orderReviewRoute,
]);

/** Erreur dans un écran : même écran de secours que l'erreur de rendu globale, jamais une page blanche. */
function RouteCrash({ error }: { error: unknown }) {
  return <CrashScreen error={error instanceof Error ? error : new Error(String(error))} />;
}

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultErrorComponent: RouteCrash,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
