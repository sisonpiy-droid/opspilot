import { NextRequest, NextResponse } from 'next/server';
import '@/lib/agent/v3Handlers';
import { assertRole, resolvePrincipal } from '@/lib/platform/auth';
import { claimAndExecutePendingRuns } from '@/lib/platform/controlPlane';
import { isAuthorizedSchedulerRequest } from '@/lib/platform/crypto';

export const runtime = 'nodejs';

/**
 * Durable Background Job Worker Tick Endpoint.
 * Claims queued runs or expired-lease runs from PostgreSQL/SQLite and advances them from their persisted checkpoint.
 */
export async function POST(req: NextRequest) {
  const isCron = isAuthorizedSchedulerRequest(req);
  const principal = await resolvePrincipal(req);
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

  const workerId = `api_worker_${process.pid}_${Date.now().toString(36)}`;
  const result = await claimAndExecutePendingRuns(workerId, 5);
  return NextResponse.json({ workerId, ...result });
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedSchedulerRequest(req)) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED: Scheduler bearer token required for GET worker ticks.' },
      { status: 401 }
    );
  }
  const workerId = `cron_worker_${process.pid}_${Date.now().toString(36)}`;
  const result = await claimAndExecutePendingRuns(workerId, 5);
  return NextResponse.json({ workerId, ...result });
}
