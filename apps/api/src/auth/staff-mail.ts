import type { EmailProvider } from '../sms/provider.js';

/**
 * API-WEB-017 · Emails de l'équipe : invitation (premier accès) et réinitialisation du mot de passe.
 * Le lien vient toujours du serveur (ADMIN_PUBLIC_URL) ; l'email ne contient aucun secret réutilisable.
 */
type Kind = 'invite' | 'reset';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export async function sendAccessEmail(
  email: EmailProvider,
  p: { to: string; firstName: string | null; url: string; hours: number; kind: Kind },
) {
  const hello = p.firstName ? `Bonjour ${p.firstName},` : 'Bonjour,';
  const copy =
    p.kind === 'invite'
      ? {
          subject: 'Votre accès à la BAZILA Control Room',
          lead: 'Vous rejoignez l’équipe BAZILA. Activez votre accès à la Control Room en choisissant votre mot de passe.',
          cta: 'Activer mon accès',
          after:
            'À votre première connexion, vous relierez une application d’authentification (Google Authenticator, Authy…) à votre compte.',
        }
      : {
          subject: 'Réinitialisation de votre mot de passe BAZILA',
          lead: 'Une réinitialisation du mot de passe de votre accès à la Control Room a été demandée.',
          cta: 'Choisir un nouveau mot de passe',
          after:
            'Votre application d’authentification reste valable. Si vous n’êtes pas à l’origine de cette demande, ignorez cet email : votre mot de passe actuel reste inchangé.',
        };
  const text = [
    hello,
    '',
    copy.lead,
    '',
    `${copy.cta} : ${p.url}`,
    '',
    `Ce lien est valable ${p.hours} h et ne sert qu’une fois.`,
    copy.after,
    '',
    'L’équipe BAZILA',
  ].join('\n');
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#EEF5F0;font-family:Inter,Segoe UI,Arial,sans-serif;color:#132019">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:18px;padding:32px;box-shadow:0 12px 32px -16px rgba(19,32,25,.25)">
<tr><td style="font-weight:700;font-size:15px;color:#007F40;letter-spacing:.02em">BAZILA · Control Room</td></tr>
<tr><td style="padding-top:24px;font-size:20px;font-weight:600">${esc(copy.subject)}</td></tr>
<tr><td style="padding-top:16px;font-size:15px;line-height:22px">${esc(hello)}<br><br>${esc(copy.lead)}</td></tr>
<tr><td style="padding-top:24px"><a href="${esc(p.url)}" style="display:inline-block;background:#007F40;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:12px">${esc(copy.cta)}</a></td></tr>
<tr><td style="padding-top:20px;font-size:13px;line-height:20px;color:#5E6661">Ce lien est valable ${p.hours} h et ne sert qu’une fois. ${esc(copy.after)}</td></tr>
<tr><td style="padding-top:20px;font-size:12px;line-height:18px;color:#8A928D;word-break:break-all">Le bouton ne fonctionne pas ? Copiez ce lien : ${esc(p.url)}</td></tr>
</table>
<p style="font-size:11px;color:#8A928D;margin-top:16px">Email automatique réservé à l’équipe BAZILA · ne pas répondre.</p>
</td></tr></table></body></html>`;
  await email.send(p.to, copy.subject, text, html);
}
