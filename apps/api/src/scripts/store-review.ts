/**
 * Compte de revue Apple / Google : acheteur + producteur, numéro STORE_REVIEW_PHONE.
 *
 *   Dev     : pnpm --filter @bazila/api store:review
 *   Serveur : docker compose exec -it api node dist/scripts/store-review.js
 *
 * Le code SMS de ce numéro est fixe (STORE_REVIEW_OTP) et n'est jamais envoyé. Le PIN est saisi deux
 * fois, masqué, jamais passé en argument. Ces trois valeurs se saisissent directement dans App Store
 * Connect et la Play Console, nulle part ailleurs.
 */
import { createInterface } from 'node:readline';
import { createDb } from '../db/client.js';
import { hashPin, isWeakPin } from '../auth/pin.js';
import { DrizzleUsersRepo } from '../users/repo.drizzle.js';

const fail = (msg: string): never => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const out = rl as unknown as { _writeToOutput: (s: string) => void };
const write = out._writeToOutput.bind(rl);
let muted = false;
out._writeToOutput = (s: string) => {
  if (!muted) write(s);
};
const askHidden = (q: string) =>
  new Promise<string>((resolve) => {
    process.stdout.write(q);
    muted = true;
    rl.once('line', (line) => {
      muted = false;
      process.stdout.write('\n');
      resolve(line.trim());
    });
  });

const url = process.env.DATABASE_URL ?? fail('DATABASE_URL manquant');
const phone =
  process.env.STORE_REVIEW_PHONE ?? fail('STORE_REVIEW_PHONE manquant (et STORE_REVIEW_OTP)');
if (!process.env.STORE_REVIEW_OTP) fail('STORE_REVIEW_OTP manquant');

const pin = await askHidden('PIN du compte de revue (6 chiffres) : ');
if (!/^\d{6}$/.test(pin) || isWeakPin(pin)) fail('PIN invalide ou trop simple');
if ((await askHidden('Confirmez le PIN : ')) !== pin) fail('Les deux PIN diffèrent');
rl.close();

const users = new DrizzleUsersRepo(createDb(url));
const u =
  (await users.findByPhone(phone)) ??
  (await users.create({
    phone,
    firstName: 'Revue',
    lastName: 'Store',
    language: 'fr',
    roles: ['acheteur', 'producteur'],
  }));
for (const role of ['acheteur', 'producteur'] as const) await users.addRole(u.id, role);
await users.update(u.id, { region: 'dakar', commune: 'Plateau', deletionRequestedAt: null });
await users.setPinHash(u.id, await hashPin(pin));
console.log(`✓ Compte de revue prêt (${u.firstName} ${u.lastName}, acheteur + producteur)`);
process.exit(0);
