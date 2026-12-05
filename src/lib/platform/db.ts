// Project Ascension V3 — Normalized Relational Database Layer
// Supports:
//   1. PostgreSQL via pg.Pool when DATABASE_URL is configured (true production durability).
//   2. Normalized local SQLite (node:sqlite) for local dev/tests (NEVER a single-row JSONB app blob).
//   3. Honest configuration reporting: production without DATABASE_URL NEVER claims durable storage;
//      strict mode (ASCENSION_STRICT_DB=1) fails closed with DATABASE_NOT_CONFIGURED.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import { APP_PLATFORM_CONFIG } from './appConfig';
import type { DatabaseStatus } from './types';

export const SCHEMA_VERSION = '0002_ascension_v3_normalized';

export interface SqlResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface RelationalDb {
  readonly kind: 'postgresql' | 'sqlite';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<SqlResult<T>>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: RelationalDb) => Promise<T>): Promise<T>;
}

const SQLITE_SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS ascension_schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS organisations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  retention_days INTEGER NOT NULL DEFAULT 365,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  restricted_room_ids_json TEXT NOT NULL DEFAULT '[]',
  invited_by TEXT,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (org_id, user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL,
  loop_type TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  objective TEXT NOT NULL,
  entity_id TEXT,
  restricted_room_id TEXT,
  state TEXT NOT NULL,
  idempotency_key TEXT,
  workflow_version TEXT NOT NULL,
  model_version TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  input_refs_json TEXT NOT NULL DEFAULT '{}',
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  outputs_json TEXT NOT NULL DEFAULT '{}',
  validation_json TEXT NOT NULL DEFAULT '{}',
  budget_json TEXT NOT NULL DEFAULT '{}',
  resource_usage_json TEXT NOT NULL DEFAULT '{}',
  approval_required INTEGER NOT NULL DEFAULT 0,
  approval_reason TEXT,
  approved_by TEXT,
  approved_at TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 2,
  error_history_json TEXT NOT NULL DEFAULT '[]',
  follow_up_conditions_json TEXT NOT NULL DEFAULT '[]',
  lease_owner TEXT,
  lease_expires_at TEXT,
  checkpoint_step_index INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (org_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS agent_run_steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  step_id TEXT NOT NULL,
  handler_key TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  iteration INTEGER NOT NULL,
  depends_on_json TEXT NOT NULL DEFAULT '[]',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT,
  started_at TEXT,
  completed_at TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  telemetry_json TEXT NOT NULL DEFAULT '{}',
  error TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (run_id, step_id)
);
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  canonical_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  name TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  restricted_room_id TEXT,
  attributes_json TEXT NOT NULL DEFAULT '{}',
  snapshots_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (org_id, canonical_key)
);
CREATE TABLE IF NOT EXISTS entity_edges (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  from_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  epistemic_type TEXT NOT NULL,
  confidence REAL NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  valid_from TEXT NOT NULL,
  valid_until TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memory_items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  layer TEXT NOT NULL,
  entity_id TEXT,
  restricted_room_id TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  source_ref TEXT NOT NULL,
  immutable_original INTEGER NOT NULL DEFAULT 1,
  superseded_by TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS evidence_ledger (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  entity_id TEXT,
  restricted_room_id TEXT,
  claim TEXT NOT NULL,
  classification TEXT NOT NULL,
  source_url TEXT,
  document_ref TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_reliability INTEGER NOT NULL DEFAULT 50,
  section_ref TEXT,
  extraction_method TEXT NOT NULL,
  evidence_version INTEGER NOT NULL DEFAULT 1,
  published_at TEXT,
  retrieved_at TEXT NOT NULL,
  cited_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  contradicts_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  review_status TEXT NOT NULL DEFAULT 'unreviewed',
  content_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outcomes (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  run_id TEXT,
  entity_id TEXT,
  category TEXT NOT NULL,
  metric_basis TEXT NOT NULL,
  recommendation_accepted INTEGER,
  rework_required INTEGER NOT NULL DEFAULT 0,
  baseline_minutes REAL,
  actual_minutes REAL,
  expected_outcome TEXT NOT NULL,
  actual_outcome TEXT NOT NULL,
  user_correction TEXT,
  suggested_improvement TEXT,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS monitors (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  label TEXT NOT NULL,
  target_url TEXT,
  source_type TEXT NOT NULL DEFAULT 'webpage',
  cadence_minutes INTEGER NOT NULL DEFAULT 1440,
  cron_expression TEXT NOT NULL DEFAULT '0 6 * * *',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'idle',
  last_http_status INTEGER,
  last_error TEXT,
  last_content_hash TEXT,
  last_delta_count INTEGER NOT NULL DEFAULT 0,
  seen_fingerprints_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS monitor_snapshots (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  extracted_text TEXT NOT NULL DEFAULT '',
  diff_summary TEXT NOT NULL DEFAULT '',
  materiality_score INTEGER NOT NULL DEFAULT 0,
  fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_id TEXT,
  run_id TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS integrations (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  auth_type TEXT NOT NULL,
  encrypted_config TEXT,
  key_version TEXT NOT NULL DEFAULT 'v1',
  field_mapping_json TEXT NOT NULL DEFAULT '{}',
  webhook_secret_hash TEXT,
  last_verified_at TEXT,
  last_sync_at TEXT,
  last_error TEXT,
  sync_history_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  UNIQUE (org_id, provider)
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  received_at TEXT NOT NULL,
  UNIQUE (org_id, provider, event_id)
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS domain_records (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL,
  entity_key TEXT NOT NULL,
  restricted_room_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (org_id, record_type, entity_key)
);
CREATE TABLE IF NOT EXISTS gateway_metrics (
  route_key TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0,
  cache_hits INTEGER NOT NULL DEFAULT 0,
  fallbacks INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0,
  total_latency_ms INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_org_state ON agent_runs(org_id, state);
CREATE INDEX IF NOT EXISTS idx_steps_run ON agent_run_steps(run_id, step_index);
CREATE INDEX IF NOT EXISTS idx_evidence_org ON evidence_ledger(org_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_memory_org ON memory_items(org_id, layer);
CREATE INDEX IF NOT EXISTS idx_domain_lookup ON domain_records(org_id, record_type, entity_key);
CREATE INDEX IF NOT EXISTS idx_snapshots_mon ON monitor_snapshots(monitor_id, fetched_at);
INSERT OR IGNORE INTO ascension_schema_migrations (version) VALUES ('0002_ascension_v3_normalized');
`;

let activeDb: RelationalDb | null = null;
let activeDbPath = '';
let activePgPool: Pool | null = null;
let activePgInitPromise: Promise<RelationalDb> | null = null;
let lastPgError: string | null = null;

export function getDatabaseStatus(): DatabaseStatus {
  const hasPg = Boolean(process.env.DATABASE_URL?.trim());
  if (hasPg && !lastPgError) {
    return {
      engine: 'postgresql',
      databaseConfigured: true,
      durableProduction: true,
      schemaVersion: SCHEMA_VERSION,
    };
  }
  if (hasPg && lastPgError) {
    return {
      engine: 'unconfigured-ephemeral-preview',
      databaseConfigured: false,
      durableProduction: false,
      schemaVersion: SCHEMA_VERSION,
      warning: `PostgreSQL connection error: ${lastPgError}`,
    };
  }
  const isVercel = Boolean(process.env.VERCEL);
  if (isVercel || process.env.NODE_ENV === 'production') {
    return {
      engine: 'unconfigured-ephemeral-preview',
      databaseConfigured: false,
      durableProduction: false,
      schemaVersion: SCHEMA_VERSION,
      warning:
        'DATABASE_URL is not configured. Running in non-durable ephemeral SQLite preview mode. Provision PostgreSQL and set DATABASE_URL for durable multi-tenant production persistence.',
    };
  }
  return {
    engine: 'sqlite-local-dev',
    databaseConfigured: false,
    durableProduction: false,
    schemaVersion: SCHEMA_VERSION,
    warning: 'Using local normalized SQLite database for development/testing (set DATABASE_URL for PostgreSQL).',
  };
}

function getSqlitePath(): string {
  const overrideDir = process.env.ASCENSION_DATA_DIR;
  const isVercel = Boolean(process.env.VERCEL);
  const baseDir = overrideDir
    ? overrideDir
    : isVercel
      ? path.join(os.tmpdir(), 'ascension-v3')
      : path.join(process.cwd(), '.ascension-data');
  fs.mkdirSync(baseDir, { recursive: true });
  return path.join(baseDir, `${APP_PLATFORM_CONFIG.appSlug}.v3.sqlite`);
}

function pgSqlToSqlite(sql: string): string {
  // Convert PostgreSQL $1, $2 positional placeholders and ::jsonb casts to SQLite ? syntax
  return sql
    .replace(/::jsonb/gi, '')
    .replace(/::timestamptz/gi, '')
    .replace(/NOW\(\)/gi, "datetime('now')")
    .replace(/\$\d+/g, '?');
}

function normalizeSqliteParams(params: unknown[] = []): Array<string | number | Uint8Array | null> {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'string' || p instanceof Uint8Array) return p;
    return JSON.stringify(p);
  });
}

async function createSqliteAdapter(dbFilePath: string): Promise<RelationalDb> {
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(dbFilePath);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  sqlite.exec(SQLITE_SCHEMA_DDL);

  const adapter: RelationalDb = {
    kind: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<SqlResult<T>> {
      const converted = pgSqlToSqlite(sql);
      const bound = normalizeSqliteParams(params);
      const trimmed = converted.trim().toUpperCase();
      const stmt = sqlite.prepare(converted);
      if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.includes('RETURNING')) {
        const rows = stmt.all(...bound) as T[];
        return { rows, rowCount: rows.length };
      }
      const res = stmt.run(...bound);
      return { rows: [], rowCount: Number(res.changes ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      sqlite.exec(pgSqlToSqlite(sql));
    },
    async transaction<T>(fn: (tx: RelationalDb) => Promise<T>): Promise<T> {
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn(adapter);
        sqlite.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK;');
        } catch {
          // Ignore rollback failure if already aborted
        }
        throw err;
      }
    },
  };

  return adapter;
}

function normalizePgRow<T>(row: T): T {
  if (!row || typeof row !== 'object') return row;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out as T;
}

function normalizePgParams(params: unknown[] = []): unknown[] {
  return params.map((p) => (p instanceof Date ? p.toISOString() : p));
}

async function createPostgresAdapter(connectionString: string): Promise<RelationalDb> {
  const { Pool: PgPool } = await import('pg');
  const isLocal = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
  const isNeon = connectionString.includes('.neon.tech') || connectionString.includes('sslmode=require');
  const pool = new PgPool({
    connectionString,
    max: 8,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? undefined : { rejectUnauthorized: isNeon ? true : false },
  });

  // Fast-path cold start: check ascension_schema_migrations first and skip full DDL if already applied
  let migrationApplied = false;
  try {
    const check = await pool.query<{ version: string }>(
      'SELECT version FROM ascension_schema_migrations WHERE version = $1 LIMIT 1',
      [SCHEMA_VERSION]
    );
    migrationApplied = check.rows.length > 0;
  } catch {
    // Migrations table does not exist yet on a fresh database; run full DDL below
    migrationApplied = false;
  }

  if (!migrationApplied) {
    const migrationPath = path.join(process.cwd(), 'db', 'migrations', '0002_ascension_v3_normalized.sql');
    if (fs.existsSync(migrationPath)) {
      const ddl = fs.readFileSync(migrationPath, 'utf-8');
      await pool.query(ddl);
    }
  }
  activePgPool = pool;

  const adapter: RelationalDb = {
    kind: 'postgresql',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<SqlResult<T>> {
      const res = await pool.query(sql, normalizePgParams(params));
      return { rows: (res.rows as T[]).map(normalizePgRow), rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async transaction<T>(fn: (tx: RelationalDb) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      const txAdapter: RelationalDb = {
        kind: 'postgresql',
        async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<SqlResult<R>> {
          const res = await client.query(sql, normalizePgParams(params));
          return { rows: (res.rows as R[]).map(normalizePgRow), rowCount: res.rowCount ?? res.rows.length };
        },
        async exec(sql: string): Promise<void> {
          await client.query(sql);
        },
        async transaction<R>(inner: (innerTx: RelationalDb) => Promise<R>): Promise<R> {
          return inner(txAdapter);
        },
      };
      try {
        await client.query('BEGIN');
        const out = await fn(txAdapter);
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };

  return adapter;
}

export async function getDb(): Promise<RelationalDb> {
  const pgUrl = process.env.DATABASE_URL?.trim();
  if (pgUrl) {
    if (activeDb && activeDb.kind === 'postgresql') return activeDb;
    if (!activePgInitPromise) {
      activePgInitPromise = (async () => {
        try {
          lastPgError = null;
          const adapter = await createPostgresAdapter(pgUrl);
          activeDb = adapter;
          return adapter;
        } catch (err) {
          lastPgError = err instanceof Error ? err.message : 'PostgreSQL connection failed';
          throw new Error(`DATABASE_CONNECTION_FAILED: ${lastPgError}`);
        } finally {
          activePgInitPromise = null;
        }
      })();
    }
    return activePgInitPromise;
  }

  // Fail closed when strict production DB mode is explicitly requested
  if (process.env.ASCENSION_STRICT_DB === '1') {
    throw new Error(
      'DATABASE_NOT_CONFIGURED: PostgreSQL DATABASE_URL is required when ASCENSION_STRICT_DB=1.'
    );
  }

  const targetPath = getSqlitePath();
  if (activeDb && activeDb.kind === 'sqlite' && activeDbPath === targetPath) {
    return activeDb;
  }
  activeDbPath = targetPath;
  activeDb = await createSqliteAdapter(targetPath);
  return activeDb;
}

export async function resetDbConnectionForTest(): Promise<void> {
  activePgInitPromise = null;
  if (activePgPool) {
    await activePgPool.end().catch(() => undefined);
    activePgPool = null;
  }
  activeDb = null;
  activeDbPath = '';
  lastPgError = null;
}
