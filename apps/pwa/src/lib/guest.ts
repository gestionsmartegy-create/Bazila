/**
 * Écrans ouverts aux visiteurs sans compte (App Store 5.1.1(v)) : catalogue, recherche, fiche
 * produit, panier (qui invite à se connecter), parcours de connexion et retours de paiement.
 * Tout le reste est lié à un compte : sans session, on propose de se connecter.
 */
const GUEST_PATHS = [
  /^\/$/,
  /^\/onboarding\//,
  /^\/locked$/,
  /^\/home$/,
  /^\/search$/,
  /^\/products\/[^/]+$/,
  /^\/cart$/,
  /^\/pay\/mock\//,
  /^\/orders\/[^/]+\/payment$/,
  /^\/c\/[^/]+$/, // lien SMS de confirmation de réception (jeton signé)
];
export const isGuestPath = (path: string) => GUEST_PATHS.some((r) => r.test(path));
