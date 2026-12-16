import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations(): Promise<void> {
  const connectionString =
    process.env['DATABASE_URL'] || 'postgresql://postgres:postgres@localhost:5432/aegis_ledger';

  console.log(`[Migration] Connecting to PostgreSQL at ${connectionString.replace(/:[^:@]+@/, ':***@')}...`);

  const pool = new Pool({ connectionString });
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));

    for (const file of files) {
      const existing = await client.query<{ filename: string }>(
        'SELECT filename FROM schema_migrations WHERE filename = $1',
        [file]
      );
      if (existing.rows.length > 0) {
        console.log(`[Migration] Skipping already applied migration: ${file}`);
        continue;
      }

      const migrationFilePath = path.join(migrationsDir, file);
      console.log(`[Migration] Executing migration: ${file}`);
      const sql = fs.readFileSync(migrationFilePath, 'utf8');

      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`[Migration] Applied ${file} successfully.`);
    }

    console.log('[Migration] All migrations are up to date!');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback failure if no transaction active
    }
    console.error('[Migration] Migration failed with error:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations().catch((err) => {
    console.error('[Migration] Unexpected fatal error:', err);
    process.exit(1);
  });
}

export { runMigrations };
