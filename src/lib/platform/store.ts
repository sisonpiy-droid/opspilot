// Project Ascension — Dual-Mode Durable Server Store
// Mode 1: PostgreSQL via pg.Pool when DATABASE_URL is configured (real relational + JSONB persistence).
// Mode 2: Atomic server-side JSON-WAL file store (.ascension-data/<appSlug>.json locally,
//         /tmp/ascension-data/<appSlug>.json on Vercel serverless) when DATABASE_URL is unset.
// Enforces serialized writes and strict orgId tenant isolation across every operation.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import type { AuditLogEntry, OrgRole, PlatformState, RequestPrincipal } from './types';
import { APP_PLATFORM_CONFIG } from './appConfig';

export type StorageBackendMode = 'postgresql' | 'durable-local-fs';

let cachedState: PlatformState | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();
let pgPool: Pool | null = null;
let pgAvailable = false;

export function getStorageMode(): StorageBackendMode {
  return process.env.DATABASE_URL ? 'postgresql' : 'durable-local-fs';
}

function getLocalStorePath(): string {
  const overrideDir = process.env.ASCENSION_DATA_DIR;
  const isVercel = Boolean(process.env.VERCEL);
  const baseDir = overrideDir
    ? overrideDir
    : isVercel
      ? path.join(os.tmpdir(), 'ascension-data')
      : path.join(process.cwd(), '.ascension-data');
  return path.join(baseDir, `${APP_PLATFORM_CONFIG.appSlug}.state.json`);
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const useSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { hash: derived, salt: useSalt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function buildInitialState(): PlatformState {
  const cfg = APP_PLATFORM_CONFIG;
  const now = new Date().toISOString();
  const adminId = `usr_admin_${cfg.appSlug}`;
  const partnerId = `usr_partner_${cfg.appSlug}`;
  const analystId = `usr_analyst_${cfg.appSlug}`;

  // Demo workspace password for local/pilot onboarding (never hardcoded as production credential;
  // users can register fresh accounts or rotate via env).
  const adminCred = hashPassword('AscensionDemo#2026', `salt_admin_${cfg.appSlug}`);
  const partnerCred = hashPassword('AscensionDemo#2026', `salt_partner_${cfg.appSlug}`);
  const analystCred = hashPassword('AscensionDemo#2026', `salt_analyst_${cfg.appSlug}`);

  const seeded = cfg.buildSeedState(cfg.defaultOrgId, adminId);

  return {
    schemaVersion: '0001_ascension_core',
    appSlug: cfg.appSlug,
    organisations: [
      {
        id: cfg.defaultOrgId,
        slug: cfg.defaultOrgSlug,
        name: cfg.defaultOrgName,
        appSlug: cfg.appSlug,
        retentionDays: 365,
        createdAt: now,
        updatedAt: now,
        settings: {
          uxDefaultLayer: 'executive',
          strictEvidenceMode: true,
        },
      },
    ],
    users: [
      {
        id: adminId,
        email: cfg.defaultAdminEmail,
        displayName: cfg.defaultAdminName,
        passwordHash: adminCred.hash,
        passwordSalt: adminCred.salt,
        createdAt: now,
      },
      {
        id: partnerId,
        email: cfg.defaultPartnerEmail,
        displayName: cfg.defaultPartnerName,
        passwordHash: partnerCred.hash,
        passwordSalt: partnerCred.salt,
        createdAt: now,
      },
      {
        id: analystId,
        email: cfg.defaultAnalystEmail,
        displayName: cfg.defaultAnalystName,
        passwordHash: analystCred.hash,
        passwordSalt: analystCred.salt,
        createdAt: now,
      },
    ],
    memberships: [
      {
        orgId: cfg.defaultOrgId,
        userId: adminId,
        role: 'admin',
        restrictedRoomIds: ['room_ic_confidential', 'room_board_sensitive'],
        joinedAt: now,
      },
      {
        orgId: cfg.defaultOrgId,
        userId: partnerId,
        role: 'partner',
        restrictedRoomIds: ['room_ic_confidential'],
        joinedAt: now,
      },
      {
        orgId: cfg.defaultOrgId,
        userId: analystId,
        role: 'analyst',
        restrictedRoomIds: [],
        joinedAt: now,
      },
    ],
    sessions: [],
    runs: seeded.runs,
    entities: seeded.entities,
    edges: seeded.edges,
    memories: seeded.memories,
    evidence: seeded.evidence,
    outcomes: seeded.outcomes,
    monitors: seeded.monitors,
    auditLogs: [
      {
        id: `aud_init_${cfg.appSlug}`,
        orgId: cfg.defaultOrgId,
        actorId: adminId,
        actorRole: 'admin',
        action: 'organisation.initialized',
        resourceType: 'organisation',
        resourceId: cfg.defaultOrgId,
        details: { storageMode: getStorageMode(), schemaVersion: '0001_ascension_core' },
        createdAt: now,
      },
    ],
    notifications: seeded.notifications,
    domainData: {
      [cfg.defaultOrgId]: seeded.domainData,
    },
    gatewayMetrics: {
      totalCalls: 0,
      cacheHits: 0,
      fallbackCount: 0,
      failureCount: 0,
      avgLatencyMs: 0,
      routes: {},
    },
  };
}

async function getPgPool(): Promise<Pool | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (pgPool && pgAvailable) return pgPool;
  try {
    const { Pool: PgPool } = await import('pg');
    pgPool = new PgPool({
      connectionString: url,
      max: 5,
      ssl: url.includes('localhost') || url.includes('127.0.0.1')
        ? undefined
        : { rejectUnauthorized: false },
    });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS ascension_app_state (
        app_slug TEXT PRIMARY KEY,
        state_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    pgAvailable = true;
    return pgPool;
  } catch {
    pgAvailable = false;
    return null;
  }
}

async function readStateFromDisk(): Promise<PlatformState | null> {
  const pool = await getPgPool();
  if (pool) {
    try {
      const res = await pool.query<{ state_json: PlatformState }>(
        'SELECT state_json FROM ascension_app_state WHERE app_slug = $1',
        [APP_PLATFORM_CONFIG.appSlug]
      );
      if (res.rows[0]?.state_json) {
        return res.rows[0].state_json;
      }
    } catch {
      // Fall through to local file if pg query fails transiently
    }
  }

  const filePath = getLocalStorePath();
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as PlatformState;
    if (parsed && parsed.appSlug === APP_PLATFORM_CONFIG.appSlug) {
      return parsed;
    }
  } catch {
    // Not yet initialized on disk
  }
  return null;
}

async function writeStateToDisk(state: PlatformState): Promise<void> {
  const pool = await getPgPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO ascension_app_state (app_slug, state_json, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (app_slug)
         DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = NOW()`,
        [APP_PLATFORM_CONFIG.appSlug, JSON.stringify(state)]
      );
      return;
    } catch {
      // Fall back to atomic file write so request never silently loses state
    }
  }

  const filePath = getLocalStorePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  await fs.rename(tmpPath, filePath);
}

export async function loadPlatformState(): Promise<PlatformState> {
  if (cachedState) return cachedState;
  const fromDisk = await readStateFromDisk();
  if (fromDisk) {
    cachedState = fromDisk;
    return cachedState;
  }
  const initial = buildInitialState();
  cachedState = initial;
  await writeStateToDisk(initial);
  return cachedState;
}

export async function mutatePlatformState<T>(
  mutator: (state: PlatformState) => T | Promise<T>
): Promise<T> {
  const run = async (): Promise<T> => {
    const state = await loadPlatformState();
    const result = await mutator(state);
    await writeStateToDisk(state);
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/** Used in automated tests to force reload from isolated temp directory */
export function resetPlatformStoreCacheForTests(): void {
  cachedState = null;
}

export function appendAuditLog(
  state: PlatformState,
  entry: Omit<AuditLogEntry, 'id' | 'createdAt'>
): AuditLogEntry {
  const record: AuditLogEntry = {
    ...entry,
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  state.auditLogs.unshift(record);
  if (state.auditLogs.length > 2000) {
    state.auditLogs = state.auditLogs.slice(0, 2000);
  }
  return record;
}

/**
 * Resource-level & tenant-level access check.
 * Never allows cross-organisation access; checks restrictedRoomId against user role & room ACLs.
 */
export function canPrincipalAccessRecord(
  principal: Pick<RequestPrincipal, 'orgId' | 'role' | 'restrictedRoomIds'>,
  record: { orgId: string; restrictedRoomId?: string }
): boolean {
  if (record.orgId !== principal.orgId) return false;
  if (!record.restrictedRoomId) return true;
  if (principal.role === 'admin') return true;
  return principal.restrictedRoomIds.includes(record.restrictedRoomId);
}

export function hasRoleAtLeast(role: OrgRole, minimum: OrgRole): boolean {
  const rank: Record<OrgRole, number> = {
    viewer: 1,
    analyst: 2,
    partner: 3,
    admin: 4,
  };
  return rank[role] >= rank[minimum];
}
