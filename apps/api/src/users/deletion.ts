import type { ObjectStorage } from '../storage/s3.js';
import type { UsersRepo } from './repo.js';

/** Délai entre la demande de suppression (annulable) et l'effacement du compte. */
export const DELETION_GRACE_MS = 30 * 86_400_000;

export interface PurgeDeps {
  users: Pick<UsersRepo, 'listDeletionDue' | 'anonymize'>;
  storage: Pick<ObjectStorage, 'delete'> | null;
  log?: { info(o: object, msg: string): void; error(o: object, msg: string): void };
}

/** Efface les comptes dont le délai de grâce est écoulé. Renvoie le nombre de comptes effacés. */
export async function purgeDeletedAccounts(deps: PurgeDeps, now = new Date()) {
  const due = await deps.users.listDeletionDue(new Date(now.getTime() - DELETION_GRACE_MS));
  for (const id of due) {
    const keys = await deps.users.anonymize(id, now);
    for (const key of keys)
      await deps.storage?.delete(key).catch((err: unknown) => {
        deps.log?.error({ err, key }, 'suppression de compte : fichier non supprimé');
      });
    deps.log?.info({ userId: id, files: keys.length }, 'compte effacé après le délai de grâce');
  }
  return due.length;
}
