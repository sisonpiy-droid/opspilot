// Project Ascension — Evidence & Provenance Engine
// Tracks every material claim with source URL/doc ref, verbatim excerpt, epistemic classification,
// freshness, contradiction links, and automated circular/duplicate/stale/unsupported detection.

import crypto from 'node:crypto';
import { appendAuditLog, canPrincipalAccessRecord, loadPlatformState, mutatePlatformState } from './store';
import type {
  EvidenceAuditReport,
  EvidenceClassification,
  EvidenceFreshness,
  EvidenceRecord,
  RequestPrincipal,
} from './types';

export function computeEvidenceHash(input: {
  sourceUrl?: string;
  documentRef: string;
  excerpt: string;
}): string {
  const normalized = `${(input.sourceUrl || '').trim().toLowerCase()}|${input.documentRef
    .trim()
    .toLowerCase()}|${input.excerpt.trim().replace(/\s+/g, ' ').toLowerCase()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

export function classifyFreshness(
  retrievedAt: string,
  publishedAt?: string,
  nowMs: number = Date.now()
): EvidenceFreshness {
  const refTime = new Date(publishedAt || retrievedAt).getTime();
  if (!Number.isFinite(refTime)) return 'aging';
  const ageDays = (nowMs - refTime) / (1000 * 60 * 60 * 24);
  if (ageDays <= 30) return 'fresh';
  if (ageDays <= 90) return 'aging';
  return 'stale';
}

export async function listEvidenceForPrincipal(
  principal: RequestPrincipal,
  filters?: {
    entityId?: string;
    classification?: EvidenceClassification;
    query?: string;
    limit?: number;
  }
): Promise<{
  items: Array<EvidenceRecord & { freshness: EvidenceFreshness }>;
  audit: EvidenceAuditReport;
}> {
  const state = await loadPlatformState();
  const accessible = state.evidence.filter((e) => canPrincipalAccessRecord(principal, e));

  let filtered = accessible;
  if (filters?.entityId) {
    filtered = filtered.filter((e) => e.entityId === filters.entityId);
  }
  if (filters?.classification) {
    filtered = filtered.filter((e) => e.classification === filters.classification);
  }
  if (filters?.query) {
    const q = filters.query.trim().toLowerCase();
    filtered = filtered.filter(
      (e) =>
        e.id.toLowerCase().includes(q) ||
        e.claim.toLowerCase().includes(q) ||
        e.excerpt.toLowerCase().includes(q) ||
        e.documentRef.toLowerCase().includes(q)
    );
  }

  const audit = auditEvidenceIntegrity(filtered);
  const limit = filters?.limit ?? 100;
  const items = filtered.slice(0, limit).map((e) => ({
    ...e,
    freshness: classifyFreshness(e.retrievedAt, e.publishedAt),
  }));

  return { items, audit };
}

export async function recordEvidence(
  principal: RequestPrincipal,
  input: {
    id?: string;
    entityId?: string;
    restrictedRoomId?: string;
    claim: string;
    classification: EvidenceClassification;
    sourceUrl?: string;
    documentRef: string;
    excerpt: string;
    sourceType: EvidenceRecord['sourceType'];
    sourceReliability: number;
    sectionRef?: string;
    extractionMethod: string;
    publishedAt?: string;
    citedEvidenceIds?: string[];
    contradictsEvidenceIds?: string[];
  }
): Promise<EvidenceRecord> {
  if (!input.claim.trim()) throw new Error('Evidence claim is required.');
  if (!input.documentRef.trim()) throw new Error('Source documentRef is required.');

  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    const contentHash = computeEvidenceHash({
      sourceUrl: input.sourceUrl,
      documentRef: input.documentRef,
      excerpt: input.excerpt,
    });

    // Version increment if same claim/entity already exists; never silently erase prior evidence
    const prior = state.evidence.filter(
      (e) => e.orgId === principal.orgId && e.contentHash === contentHash
    );
    const evidenceVersion = prior.length > 0 ? Math.max(...prior.map((p) => p.evidenceVersion)) + 1 : 1;

    const record: EvidenceRecord = {
      id: input.id || `EV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      orgId: principal.orgId,
      entityId: input.entityId,
      restrictedRoomId: input.restrictedRoomId,
      claim: input.claim.trim(),
      classification: input.classification,
      sourceUrl: input.sourceUrl?.trim() || undefined,
      documentRef: input.documentRef.trim(),
      excerpt: input.excerpt.trim(),
      sourceType: input.sourceType,
      sourceReliability: Math.max(0, Math.min(100, Math.round(input.sourceReliability))),
      sectionRef: input.sectionRef?.trim() || undefined,
      extractionMethod: input.extractionMethod.trim(),
      evidenceVersion,
      publishedAt: input.publishedAt,
      retrievedAt: now,
      citedEvidenceIds: input.citedEvidenceIds ?? [],
      contradictsEvidenceIds: input.contradictsEvidenceIds ?? [],
      contentHash,
    };

    state.evidence.unshift(record);
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'evidence.recorded',
      resourceType: 'evidence',
      resourceId: record.id,
      details: {
        classification: record.classification,
        sourceType: record.sourceType,
        entityId: record.entityId,
      },
    });
    return record;
  });
}

