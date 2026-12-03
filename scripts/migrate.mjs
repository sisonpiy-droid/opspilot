#!/usr/bin/env node
// Project Ascension V3 — Normalized PostgreSQL Migration Runner
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.log(
    '[db:migrate] DATABASE_URL not set. Local development automatically initializes normalized SQLite (0002_ascension_v3_normalized). Set DATABASE_URL to migrate PostgreSQL.'
  );
  process.exit(0);
}

const sqlPath = path.join(process.cwd(), 'db', 'migrations', '0002_ascension_v3_normalized.sql');
const sql = fs.readFileSync(sqlPath, 'utf-8');
const pool = new Pool({
  connectionString: databaseUrl,
  ssl:
    databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
      ? undefined
      : { rejectUnauthorized: false },
});

try {
  await pool.query(sql);
  console.log('[db:migrate] Successfully applied 0002_ascension_v3_normalized.sql to PostgreSQL.');
} finally {
  await pool.end();
}
