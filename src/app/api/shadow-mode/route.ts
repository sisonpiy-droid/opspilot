import { NextRequest, NextResponse } from 'next/server';
import { listLiveWorkspaceTickets } from '@/lib/agent/helpdeskConnectors';
import {
  listShadowModeReports,
  runShadowModeEvaluation,
  type ShadowTicketInput,
} from '@/lib/agent/shadowMode';
import { createOpsPilotLoopRun } from '@/lib/agent/v3Handlers';
import { assertRole, resolvePrincipal } from '@/lib/platform/auth';
import { verifySameOriginRequest } from '@/lib/platform/crypto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const [reports, liveTickets] = await Promise.all([
    listShadowModeReports(principal),
    listLiveWorkspaceTickets(principal),
  ]);
  return NextResponse.json({
    orgId: principal.orgId,
    mode: 'SHADOW_READ_ONLY',
    externalMutationsPermitted: false,
    liveTicketCount: liveTickets.length,
    reports,
  });
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  interface ShadowPostBody {
    tickets?: ShadowTicketInput[];
    useLiveLlm?: boolean;
    persistReport?: boolean;
    runControlPlaneLoop?: boolean;
    objective?: string;
  }
  let body: ShadowPostBody = {};

  try {
    body = (await req.json()) as ShadowPostBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    // Allow read-only shadow preview for authenticated users (and safe preview for anonymous guest if explicit batch passed)
    if (principal.authenticated) {
      assertRole(principal, 'viewer');
    }

    const report = await runShadowModeEvaluation(principal, {
      tickets: Array.isArray(body?.tickets) && body.tickets.length > 0 ? body.tickets : undefined,
      useLiveLlm: Boolean(body?.useLiveLlm),
      persistReport: body?.persistReport !== false,
    });

    let controlPlaneRun = null;
    if (body?.runControlPlaneLoop) {
      if (principal.authenticated) {
        assertRole(principal, 'analyst');
      }
      const res = await createOpsPilotLoopRun(principal, {
        objective:
          body.objective?.trim() ||
          `Shadow Mode evaluation across ${report.summary.ticketsAnalysed} ticket(s)`,
        tickets: (body.tickets ?? []) as unknown as Array<Record<string, unknown>>,
        shadowMode: true,
        approvalRequired: false,
      });
      controlPlaneRun = res.run;
    }

    return NextResponse.json(
      {
        report,
        controlPlaneRun,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Shadow mode evaluation failed.';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
