import { NextRequest, NextResponse } from 'next/server';
import '@/lib/agent/v3Handlers';
import { resolvePrincipal } from '@/lib/platform/auth';
import { controlRunLifecycle } from '@/lib/platform/controlPlane';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const principal = await resolvePrincipal(req);
  const { id } = await context.params;

  let body: {
    action?: 'pause' | 'resume' | 'cancel' | 'approve' | 'reject' | 'retry_dlq';
    note?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body.action) {
    return NextResponse.json({ error: 'Lifecycle action is required.' }, { status: 400 });
  }

  try {
    const run = await controlRunLifecycle(principal, id, body.action, body.note);
    return NextResponse.json({ run });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Run lifecycle update failed.';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
