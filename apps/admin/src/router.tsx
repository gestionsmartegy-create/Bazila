import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { z } from 'zod';
import { LoginScreen } from './auth/LoginScreen';
import { Shell } from './layout/Shell';
import { useToken } from './lib/auth';
import { Access } from './screens/Access';
import { Promotions } from './screens/Promotions';
import { Stocks } from './screens/Stocks';
import { Kiosks } from './screens/Kiosks';
import { Finance } from './screens/Finance';
import { Payouts } from './screens/Payouts';
import { CashCommissions } from './screens/CashCommissions';
import { CommissionCredit } from './screens/CommissionCredit';
import { Reports } from './screens/Reports';
import { Security } from './screens/Security';
import { Support } from './screens/Support';
import { Orders } from './screens/Orders';
import { Transactions } from './screens/Transactions';
import { Disputes } from './screens/Disputes';
import { Kyc } from './screens/Kyc';
import { Overview } from './screens/Overview';
import { Settings } from './screens/Settings';
import { Users } from './screens/Users';

/** Sans session : écran de connexion, puis retour sur l'adresse demandée (lien direct conservé). */
function Gate() {
  return useToken() ? <Outlet /> : <LoginScreen />;
}
const rootRoute = createRootRoute({ component: Gate });
const shell = createRoute({ getParentRoute: () => rootRoute, id: 'shell', component: Shell });
const overview = createRoute({ getParentRoute: () => shell, path: '/', component: Overview });
const users = createRoute({
  getParentRoute: () => shell,
  path: '/utilisateurs',
  component: Users,
  validateSearch: z.object({ role: z.string().optional(), id: z.string().optional() }),
});
const kyc = createRoute({
  getParentRoute: () => shell,
  path: '/kyc',
  component: Kyc,
  validateSearch: z.object({
    onglet: z.enum(['tous', 'a_verifier', 'risque', 'valides']).optional(),
    dossier: z.string().optional(),
  }),
});
const disputes = createRoute({
  getParentRoute: () => shell,
  path: '/litiges',
  component: Disputes,
  validateSearch: z.object({ id: z.string().optional() }),
});
const settings = createRoute({
  getParentRoute: () => shell,
  path: '/parametres',
  component: Settings,
});
const m11 = [
  createRoute({ getParentRoute: () => shell, path: '/commandes', component: Orders }),
  createRoute({ getParentRoute: () => shell, path: '/transactions', component: Transactions }),
  createRoute({ getParentRoute: () => shell, path: '/paiements', component: Payouts }),
  createRoute({
    getParentRoute: () => shell,
    path: '/commissions-especes',
    component: CashCommissions,
  }),
  createRoute({
    getParentRoute: () => shell,
    path: '/credit-commission',
    component: CommissionCredit,
  }),
  createRoute({ getParentRoute: () => shell, path: '/finance', component: Finance }),
  createRoute({ getParentRoute: () => shell, path: '/kiosques', component: Kiosks }),
  createRoute({ getParentRoute: () => shell, path: '/stocks', component: Stocks }),
  createRoute({ getParentRoute: () => shell, path: '/promotions', component: Promotions }),
  createRoute({ getParentRoute: () => shell, path: '/support', component: Support }),
  createRoute({ getParentRoute: () => shell, path: '/acces', component: Access }),
  createRoute({ getParentRoute: () => shell, path: '/securite', component: Security }),
  createRoute({ getParentRoute: () => shell, path: '/rapports', component: Reports }),
] as const;

const routeTree = rootRoute.addChildren([
  shell.addChildren([overview, users, kyc, disputes, settings, ...m11]),
]);
export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
