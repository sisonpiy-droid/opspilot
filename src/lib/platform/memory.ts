// Project Ascension — 4-Layer Organisational Memory & Permission-Aware Entity Graph
// Supports: working, episodic, semantic, procedural memory + entity resolution/dedup
// + temporal snapshots + observed vs inferred edges + hybrid TF-IDF cosine + keyword search.

import crypto from 'node:crypto';
import {
  appendAuditLog,
  canPrincipalAccessRecord,
  loadPlatformState,
  mutatePlatformState,
} from './store';
import type {
  EntityEdge,
  EntityNode,
  MemoryLayer,
  MemoryRecord,
  RequestPrincipal,
} from './types';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'have', 'were',
  'been', 'will', 'their', 'about', 'what', 'when', 'where', 'which', 'would',
  'could', 'should', 'there', 'they', 'them', 'then', 'than', 'also', 'over',
]);

export function canonicalizeEntityKey(nameOrDomain: string): string {
  const cleaned = nameOrDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
    .replace(/\b(inc|llc|ltd|pvt|private|limited|corp|corporation|technologies|tech|labs|ai|io|hq)\b/g, ' ')
    .replace(/\.(com|ai|io|co|in|dev|app|org|net)$/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, '-');
  return cleaned || 'entity';
}

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function buildTermFreq(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }
  return tf;
}

/**
 * Pure hybrid retrieval scorer: combines TF-IDF cosine semantic similarity
 * with exact keyword phrase boost and recency weighting.
 */
export function rankMemoriesHybrid(
  query: string,
  records: MemoryRecord[],
  limit = 12
): Array<MemoryRecord & { relevanceScore: number; matchType: 'hybrid' | 'semantic' | 'keyword' }> {
  const qLower = query.trim().toLowerCase();
  const qTokens = tokenizeText(query);
  if (qTokens.length === 0) {
    return records.slice(0, limit).map((r) => ({
      ...r,
      relevanceScore: 0.5,
      matchType: 'keyword',
    }));
  }

  const docTokensList = records.map((r) =>
    tokenizeText(`${r.title} ${r.content} ${r.tags.join(' ')}`)
  );
  const df = new Map<string, number>();
  for (const toks of docTokensList) {
    const uniq = new Set(toks);
    for (const t of uniq) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const N = Math.max(1, records.length);
  const idf = (term: string) => Math.log(1 + N / (1 + (df.get(term) ?? 0)));

  const qTf = buildTermFreq(qTokens);
  let qNormSq = 0;
  const qVec = new Map<string, number>();
  for (const [term, count] of qTf.entries()) {
    const w = count * idf(term);
    qVec.set(term, w);
    qNormSq += w * w;
  }
  const qNorm = Math.sqrt(qNormSq) || 1;

  const scored = records.map((rec, idx) => {
    const dTf = buildTermFreq(docTokensList[idx]);
    let dot = 0;
    let dNormSq = 0;
    for (const [term, count] of dTf.entries()) {
      const w = count * idf(term);
      dNormSq += w * w;
      const qw = qVec.get(term);
      if (qw) dot += w * qw;
    }
    const dNorm = Math.sqrt(dNormSq) || 1;
    const cosine = dot / (qNorm * dNorm);

    const hay = `${rec.title} ${rec.content} ${rec.tags.join(' ')}`.toLowerCase();
    const exactPhraseHit = qLower.length >= 3 && hay.includes(qLower) ? 0.35 : 0;
    const tagHit = rec.tags.some((t) => qLower.includes(t.toLowerCase())) ? 0.15 : 0;

    // Slight procedural/semantic boost for durable organisational lessons
    const layerBoost = rec.layer === 'procedural' ? 0.05 : rec.layer === 'semantic' ? 0.03 : 0;
    const score = Number(Math.min(1, cosine * 0.72 + exactPhraseHit + tagHit + layerBoost).toFixed(4));
    const matchType: 'hybrid' | 'semantic' | 'keyword' =
      exactPhraseHit > 0 && cosine > 0.12
        ? 'hybrid'
        : exactPhraseHit > 0
          ? 'keyword'
          : 'semantic';

    return { ...rec, relevanceScore: score, matchType };
  });

  return scored
    .filter((s) => s.relevanceScore > 0.04)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, limit);
}

export async function searchOrgMemory(
  principal: RequestPrincipal,
  opts?: {
    query?: string;
    layer?: MemoryLayer;
    entityId?: string;
    limit?: number;
  }
): Promise<{
  memories: Array<MemoryRecord & { relevanceScore: number; matchType: 'hybrid' | 'semantic' | 'keyword' }>;
  entities: EntityNode[];
  edges: EntityEdge[];
  layerCounts: Record<MemoryLayer, number>;
}> {
  const state = await loadPlatformState();

  const accessibleMemories = state.memories.filter((m) =>
    canPrincipalAccessRecord(principal, m)
  );
  const accessibleEntities = state.entities.filter((e) =>
    canPrincipalAccessRecord(principal, e)
  );
  const entityIdSet = new Set(accessibleEntities.map((e) => e.id));
  const accessibleEdges = state.edges.filter(
    (edge) =>
      edge.orgId === principal.orgId &&
      entityIdSet.has(edge.fromEntityId) &&
      entityIdSet.has(edge.toEntityId)
  );

  const layerCounts: Record<MemoryLayer, number> = {
    working: 0,
    episodic: 0,
    semantic: 0,
    procedural: 0,
  };
  for (const m of accessibleMemories) {
    layerCounts[m.layer] += 1;
  }

  let scoped = accessibleMemories;
  if (opts?.layer) scoped = scoped.filter((m) => m.layer === opts.layer);
  if (opts?.entityId) scoped = scoped.filter((m) => m.entityId === opts.entityId);

  const memories = opts?.query?.trim()
    ? rankMemoriesHybrid(opts.query, scoped, opts.limit ?? 15)
    : scoped.slice(0, opts?.limit ?? 20).map((m) => ({
        ...m,
        relevanceScore: 1,
        matchType: 'keyword' as const,
      }));

  return {
    memories,
    entities: accessibleEntities,
    edges: accessibleEdges,
    layerCounts,
  };
}

