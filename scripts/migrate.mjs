#!/usr/bin/env node
/**
 * Idempotent PostgreSQL migration runner for Project Ascension.
 * Executes all SQL files in db/migrations/*.sql in lexical order when DATABASE_URL is set.
 * Exits cleanly with clear guidance if DATABASE_URL is not configured (durable local-FS mode).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '../db/migrations');

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const files = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (!databaseUrl) {
    console.log(
      `[db:migrate] DATABASE_URL is not set. Verified ${files.length} migration file(s) ready for PostgreSQL: ${files.join(', ')}`
    );
    console.log(
      '[db:migrate] Runtime will use durable server-side JSON-WAL storage until DATABASE_URL is provided.'
    );
    return;
  }

  const { Pool } = await import('pg');
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
      ? undefined
      : { rejectUnauthorized: false },
  });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const applied = await pool.query('SELECT version FROM schema_migrations');
    const appliedSet = new Set(applied.rows.map((r) => r.version));

    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (appliedSet.has(version)) {
        console.log(`[db:migrate] SKIP ${version} (already applied)`);
        continue;
      }
      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf-8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
          [version]
        );
        await client.query('COMMIT');
        console.log(`[db:migrate] APPLIED ${version}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    console.log('[db:migrate] All migrations up to date.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[db:migrate] Failed:', err);
  process.exit(1);
});
