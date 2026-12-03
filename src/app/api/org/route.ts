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
import {
  appendAuditLog,
  getDbStatusSummary,
  loadPlatformState,
  mutatePlatformState,
} from '@/lib/platform/store';
import type { OrgRole } from '@/lib/platform/types';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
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

  const auditLogs = state.auditLogs
    .filter((a) => a.orgId === principal.orgId)
    .slice(0, 60);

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

  return NextResponse.json({
    organisation: org,
    principal,
    members,
    auditLogs,
    databaseStatus: getDbStatusSummary(),
    gatewayMetrics: state.gatewayMetrics,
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
      const updated = await mutatePlatformState((state) => {
        const org = state.organisations.find((o) => o.id === principal.orgId);
        if (!org) throw new Error('Organisation not found.');
        org.retentionDays = days;
        org.updatedAt = new Date().toISOString();
        appendAuditLog(state, {
          orgId: principal.orgId,
          actorId: principal.userId,
          actorRole: principal.role,
          action: 'org.update_retention',
          resourceType: 'organisation',
          resourceId: org.id,
          details: { retentionDays: days },
        });
        return org;
      });
      return NextResponse.json({ organisation: updated });
    }

    return NextResponse.json({ error: 'Unsupported org action.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Org action failed.';
    const status = msg.startsWith('UNAUTHORIZED:') ? 401 : msg.startsWith('FORBIDDEN:') ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