export async function writeOrgMemory(
  principal: RequestPrincipal,
  input: {
    layer: MemoryLayer;
    entityId?: string;
    restrictedRoomId?: string;
    title: string;
    content: string;
    tags?: string[];
    sourceRef: string;
    supersedesMemoryId?: string;
  }
): Promise<MemoryRecord> {
  if (!input.title.trim() || !input.content.trim()) {
    throw new Error('Memory title and content are required.');
  }

  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    const record: MemoryRecord = {
      id: `mem_${crypto.randomBytes(5).toString('hex')}`,
      orgId: principal.orgId,
      layer: input.layer,
      entityId: input.entityId,
      restrictedRoomId: input.restrictedRoomId,
      title: input.title.trim(),
      content: input.content.trim(),
      tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean),
      sourceRef: input.sourceRef.trim() || 'manual-entry',
      immutableOriginal: true,
      createdBy: principal.userId,
      createdAt: now,
    };

    // Never overwrite original records; link supersession pointer instead
    if (input.supersedesMemoryId) {
      const prior = state.memories.find(
        (m) => m.id === input.supersedesMemoryId && m.orgId === principal.orgId
      );
      if (prior) {
        prior.supersededBy = record.id;
      }
    }

    state.memories.unshift(record);
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'memory.written',
      resourceType: 'memory',
      resourceId: record.id,
      details: { layer: record.layer, entityId: record.entityId, title: record.title },
    });
    return record;
  });
}

/**
 * Entity Resolution & Longitudinal Snapshot Upsert:
 * Deduplicates entities by canonicalKey within orgId and appends temporal snapshots
 * rather than overwriting prior historical context.
 */
export async function upsertEntityNode(
  principal: RequestPrincipal,
  input: {
    entityType: string;
    name: string;
    domainOrAlias?: string;
    restrictedRoomId?: string;
    attributes?: Record<string, unknown>;
    snapshotSummary?: string;
    sourceRef: string;
  }
): Promise<{ entity: EntityNode; deduplicated: boolean }> {
  const canonicalKey = canonicalizeEntityKey(input.domainOrAlias || input.name);

  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    const existing = state.entities.find(
      (e) =>
        e.orgId === principal.orgId &&
        (e.canonicalKey === canonicalKey ||
          e.canonicalKey === canonicalizeEntityKey(input.name) ||
          e.aliases.some((a) => canonicalizeEntityKey(a) === canonicalKey))
    );

    if (existing) {
      if (input.name && existing.name !== input.name && !existing.aliases.includes(input.name)) {
        existing.aliases.push(input.name);
      }
      if (input.domainOrAlias && !existing.aliases.includes(input.domainOrAlias)) {
        existing.aliases.push(input.domainOrAlias);
      }
      existing.attributes = { ...existing.attributes, ...(input.attributes ?? {}) };
      existing.snapshots.push({
        timestamp: now,
        sourceRef: input.sourceRef,
        summary: input.snapshotSummary || `Updated ${existing.name} attributes from ${input.sourceRef}`,
        attributes: input.attributes ?? {},
      });
      existing.updatedAt = now;
      return { entity: existing, deduplicated: true };
    }

    const node: EntityNode = {
      id: `ent_${crypto.randomBytes(5).toString('hex')}`,
      orgId: principal.orgId,
      canonicalKey,
      entityType: input.entityType,
      name: input.name.trim(),
      aliases: input.domainOrAlias ? [input.domainOrAlias] : [],
      restrictedRoomId: input.restrictedRoomId,
      attributes: input.attributes ?? {},
      snapshots: [
        {
          timestamp: now,
          sourceRef: input.sourceRef,
          summary: input.snapshotSummary || `Initial profile created for ${input.name.trim()}`,
          attributes: input.attributes ?? {},
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    state.entities.unshift(node);
    return { entity: node, deduplicated: false };
  });
}

export async function linkEntityEdge(
  principal: RequestPrincipal,
  input: {
    fromEntityId: string;
    toEntityId: string;
    relation: string;
    epistemicType: 'observed_fact' | 'inferred_relationship';
    confidence: number;
    evidenceIds?: string[];
  }
): Promise<EntityEdge> {
  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    const edge: EntityEdge = {
      id: `edg_${crypto.randomBytes(5).toString('hex')}`,
      orgId: principal.orgId,
      fromEntityId: input.fromEntityId,
      toEntityId: input.toEntityId,
      relation: input.relation,
      epistemicType: input.epistemicType,
      confidence: Math.max(0, Math.min(1, input.confidence)),
      evidenceIds: input.evidenceIds ?? [],
      validFrom: now,
      createdAt: now,
    };
    state.edges.unshift(edge);
    return edge;
  });
}
