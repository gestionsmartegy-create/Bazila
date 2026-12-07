/**
 * API-WEB-017 · Attribue l'accès email + mot de passe d'un membre de l'équipe à l'administration web.
 *
 *   Dev     : pnpm --filter @bazila/api staff:access --phone +221771234567 --email awa@bazila.sn
 *   Serveur : docker compose exec -it api node dist/scripts/staff-access.js --phone … --email …
 *
 * Le compte doit déjà exister (créé dans l'application BAZILA) et avoir un rôle interne (admin, super
 * admin, support). Le mot de passe est saisi deux fois, masqué, jamais passé en argument (historique du
 * shell). La 2FA est réinitialisée : au prochain accès, le collaborateur scanne un nouveau QR code.
 * Option --keep-2fa : change seulement le mot de passe et garde l'application d'authentification.
 */
import { staffRoleOf, toE164Senegal } from '@bazila/shared';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { createDb } from '../db/client.js';
import { DrizzleStaffCredentialsRepo } from '../auth/staff-credentials.drizzle.js';
import { normalizeEmail } from '../auth/staff-credentials.js';
import { DrizzleUsersRepo } from '../users/repo.drizzle.js';
import { hashPassword, PASSWORD_MIN_LENGTH } from '../routes/staff-auth.js';

const { values } = parseArgs({
  options: {
    phone: { type: 'string' },
    email: { type: 'string' },
    'keep-2fa': { type: 'boolean', default: false },
  },
});

const fail = (msg: string): never => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

/**
 * Saisie masquée : rien ne s'affiche pendant la frappe. Une seule interface pour toutes les questions
 * (sinon la première lirait aussi la réponse suivante quand l'entrée est redirigée).
 */
const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: Boolean(process.stdin.isTTY),
});
const rlOut = rl as unknown as { _writeToOutput: (s: string) => void };
const writeOut = rlOut._writeToOutput.bind(rl);
let muted = false;
rlOut._writeToOutput = (s: string) => {
  if (!muted) writeOut(s);
};
// Les lignes saisies (ou redirigées d'un coup) sont mises en file et servies une par une.
const lines: string[] = [];
const waiting: ((line: string) => void)[] = [];
rl.on('line', (line) => {
  const next = waiting.shift();
  if (next) next(line);
  else lines.push(line);
});
rl.on('close', () => waiting.splice(0).forEach((w) => w('')));
function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  muted = true;
  return new Promise<string>((resolve) => {
    const queued = lines.shift();
    if (queued !== undefined) resolve(queued);
    else waiting.push(resolve);
  }).then((answer) => {
    muted = false;
    process.stdout.write('\n');
    return answer;
  });
}

const url = process.env.DATABASE_URL ?? fail('DATABASE_URL manquant');
if (!values.phone || !values.email)
  fail('Usage : staff-access --phone +221771234567 --email prenom@bazila.sn [--keep-2fa]');
const phone = toE164Senegal(values.phone!);
const email = normalizeEmail(values.email!);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`Email invalide : ${email}`);

const db = createDb(url);
const users = new DrizzleUsersRepo(db);
const credentials = new DrizzleStaffCredentialsRepo(db);

try {
  const user = (await users.findByPhone(phone)) ?? fail(`Aucun compte BAZILA pour ${phone}`);
  const role =
    staffRoleOf(user.roles) ??
    fail(`${phone} n'a pas de rôle interne (admin, super admin, support)`);
  if (user.isSuspended) fail('Ce compte est suspendu');
  const taken = await credentials.findByEmail(email);
  if (taken && taken.userId !== user.id)
    fail(`${email} est déjà utilisé par un autre collaborateur`);

  const password = await askHidden(`Mot de passe (${PASSWORD_MIN_LENGTH} caractères minimum) : `);
  if (password.length < PASSWORD_MIN_LENGTH)
    fail(`Mot de passe trop court (${PASSWORD_MIN_LENGTH} caractères minimum)`);
  if ((await askHidden('Confirmer le mot de passe : ')) !== password)
    fail('Les deux saisies ne correspondent pas');

  await credentials.setPassword(user.id, email, await hashPassword(password), !values['keep-2fa']);
  console.log(
    `✓ ${user.firstName ?? ''} ${user.lastName ?? ''} (${role}) peut se connecter avec ${email}.` +
      (values['keep-2fa']
        ? ' Application d’authentification conservée.'
        : ' Au prochain accès : scanner le QR code avec une application d’authentification.'),
  );
} finally {
  rl.close();
  await (db.$client as { end: () => Promise<void> }).end();
}
process.exit(0);
