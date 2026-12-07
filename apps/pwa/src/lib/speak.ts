/**
 * Bouton vocal 🔊 : lecture à voix haute via la synthèse vocale du téléphone.
 * Peu de téléphones ont une voix wolof, pulaar ou sérère : on prend la voix de la langue si elle
 * existe, sinon une voix française (le texte affiché reste dans la langue choisie).
 */
const LANG: Record<string, string> = { fr: 'fr-FR', wo: 'wo-SN', ff: 'ff-SN', srr: 'srr-SN' };

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function speak(text: string, language = 'fr') {
  if (!canSpeak() || !text.trim()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const wanted = LANG[language] ?? 'fr-FR';
  const voices = synth.getVoices();
  const voice =
    voices.find((v) => v.lang === wanted) ??
    voices.find((v) => v.lang.startsWith(wanted.slice(0, 2))) ??
    voices.find((v) => v.lang.startsWith('fr'));
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'fr-FR';
  u.rate = 0.95;
  synth.speak(u);
  return true;
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
