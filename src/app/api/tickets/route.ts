import { NextRequest, NextResponse } from 'next/server';
import {
  deleteLiveWorkspaceTicket,
  listLiveWorkspaceTickets,
  upsertLiveWorkspaceTickets,
} from '@/lib/agent/helpdeskConnectors';
import { parseTicketImport } from '@/lib/agent/importer';
import type { IncidentInput } from '@/lib/agent/types';
import '@/lib/agent/v3Handlers';
import { resolvePrincipal } from '@/lib/platform/auth';
import { verifySameOriginRequest } from '@/lib/platform/crypto';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const tickets = await listLiveWorkspaceTickets(principal);
  return NextResponse.json({
    orgId: principal.orgId,
    count: tickets.length,
    tickets,
  });
}

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const principal = await resolvePrincipal(req);
  interface TicketPostBody {
    rawPayload?: string;
    source?: 'manual' | 'csv_import' | 'json_import';
    tickets?: Array<
      IncidentInput & {
        id?: string;
        alreadyRefunded?: boolean;
        priorRefundId?: string;
        refundsLast30d?: number;
      }
    >;
  }
  let body: TicketPostBody = {};

  try {
    body = (await req.json()) as TicketPostBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    let inputs: Array<
      IncidentInput & {
        id?: string;
        alreadyRefunded?: boolean;
        priorRefundId?: string;
        refundsLast30d?: number;
      }
    > = [];
    let provider: 'manual' | 'csv_import' | 'json_import' = body?.source ?? 'manual';

    if (typeof body?.rawPayload === 'string' && body.rawPayload.trim()) {
      const parsed = parseTicketImport(body.rawPayload);
      inputs = parsed.tickets;
      provider = parsed.format === 'CSV' ? 'csv_import' : 'json_import';
    } else if (Array.isArray(body?.tickets) && body.tickets.length > 0) {
      inputs = body.tickets;
    } else {
      return NextResponse.json(
        { error: 'Provide either non-empty rawPayload (CSV/JSON) or tickets[] array.' },
        { status: 400 }
      );
    }

    const saved = await upsertLiveWorkspaceTickets(principal, inputs, provider);
    const all = await listLiveWorkspaceTickets(principal);
    return NextResponse.json(
      {
        ingestedCount: saved.length,
        ingested: saved,
        totalLiveTickets: all.length,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Ticket ingestion failed.' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }
  const principal = await resolvePrincipal(req);
  const ticketId = req.nextUrl.searchParams.get('id')?.trim();
  if (!ticketId) {
    return NextResponse.json({ error: 'Query param id is required.' }, { status: 400 });
  }
  try {
    const deleted = await deleteLiveWorkspaceTicket(principal, ticketId);
    return NextResponse.json({ deleted, ticketId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete ticket.';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
