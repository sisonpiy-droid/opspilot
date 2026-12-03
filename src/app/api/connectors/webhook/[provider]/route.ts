import { NextRequest, NextResponse } from 'next/server';
import {
  handleInboundHelpdeskWebhook,
  isHelpdeskProvider,
} from '@/lib/agent/helpdeskConnectors';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (!isHelpdeskProvider(provider)) {
    return NextResponse.json(
      { error: `Unsupported helpdesk webhook provider: ${provider}` },
      { status: 400 }
    );
  }

  const orgId =
    req.nextUrl.searchParams.get('orgId')?.trim() ||
    req.headers.get('x-opspilot-org-id')?.trim() ||
    '';
  if (!orgId) {
    return NextResponse.json(
      { error: 'Missing required orgId query param or x-opspilot-org-id header.' },
      { status: 400 }
    );
  }

  const rawBody = await req.text();
  const signatureHeader =
    req.headers.get('x-opspilot-signature') ||
    req.headers.get('x-zendesk-webhook-signature') ||
    req.headers.get('x-hub-signature-256') ||
    req.headers.get('x-pagerduty-signature');
  const eventId =
    req.headers.get('x-opspilot-event-id') ||
    req.headers.get('x-webhook-event-id') ||
    req.headers.get('x-webhook-id') ||
    undefined;

  const result = await handleInboundHelpdeskWebhook({
    orgId,
    provider,
    rawBody,
    signatureHeader,
    eventId,
  });

  return NextResponse.json(result, { status: result.httpStatus });
}
