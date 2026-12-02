import { NextRequest, NextResponse } from 'next/server';
import {
  inviteOrgMember,
  resolvePrincipal,
  setSessionCookie,
  switchActiveOrg,
} from '@/lib/platform/auth';
import {
  appendAuditLog,
  hasRoleAtLeast,
  loadPlatformState,
  mutatePlatformState,
} from '@/lib/platform/store';
import type { OrgRole } from '@/lib/platform/types';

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
    gatewayMetrics: state.gatewayMetrics,
  });
}

export async function POST(req: NextRequest) {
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
      const { principal: nextPrincipal, signedToken } = await switchActiveOrg(
        req,
        principal,
        body.targetOrgId
      );
      const res = NextResponse.json({ principal: nextPrincipal });
      setSessionCookie(res, signedToken);
      return res;
    }

    if (body.action === 'update_retention') {
      if (!hasRoleAtLeast(principal.role, 'admin')) {
        return NextResponse.json({ error: 'Admin role required.' }, { status: 403 });
      }
      const days = Math.max(7, Math.min(3650, Number(body.retentionDays || 365)));
      await mutatePlatformState((state) => {
        const org = state.organisations.find((o) => o.id === principal.orgId);
        if (org) {
          org.retentionDays = days;
          org.updatedAt = new Date().toISOString();
        }
        appendAuditLog(state, {
          orgId: principal.orgId,
          actorId: principal.userId,
          actorRole: principal.role,
          action: 'org.retention_updated',
          resourceType: 'organisation',
          resourceId: principal.orgId,
          details: { retentionDays: days },
        });
      });
      return NextResponse.json({ ok: true, retentionDays: days });
    }

    return NextResponse.json({ error: 'Unknown org action.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Organisation action failed.';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  if (!hasRoleAtLeast(principal.role, 'admin')) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Only organisation admins may purge tenant records.' },
      { status: 403 }
    );
  }
  const confirm = req.nextUrl.searchParams.get('confirm');
  if (confirm !== 'PURGE_ORG_DATA') {
    return NextResponse.json(
      { error: 'Explicit confirmation parameter ?confirm=PURGE_ORG_DATA is required.' },
      { status: 400 }
    );
  }

  const deletedCounts = await mutatePlatformState((state) => {
    const beforeRuns = state.runs.length;
    const beforeMem = state.memories.length;
    const beforeEv = state.evidence.length;
    state.runs = state.runs.filter((r) => r.orgId !== principal.orgId);
    state.memories = state.memories.filter((m) => m.orgId !== principal.orgId);
    state.evidence = state.evidence.filter((e) => e.orgId !== principal.orgId);
    state.outcomes = state.outcomes.filter((o) => o.orgId !== principal.orgId);
    state.notifications = state.notifications.filter((n) => n.orgId !== principal.orgId);
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'org.data_purged',
      resourceType: 'organisation',
      resourceId: principal.orgId,
      details: { confirm },
    });
    return {
      runsDeleted: beforeRuns - state.runs.length,
      memoriesDeleted: beforeMem - state.memories.length,
      evidenceDeleted: beforeEv - state.evidence.length,
    };
  });

  return NextResponse.json({ ok: true, deletedCounts });
}
