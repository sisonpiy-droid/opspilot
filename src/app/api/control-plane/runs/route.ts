import { NextRequest, NextResponse } from 'next/server';
import '@/lib/agent/v3Handlers';
import { assertRole, resolvePrincipal } from '@/lib/platform/auth';
import {
  createControlPlaneRun,
  listControlPlaneRuns,
  type CustomStepSpec,
} from '@/lib/platform/controlPlane';
import { verifySameOriginRequest } from '@/lib/platform/crypto';
import type { AgentRunRecord, LoopType, RunTrigger } from '@/lib/platform/types';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const stateParam = req.nextUrl.searchParams.get('state') as AgentRunRecord['state'] | null;
  const loopParam = req.nextUrl.searchParams.get('loopType') as LoopType | null;
  const data = await listControlPlaneRuns(principal, {
    state: stateParam || undefined,
    loopType: loopParam || undefined,
  });
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  try {
    assertRole(principal, 'analyst');
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unauthorized' },
      { status: principal.authenticated ? 403 : 401 }
    );
  }

  let body: {
    workflowType?: string;
    loopType?: LoopType;
    trigger?: RunTrigger;
    objective?: string;
    entityId?: string;
    restrictedRoomId?: string;
    idempotencyKey?: string;
    approvalRequired?: boolean;
    approvalReason?: string;
    inputRefs?: Record<string, unknown>;
    customSteps?: CustomStepSpec[];
    queueOnly?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    const res = await createControlPlaneRun(principal, {
      workflowType: body.workflowType || 'bounded_agent_workflow',
      loopType: body.loopType || 'A_research',
      trigger: body.trigger || 'manual',
      objective: body.objective || '',
      entityId: body.entityId,
      restrictedRoomId: body.restrictedRoomId,
      idempotencyKey: body.idempotencyKey,
      approvalRequired: body.approvalRequired,
      approvalReason: body.approvalReason,
      inputRefs: body.inputRefs,
      customSteps: body.customSteps,
      queueOnly: body.queueOnly,
    });
    return NextResponse.json(res, { status: res.deduplicated ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create run.' },
      { status: 400 }
    );
  }
}
