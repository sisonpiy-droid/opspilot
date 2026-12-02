import { NextRequest, NextResponse } from 'next/server';
import { resolvePrincipal } from '@/lib/platform/auth';
import { listEvidenceForPrincipal, recordEvidence } from '@/lib/platform/evidence';
import type { EvidenceClassification, EvidenceRecord } from '@/lib/platform/types';

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const entityId = req.nextUrl.searchParams.get('entityId') || undefined;
  const classification = (req.nextUrl.searchParams.get('classification') || undefined) as
    | EvidenceClassification
    | undefined;
  const query = req.nextUrl.searchParams.get('q') || undefined;

  const data = await listEvidenceForPrincipal(principal, {
    entityId,
    classification,
    query,
  });
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  let body: {
    entityId?: string;
    restrictedRoomId?: string;
    claim?: string;
    classification?: EvidenceClassification;
    sourceUrl?: string;
    documentRef?: string;
    excerpt?: string;
    sourceType?: EvidenceRecord['sourceType'];
    sourceReliability?: number;
    sectionRef?: string;
    extractionMethod?: string;
    publishedAt?: string;
    citedEvidenceIds?: string[];
    contradictsEvidenceIds?: string[];
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  try {
    const record = await recordEvidence(principal, {
      entityId: body.entityId,
      restrictedRoomId: body.restrictedRoomId,
      claim: body.claim || '',
      classification: body.classification || 'reported_claim',
      sourceUrl: body.sourceUrl,
      documentRef: body.documentRef || 'manual-upload',
      excerpt: body.excerpt || body.claim || '',
      sourceType: body.sourceType || 'user_input',
      sourceReliability: typeof body.sourceReliability === 'number' ? body.sourceReliability : 75,
      sectionRef: body.sectionRef,
      extractionMethod: body.extractionMethod || 'structured-api-intake',
      publishedAt: body.publishedAt,
      citedEvidenceIds: body.citedEvidenceIds,
      contradictsEvidenceIds: body.contradictsEvidenceIds,
    });
    return NextResponse.json({ evidence: record }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to record evidence.' },
      { status: 400 }
    );
  }
}