/**
 * Pure deterministic integrity auditor:
 * detects stale evidence (>90d), circular citation chains, duplicate content hashes,
 * unsupported inferences/forecasts, and explicit contradiction pairs.
 */
export function auditEvidenceIntegrity(
  records: EvidenceRecord[],
  nowMs: number = Date.now()
): EvidenceAuditReport {
  const byId = new Map<string, EvidenceRecord>();
  const byHash = new Map<string, string[]>();
  const staleIds: string[] = [];
  const unsupportedIds: string[] = [];
  const contradictionSet = new Set<string>();
  const contradictionPairs: Array<{ a: string; b: string }> = [];

  for (const r of records) {
    byId.set(r.id, r);
    const list = byHash.get(r.contentHash) ?? [];
    list.push(r.id);
    byHash.set(r.contentHash, list);

    if (classifyFreshness(r.retrievedAt, r.publishedAt, nowMs) === 'stale') {
      staleIds.push(r.id);
    }

    const isDerived =
      r.classification === 'model_inference' ||
      r.classification === 'forecast' ||
      r.classification === 'estimate';
    const hasBacking =
      r.citedEvidenceIds.length > 0 ||
      Boolean(r.sourceUrl) ||
      r.sourceType === 'financial_model' ||
      r.sourceType === 'internal_eval';
    if (isDerived && !hasBacking) {
      unsupportedIds.push(r.id);
    }

    for (const contraId of r.contradictsEvidenceIds) {
      const pairKey = [r.id, contraId].sort().join('::');
      if (!contradictionSet.has(pairKey)) {
        contradictionSet.add(pairKey);
        contradictionPairs.push({ a: r.id, b: contraId });
      }
    }
  }

  // Detect circular citation cycles via DFS
  const circularCitationChains: string[][] = [];
  const visited = new Set<string>();
  const stack = new Set<string>();
  const pathStack: string[] = [];

  const dfs = (id: string) => {
    visited.add(id);
    stack.add(id);
    pathStack.push(id);
    const rec = byId.get(id);
    if (rec) {
      for (const nextId of rec.citedEvidenceIds) {
        if (!byId.has(nextId)) continue;
        if (!visited.has(nextId)) {
          dfs(nextId);
        } else if (stack.has(nextId)) {
          const cycleStart = pathStack.indexOf(nextId);
          if (cycleStart >= 0) {
            circularCitationChains.push([...pathStack.slice(cycleStart), nextId]);
          }
        }
      }
    }
    pathStack.pop();
    stack.delete(id);
  };

  for (const r of records) {
    if (!visited.has(r.id)) dfs(r.id);
  }

  const duplicateGroups: Array<{ contentHash: string; ids: string[] }> = [];
  for (const [contentHash, ids] of byHash.entries()) {
    if (ids.length > 1) duplicateGroups.push({ contentHash, ids });
  }

  const verifiedCount = records.filter((r) => r.classification === 'verified_fact').length;

  return {
    totalClaims: records.length,
    verifiedCount,
    staleIds,
    circularCitationChains,
    duplicateGroups,
    unsupportedIds,
    contradictionPairs,
  };
}
