import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/** Applique les migrations SQL de ./drizzle. Utilisé par le service `migrate` du Compose staging/prod. */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquant');
  process.exit(1);
}
const sql = postgres(url, { max: 1 });
try {
  await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
  console.log('migrations appliquées');
} finally {
  await sql.end();
}
