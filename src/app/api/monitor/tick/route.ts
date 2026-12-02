import { NextRequest, NextResponse } from 'next/server';
import { resolvePrincipal } from '@/lib/platform/auth';
import {
  listMonitorsAndNotifications,
  runContinuousMonitorTick,
  type MonitorDeltaEvent,
} from '@/lib/platform/monitor';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const data = await listMonitorsAndNotifications(principal);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  let body: { events?: MonitorDeltaEvent[] } = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text) as { events?: MonitorDeltaEvent[] };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const result = await runContinuousMonitorTick(principal, body.events);
  return NextResponse.json(result);
}
