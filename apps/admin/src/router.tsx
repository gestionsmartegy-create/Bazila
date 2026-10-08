import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { z } from 'zod';
import { LoginScreen } from './auth/LoginScreen';
import { Shell } from './layout/Shell';
import { useToken } from './lib/auth';
import { Coming } from './screens/Coming';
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
// Rubriques du milestone M11 (écran d'attente jusqu'à leur tâche backend)
const coming = [
  createRoute({ getParentRoute: () => shell, path: '/transactions', component: Coming }),
  createRoute({ getParentRoute: () => shell, path: '/paiements', component: Coming }),
  createRoute({ getParentRoute: () => shell, path: '/kiosques', component: Coming }),
  createRoute({ getParentRoute: () => shell, path: '/support', component: Coming }),
  createRoute({ getParentRoute: () => shell, path: '/acces', component: Coming }),
  createRoute({ getParentRoute: () => shell, path: '/securite', component: Coming }),
  createRoute({ getParentRoute: () => shell, path: '/rapports', component: Coming }),
] as const;

const routeTree = rootRoute.addChildren([
  shell.addChildren([overview, users, kyc, disputes, settings, ...coming]),
]);
export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
