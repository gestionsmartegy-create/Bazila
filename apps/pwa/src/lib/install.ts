/**
 * Plus d'installation de la PWA (ADR 003) : BAZILA se télécharge depuis le Play Store et l'App Store.
 * Chrome affiche sinon sa propre mini-barre « Installer l'application » : on l'empêche en
 * interceptant `beforeinstallprompt` sans jamais le rejouer. Le manifeste déclare aussi l'app du
 * Play Store comme application liée (`prefer_related_applications`).
 */
export function suppressInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => e.preventDefault());
}
