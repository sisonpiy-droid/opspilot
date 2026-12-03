import { NextRequest, NextResponse } from 'next/server';
import { assertRole, resolvePrincipal } from '@/lib/platform/auth';
import { isAuthorizedSchedulerRequest, verifySameOriginRequest } from '@/lib/platform/crypto';
import {
  listMonitorsAndNotifications,
  registerExternalMonitor,
  runContinuousMonitorTick,
} from '@/lib/platform/monitor';

export const runtime = 'nodejs';

/**
 * GET /api/monitor/tick
 * - When invoked by Vercel Cron (`Authorization: Bearer $CRON_SECRET`), ACTUALLY executes scheduled monitoring!
 * - When invoked by an authenticated user with `?execute=1`, runs due external polls.
 * - Otherwise returns monitors & snapshot history cleanly (without falsely claiming monitoring ran).
 */
export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const isCron = isAuthorizedSchedulerRequest(req);
  const wantExecute = req.nextUrl.searchParams.get('execute') === '1';

  if (isCron || wantExecute) {
    if (!isCron) {
      try {
        assertRole(principal, 'analyst');
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : 'Unauthorized' },
          { status: principal.authenticated ? 403 : 401 }
        );
      }
    }
    const forcePollAll = req.nextUrl.searchParams.get('force') === '1';
    const result = await runContinuousMonitorTick(principal, { forcePollAll });
    return NextResponse.json({ executed: true, ...result });
  }

  const data = await listMonitorsAndNotifications(principal);
  return NextResponse.json({ executed: false, ...data });
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  const isCron = isAuthorizedSchedulerRequest(req);
  if (!isCron) {
    try {
      assertRole(principal, 'analyst');
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Unauthorized' },
        { status: principal.authenticated ? 403 : 401 }
      );
    }
  }

  let body: {
    action?: 'create' | 'poll';
    label?: string;
    sourceKey?: string;
    targetUrl?: string;
    sourceType?: 'webpage' | 'github_repo' | 'hn_query' | 'rss_feed' | 'regulatory_page' | 'api_endpoint';
    cadenceMinutes?: number;
    forcePollAll?: boolean;
    monitorId?: string;
  } = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    if (body.action === 'create') {
      const monitor = await registerExternalMonitor(principal, {
        label: body.label || '',
        sourceKey: body.sourceKey || '',
        targetUrl: body.targetUrl || '',
        sourceType: body.sourceType,
        cadenceMinutes: body.cadenceMinutes,
      });
      return NextResponse.json({ monitor }, { status: 201 });
    }

    const result = await runContinuousMonitorTick(principal, {
      forcePollAll: body.forcePollAll ?? true,
      monitorId: body.monitorId,
    });
    return NextResponse.json({ executed: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Monitor operation failed.' },
      { status: 400 }
    );
  }
}
