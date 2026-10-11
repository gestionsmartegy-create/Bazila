# ADR 003 · Publication sur le Play Store et l'App Store avec Capacitor

**Statut** : acceptée · **Date** : 2026-10-11 · **Décideur** : product owner BAZILA · **Remplace en partie** : [ADR 001 · PWA](001-pwa.md) (distribution TWA, « pas d'App Store iOS au MVP »)

## Contexte

L'ADR 001 prévoyait une PWA publiée sur le Play Store en Trusted Web Activity (TWA), sans App Store. Le propriétaire veut désormais BAZILA comme **application mobile sur le Play Store et l'App Store**. Le code existant (React 19 + Vite, `apps/pwa`) couvre tous les parcours et doit être conservé.

Options comparées :

| Option | Verdict |
|---|---|
| TWA (Android) seule | Pas d'iOS. Écarté. |
| Réécriture React Native / Flutter | Deux bases de code, des mois de travail, risque de régression. Écarté. |
| **Capacitor** (WebView native + plugins) | Même code web, vraies apps Android et iOS, accès aux API natives (push, biométrie, stockage sécurisé, liens profonds). **Retenu.** |

## Décision

`apps/pwa` reste **une seule base de code** qui produit deux cibles :

- **web** (`pnpm build`) : la PWA actuelle, inchangée (service worker, installation, passkeys) ;
- **native** (`pnpm build:native`) : le même front sans service worker ni invite d'installation, empaqueté par **Capacitor** dans `apps/pwa/android` et `apps/pwa/ios`.

Le code teste la cible avec `isNative()` (`src/lib/platform.ts`) ; aucune logique métier n'est dupliquée.

## Conséquences

### Changements imposés par la WebView

| Sujet | Web (PWA) | Natif (Capacitor) |
|---|---|---|
| Origine de la page | `https://bazila…` | `https://localhost` (Android), `capacitor://localhost` (iOS) : l'API doit les autoriser en CORS (`NATIVE_APP_ORIGINS`). |
| Appareil mémorisé | Cookie HttpOnly `bz_device` | Cookie tiers non fiable (iOS le bloque) : jeton d'appareil généré par l'app, gardé en stockage sécurisé, envoyé dans l'en-tête `X-Bazila-Device`. L'API accepte l'un ou l'autre. |
| URL de l'API | `/api` (proxy) ou `VITE_API_URL` | `VITE_API_URL` absolue, obligatoire. |
| Service worker, installation | Oui | Non : l'app est déjà installée, les mises à jour passent par le store (et une version minimale imposée par l'API). |
| Biométrie | WebAuthn / passkeys | Biométrie native du téléphone ; les passkeys restent web tant que les fichiers d'association (`assetlinks.json`, `apple-app-site-association`) ne sont pas en place. |
| Push | Web Push (VAPID) | FCM (Android) et APNs (iOS). |
| Retour de paiement | URL de callback | Liens profonds (App Links / Universal Links). |

### Règles des stores

- Apple refuse les sites simplement emballés (règle 4.2) : l'app native apporte push, biométrie et liens profonds.
- Mobile money (Wave, Orange Money) pour des biens physiques : autorisé, pas d'achat intégré.
- Suppression de compte dans l'app : déjà présente (US-PROF-006).
- Les testeurs des stores ne reçoivent pas de SMS sénégalais : un compte de démonstration à code OTP fixe est fourni en production, limité à un numéro réservé.
- Google Play : publier depuis un compte **Organisation** (D-U-N-S) pour éviter les 14 jours de test fermé à 12 testeurs imposés aux comptes personnels récents.

### Inchangé

Budget de performance, i18n, API, admin web (`apps/admin`). La PWA reste en ligne.
