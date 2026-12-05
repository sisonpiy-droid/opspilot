import { NextRequest, NextResponse } from 'next/server';
import {
  connectAndVerifyHelpdeskConnector,
  executePermittedHelpdeskAction,
  ingestTicketsFromConnector,
  isHelpdeskProvider,
  listHelpdeskConnectors,
} from '@/lib/agent/helpdeskConnectors';
import '@/lib/agent/v3Handlers';
import { assertRole, resolvePrincipal } from '@/lib/platform/auth';
import { verifySameOriginRequest } from '@/lib/platform/crypto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const connectors = await listHelpdeskConnectors(principal);
  return NextResponse.json({
    orgId: principal.orgId,
    authenticated: principal.authenticated,
    paymentExecutionPermitted: false,
    connectors,
  });
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  interface ConnectorPostBody {
    action?: 'connect' | 'disconnect' | 'ingest' | 'execute_action';
    provider?: string;
    credentials?: Record<string, string>;
    webhookSecret?: string;
    limit?: number;
    externalTicketId?: string;
    ticketRecordId?: string;
    actionType?: string;
    noteBody?: string;
    tags?: string[];
    statusValue?: string;
    assignee?: string;
    hasHumanApproval?: boolean;
  }
  let body: ConnectorPostBody = {};

  try {
    body = (await req.json()) as ConnectorPostBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body?.provider || !isHelpdeskProvider(body.provider)) {
    return NextResponse.json(
      { error: 'Valid provider required: zendesk | freshdesk | intercom | pagerduty.' },
      { status: 400 }
    );
  }

  try {
    if (body.action === 'connect' || body.action === 'disconnect') {
      if (principal.authenticated) {
        assertRole(principal, 'partner');
      }
      const connector = await connectAndVerifyHelpdeskConnector(principal, {
        provider: body.provider,
        credentials: body.credentials,
        webhookSecret: body.webhookSecret,
        disconnect: body.action === 'disconnect',
      });
      return NextResponse.json({ connector }, { status: 200 });
    }

    if (body.action === 'ingest') {
      if (principal.authenticated) {
        assertRole(principal, 'analyst');
      }
      const result = await ingestTicketsFromConnector(principal, body.provider, {
        limit: body.limit,
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }

    if (body.action === 'execute_action') {
      if (principal.authenticated) {
        assertRole(principal, 'partner');
      }
      if (!body.externalTicketId || !body.actionType) {
        return NextResponse.json(
          { error: 'externalTicketId and actionType are required.' },
          { status: 400 }
        );
      }
      const result = await executePermittedHelpdeskAction(principal, {
        provider: body.provider,
        externalTicketId: body.externalTicketId,
        ticketRecordId: body.ticketRecordId,
        actionType: body.actionType,
        noteBody: body.noteBody,
        tags: body.tags,
        statusValue: body.statusValue,
        assignee: body.assignee,
        hasHumanApproval: Boolean(body.hasHumanApproval),
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }

    return NextResponse.json(
      { error: 'Unknown action. Expected connect | disconnect | ingest | execute_action.' },
      { status: 400 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connector operation failed.';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : 400 }
    );
  }
}
