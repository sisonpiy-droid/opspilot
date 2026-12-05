import { NextRequest, NextResponse } from 'next/server';
import {
  assertRole,
  inviteOrgMember,
  resolvePrincipal,
  setSessionCookie,
  switchActiveOrg,
} from '@/lib/platform/auth';
import { verifySameOriginRequest } from '@/lib/platform/crypto';
import {
  GOOGLE_PROVIDER_ROUTING,
  VERIFIED_GOOGLE_MODELS,
  isOpenRouterConfigured,
} from '@/lib/platform/openrouter';
import { getDb } from '@/lib/platform/db';
import {
  getDbStatusSummary,
  insertSingleAuditLogRow,
  loadPlatformState,
} from '@/lib/platform/store';
import type { OrgRole } from '@/lib/platform/types';

export const runtime = 'nodejs';

function parseJsonSafe<T>(raw: unknown, fb: T): T {
  if (!raw) return fb;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fb;
    }
  }
  return raw as T;
}

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const wantExport = req.nextUrl.searchParams.get('export') === '1';

  if (wantExport) {
    try {
      assertRole(principal, 'partner');
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Forbidden' },
        { status: principal.authenticated ? 403 : 401 }
      );
    }
    const state = await loadPlatformState();
    const org = state.organisations.find((o) => o.id === principal.orgId);
    const members = state.memberships
      .filter((m) => m.orgId === principal.orgId)
      .map((m) => {
        const user = state.users.find((u) => u.id === m.userId);
        return {
          userId: m.userId,
          email: user?.email ?? 'unknown',
          displayName: user?.displayName ?? 'Unknown',
          role: m.role,
          restrictedRoomIds: m.restrictedRoomIds,
          joinedAt: m.joinedAt,
        };
      });
    const auditLogs = state.auditLogs.filter((a) => a.orgId === principal.orgId).slice(0, 60);
    return NextResponse.json({
      exportedAt: new Date().toISOString(),
      organisation: org,
      members,
      runs: state.runs.filter((r) => r.orgId === principal.orgId),
      entities: state.entities.filter((e) => e.orgId === principal.orgId),
      memories: state.memories.filter((m) => m.orgId === principal.orgId),
      evidence: state.evidence.filter((e) => e.orgId === principal.orgId),
      outcomes: state.outcomes.filter((o) => o.orgId === principal.orgId),
      auditLogs,
    });
  }

  // Fast targeted org metadata query (4 indexed queries instead of 16-table full-state load)
  const db = await getDb();
  const [orgRes, memRes, audRes, gwRes] = await Promise.all([
    db.query('SELECT * FROM organisations WHERE id = $1 LIMIT 1', [principal.orgId]),
    db.query(
      `SELECT m.user_id, m.role, m.restricted_room_ids_json, m.joined_at, u.email, u.display_name
       FROM memberships m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.org_id = $1
       ORDER BY m.joined_at ASC`,
      [principal.orgId]
    ),
    db.query(
      'SELECT * FROM audit_logs WHERE org_id = $1 ORDER BY created_at DESC LIMIT 60',
      [principal.orgId]
    ),
    db.query('SELECT * FROM gateway_metrics'),
  ]);

  const o = orgRes.rows[0];
  const org = o
    ? {
        id: String(o.id),
        slug: String(o.slug),
        name: String(o.name),
        appSlug: String(o.app_slug),
        retentionDays: Number(o.retention_days ?? 365),
        settings: parseJsonSafe<Record<string, unknown>>(o.settings_json, {}),
        createdAt: String(o.created_at),
        updatedAt: String(o.updated_at),
      }
    : undefined;

  const members = memRes.rows.map((m) => ({
    userId: String(m.user_id),
    email: m.email ? String(m.email) : 'unknown',
    displayName: m.display_name ? String(m.display_name) : 'Unknown',
    role: String(m.role) as OrgRole,
    restrictedRoomIds: parseJsonSafe<string[]>(m.restricted_room_ids_json, []),
    joinedAt: String(m.joined_at),
  }));

  const auditLogs = audRes.rows.map((a) => ({
    id: String(a.id),
    orgId: String(a.org_id),
    actorId: String(a.actor_id),
    actorRole: String(a.actor_role) as OrgRole,
    action: String(a.action),
    resourceType: String(a.resource_type),
    resourceId: a.resource_id ? String(a.resource_id) : undefined,
    details: parseJsonSafe<Record<string, unknown>>(a.details_json, {}),
    createdAt: String(a.created_at),
  }));

  let totalCalls = 0;
  let cacheHits = 0;
  let fallbackCount = 0;
  let failureCount = 0;
  let totalLatency = 0;
  const routes: Record<string, number> = {};
  for (const g of gwRes.rows) {
    const calls = Number(g.calls ?? 0);
    totalCalls += calls;
    cacheHits += Number(g.cache_hits ?? 0);
    fallbackCount += Number(g.fallbacks ?? 0);
    failureCount += Number(g.failures ?? 0);
    totalLatency += Number(g.total_latency_ms ?? 0);
    routes[String(g.route_key)] = calls;
  }

  return NextResponse.json({
    organisation: org,
    principal,
    members,
    auditLogs,
    databaseStatus: getDbStatusSummary(),
    gatewayMetrics: {
      totalCalls,
      cacheHits,
      fallbackCount,
      failureCount,
      avgLatencyMs: totalCalls > 0 ? Number((totalLatency / totalCalls).toFixed(1)) : 0,
      routes,
    },
    aiGateway: {
      gateway: 'openrouter',
      vendorPolicy: 'google-only',
      infrastructurePin: [...GOOGLE_PROVIDER_ROUTING.only],
      liveConfigured: isOpenRouterConfigured(),
      models: VERIFIED_GOOGLE_MODELS,
    },
  });
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  let body: {
    action?: 'invite' | 'switch' | 'update_retention';
    email?: string;
    displayName?: string;
    role?: OrgRole;
    restrictedRoomIds?: string[];
    temporaryPassword?: string;
    targetOrgId?: string;
    retentionDays?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    if (body.action === 'invite') {
      const member = await inviteOrgMember(principal, {
        email: body.email || '',
        displayName: body.displayName || '',
        role: body.role || 'analyst',
        restrictedRoomIds: body.restrictedRoomIds,
        temporaryPassword: body.temporaryPassword,
      });
      return NextResponse.json({ member }, { status: 201 });
    }

    if (body.action === 'switch') {
      if (!body.targetOrgId) {
        return NextResponse.json({ error: 'targetOrgId is required.' }, { status: 400 });
      }
      const switched = await switchActiveOrg(req, principal, body.targetOrgId);
      const res = NextResponse.json({ principal: switched.principal });
      setSessionCookie(res, switched.signedToken);
      return res;
    }

    if (body.action === 'update_retention') {
      assertRole(principal, 'admin');
      const days = Math.max(30, Math.min(3650, Number(body.retentionDays ?? 365)));
      const db = await getDb();
      const now = new Date().toISOString();
      const orgRes = await db.query('SELECT * FROM organisations WHERE id = $1 LIMIT 1', [
        principal.orgId,
      ]);
      const o = orgRes.rows[0];
      if (!o) throw new Error('Organisation not found.');
      await Promise.all([
        db.query('UPDATE organisations SET retention_days = $1, updated_at = $2 WHERE id = $3', [
          days,
          now,
          principal.orgId,
        ]),
        insertSingleAuditLogRow({
          orgId: principal.orgId,
          actorId: principal.userId,
          actorRole: principal.role,
          action: 'org.update_retention',
          resourceType: 'organisation',
          resourceId: principal.orgId,
          details: { retentionDays: days },
        }),
      ]);
      const updated = {
        id: String(o.id),
        slug: String(o.slug),
        name: String(o.name),
        appSlug: String(o.app_slug),
        retentionDays: days,
        settings: parseJsonSafe<Record<string, unknown>>(o.settings_json, {}),
        createdAt: String(o.created_at),
        updatedAt: now,
      };
      return NextResponse.json({ organisation: updated });
    }

    return NextResponse.json({ error: 'Unsupported org action.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Org action failed.';
    const status = msg.startsWith('UNAUTHORIZED:') ? 401 : msg.startsWith('FORBIDDEN:') ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
