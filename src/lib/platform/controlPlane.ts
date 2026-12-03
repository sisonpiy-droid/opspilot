// Project Ascension V3 — Real Executable Agent Runtime & Durable Worker Control Plane

import crypto from 'node:crypto';
import { APP_PLATFORM_CONFIG } from './appConfig';
import { getDb } from './db';
import { callGoogleViaOpenRouter, isOpenRouterConfigured, VERIFIED_GOOGLE_MODELS } from './openrouter';
import { extractCanonicalReadableText, safeFetchExternal } from './ssrf';
import {
  appendAuditLog,
  canPrincipalAccessRecord,
  hasRoleAtLeast,
  loadPlatformState,
  mutatePlatformState,
} from './store';
import type {
  AgentCapabilityDef,
  AgentRunRecord,
  EvidenceRecord,
  LoopType,
  MemoryRecord,
  RequestPrincipal,
  RunBudget,
  RunTrigger,
  StepTelemetry,
  WorkflowStepRecord,
} from './types';

export interface StepExecutionContext {
  run: AgentRunRecord;
  step: WorkflowStepRecord;
  dependencyOutputs: Record<string, Record<string, unknown>>;
  scopedMemories: MemoryRecord[];
  scopedEvidence: EvidenceRecord[];
  recordEvidence: (input: {
    claim: string;
    classification: EvidenceRecord['classification'];
    sourceUrl?: string;
    documentRef: string;
    excerpt: string;
    sourceType: EvidenceRecord['sourceType'];
    sourceReliability: number;
    extractionMethod: string;
  }) => Promise<EvidenceRecord>;
  recordMemory: (input: {
    layer: MemoryRecord['layer'];
    title: string;
    content: string;
    tags: string[];
    sourceRef: string;
  }) => Promise<MemoryRecord>;
}

export interface StepExecutionResult {
  status: 'completed' | 'failed' | 'blocked';
  summary: string;
  output: Record<string, unknown>;
  evidenceIds?: string[];
  claimsProduced?: number;
  claimsSupported?: number;
  toolCallsExecuted?: number;
  telemetry?: Partial<StepTelemetry>;
  error?: string;
}

export type ExecutableStepHandler = (ctx: StepExecutionContext) => Promise<StepExecutionResult>;

const stepHandlerRegistry = new Map<string, ExecutableStepHandler>();
const MAX_CONCURRENT_RUNS_PER_ORG = 4;
const DEFAULT_LEASE_MS = 60_000;

export function registerStepHandler(handlerKey: string, handler: ExecutableStepHandler): void {
  stepHandlerRegistry.set(handlerKey, handler);
}

export function unregisterStepHandler(handlerKey: string): boolean {
  return stepHandlerRegistry.delete(handlerKey);
}

export function listRegisteredStepHandlers(): string[] {
  return [...stepHandlerRegistry.keys()];
}

export function getAgentRegistry(): AgentCapabilityDef[] {
  return APP_PLATFORM_CONFIG.agents;
}

async function retrieveContextHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const keywords = ctx.run.objective
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const matchedMemories = ctx.scopedMemories.filter((m) => {
    const hay = `${m.title} ${m.content} ${m.tags.join(' ')}`.toLowerCase();
    return keywords.length === 0 || keywords.some((k) => hay.includes(k));
  });

  const matchedEvidence = ctx.scopedEvidence.filter((e) => {
    const hay = `${e.claim} ${e.excerpt} ${e.documentRef}`.toLowerCase();
    return keywords.length === 0 || keywords.some((k) => hay.includes(k));
  });

  const gaps: string[] = [];
  if (matchedEvidence.length === 0) gaps.push('No prior verified evidence records exist for this objective.');
  if (matchedMemories.length === 0) gaps.push('No prior organisational memory exists for this topic.');

  return {
    status: 'completed',
    summary: `Retrieved ${matchedMemories.length} scoped memory item(s) and ${matchedEvidence.length} evidence record(s).`,
    output: {
      keywords,
      matchedMemoryIds: matchedMemories.map((m) => m.id),
      matchedEvidenceIds: matchedEvidence.map((e) => e.id),
      detectedGaps: gaps,
      targetUrls: Array.isArray(ctx.run.inputRefs.targetUrls)
        ? ctx.run.inputRefs.targetUrls
        : typeof ctx.run.inputRefs.targetUrl === 'string'
          ? [ctx.run.inputRefs.targetUrl]
          : [],
    },
    evidenceIds: matchedEvidence.slice(0, 8).map((e) => e.id),
    claimsProduced: matchedEvidence.length > 0 ? 1 : 0,
    claimsSupported: matchedEvidence.length > 0 ? 1 : 0,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

async function externalResearchHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const prior = ctx.dependencyOutputs['stp_1'] ?? {};
  const urls = Array.isArray(prior.targetUrls)
    ? (prior.targetUrls as unknown[]).filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : [];

  const harvestedIds: string[] = [];
  const fetchedSummaries: Array<{ url: string; status: number; title: string; ok: boolean; error?: string }> = [];
  let toolCalls = 0;

  for (const url of urls.slice(0, 3)) {
    toolCalls += 1;
    const res = await safeFetchExternal(url, { timeoutMs: 8000 });
    if (res.ok) {
      const parsed = extractCanonicalReadableText(res.body);
      const ev = await ctx.recordEvidence({
        claim: `Public source snapshot for ${parsed.title || url}: ${parsed.metaDescription || parsed.text.slice(0, 180)}`,
        classification: 'verified_fact',
        sourceUrl: res.finalUrl,
        documentRef: res.finalUrl,
        excerpt: parsed.text.slice(0, 600),
        sourceType: 'live_web',
        sourceReliability: 75,
        extractionMethod: 'ssrf-safe-http-extractor',
      });
      harvestedIds.push(ev.id);
      fetchedSummaries.push({ url: res.finalUrl, status: res.status, title: parsed.title, ok: true });
    } else {
      fetchedSummaries.push({ url, status: res.status, title: '', ok: false, error: res.error });
    }
  }

  if (urls.length === 0 && ctx.run.inputRefs.enableLiveDiscovery === true) {
    toolCalls += 1;
    const q = encodeURIComponent(ctx.run.objective.slice(0, 80));
    const hn = await safeFetchExternal(
      `https://hn.algolia.com/api/v1/search?query=${q}&hitsPerPage=3`,
      { timeoutMs: 7000 }
    );
    if (hn.ok) {
      try {
        const data = JSON.parse(hn.body) as {
          hits?: Array<{ title?: string; url?: string; objectID?: string; created_at?: string }>;
        };
        for (const hit of (data.hits ?? []).slice(0, 3)) {
          if (!hit.title) continue;
          const link = hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`;
          const ev = await ctx.recordEvidence({
            claim: `Public HN discussion: ${hit.title}`,
            classification: 'reported_claim',
            sourceUrl: link,
            documentRef: `hn:${hit.objectID}`,
            excerpt: `${hit.title} (${hit.created_at || 'undated'})`,
            sourceType: 'hn_api',
            sourceReliability: 55,
            extractionMethod: 'hn-algolia-search',
          });
          harvestedIds.push(ev.id);
          fetchedSummaries.push({ url: link, status: 200, title: hit.title, ok: true });
        }
      } catch {
        fetchedSummaries.push({ url: 'hn.algolia.com', status: hn.status, title: '', ok: false, error: 'Invalid JSON' });
      }
    }
  }

  const allEvidenceIds = [
    ...new Set([
      ...((prior.matchedEvidenceIds as string[] | undefined) ?? []),
      ...harvestedIds,
    ]),
  ];

  return {
    status: 'completed',
    summary:
      harvestedIds.length > 0
        ? `Collected ${harvestedIds.length} new source-backed evidence item(s) across ${toolCalls} external check(s).`
        : toolCalls > 0
          ? `Executed ${toolCalls} external check(s); no new extractable claims returned (${fetchedSummaries.map((f) => f.error).filter(Boolean).join('; ') || 'none'}).`
          : `No external URLs configured for this run; relying on ${allEvidenceIds.length} scoped evidence record(s).`,
    output: {
      priorMemoryCount: ((prior.matchedMemoryIds as string[] | undefined) ?? []).length,
      harvestedEvidenceIds: harvestedIds,
      allEvidenceIds,
      fetchedSummaries,
    },
    evidenceIds: allEvidenceIds,
    claimsProduced: Math.max(harvestedIds.length, allEvidenceIds.length > 0 ? 1 : 0),
    claimsSupported: Math.max(harvestedIds.length, allEvidenceIds.length > 0 ? 1 : 0),
    toolCallsExecuted: Math.max(1, toolCalls),
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

async function auditAndContradictionHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const upstreamIds = new Set<string>();
  for (const dep of Object.values(ctx.dependencyOutputs)) {
    for (const id of ((dep.allEvidenceIds as string[] | undefined) ?? [])) upstreamIds.add(id);
    for (const id of ((dep.matchedEvidenceIds as string[] | undefined) ?? [])) upstreamIds.add(id);
  }
  const relevantEvidence = ctx.scopedEvidence.filter((e) => upstreamIds.has(e.id));
  const contradictions = relevantEvidence.filter((e) => e.contradictsEvidenceIds.length > 0);
  const lowReliability = relevantEvidence.filter((e) => e.sourceReliability < 50);
  const unknowns: string[] = [];
  if (relevantEvidence.length === 0) {
    unknowns.push('Zero verified or primary evidence records available — conclusions remain unverified.');
  }

  return {
    status: 'completed',
    summary: `Audited ${relevantEvidence.length} evidence item(s): ${contradictions.length} contradiction(s), ${lowReliability.length} low-reliability source(s).`,
    output: {
      auditedEvidenceIds: relevantEvidence.map((e) => e.id),
      contradictionIds: contradictions.map((e) => e.id),
      lowReliabilityIds: lowReliability.map((e) => e.id),
      unresolvedUnknowns: unknowns,
    },
    evidenceIds: relevantEvidence.map((e) => e.id),
    claimsProduced: 1,
    claimsSupported: relevantEvidence.length > 0 ? 1 : 0,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

async function synthesisHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const upstreamOutputs = Object.values(ctx.dependencyOutputs);
  const allEvIds = new Set<string>();
  for (const out of upstreamOutputs) {
    for (const key of ['auditedEvidenceIds', 'allEvidenceIds', 'matchedEvidenceIds']) {
      const arr = out[key];
      if (Array.isArray(arr)) {
        for (const id of arr) if (typeof id === 'string') allEvIds.add(id);
      }
    }
  }
  const groundedEvidence = ctx.scopedEvidence.filter((e) => allEvIds.has(e.id));

  let synthesizedNarrative = '';
  let telemetry: StepTelemetry = {
    source: 'deterministic_local',
    tokensInput: null,
    tokensOutput: null,
    costUsd: null,
    claimsProduced: 1,
    claimsSupported: groundedEvidence.length > 0 ? 1 : 0,
    toolCallsExecuted: 1,
  };

  if (isOpenRouterConfigured() && ctx.run.inputRefs.disableLiveLlm !== true) {
    const contextLines = groundedEvidence
      .slice(0, 8)
      .map((e) => `[${e.id}] (${e.classification}) ${e.claim}`)
      .join('\n');
    const call = await callGoogleViaOpenRouter({
      model: VERIFIED_GOOGLE_MODELS.default,
      systemPrompt:
        'Synthesize only from the cited evidence below. Cite IDs like [ev_...]. If evidence is empty, state explicitly that evidence is insufficient and do not invent facts.',
      userPrompt: `Objective: ${ctx.run.objective}\n\nEvidence:\n${contextLines || 'NONE'}`,
      maxTokens: 320,
      temperature: 0.1,
      timeoutMs: 10_000,
    });
    if (call.ok && call.text) {
      synthesizedNarrative = call.text;
      telemetry = {
        source: call.usage ? 'provider_reported' : 'unavailable',
        modelUsed: call.modelUsed,
        tokensInput: call.usage?.promptTokens ?? null,
        tokensOutput: call.usage?.completionTokens ?? null,
        costUsd: null,
        claimsProduced: 1,
        claimsSupported: groundedEvidence.length > 0 ? 1 : 0,
        toolCallsExecuted: 1,
      };
    }
  }

  if (!synthesizedNarrative) {
    synthesizedNarrative =
      groundedEvidence.length > 0
        ? `Synthesized objective "${ctx.run.objective}" from ${groundedEvidence.length} scoped evidence record(s): ${groundedEvidence
            .slice(0, 3)
            .map((e) => `[${e.id}] ${e.claim}`)
            .join(' | ')}.`
        : `Objective "${ctx.run.objective}" has zero supporting evidence records in this workspace. Upload primary documents or configure public research URLs before drawing conclusions.`;
  }

  const mem = await ctx.recordMemory({
    layer: 'episodic',
    title: `Workflow Output: ${ctx.run.workflowType}`,
    content: synthesizedNarrative,
    tags: [ctx.run.loopType, ctx.run.workflowType],
    sourceRef: `run:${ctx.run.id}`,
  });

  return {
    status: 'completed',
    summary: synthesizedNarrative.slice(0, 220),
    output: {
      synthesis: synthesizedNarrative,
      memoryRecordId: mem.id,
      groundedEvidenceIds: groundedEvidence.map((e) => e.id),
      evidenceSufficient: groundedEvidence.length > 0,
    },
    evidenceIds: groundedEvidence.map((e) => e.id),
    claimsProduced: 1,
    claimsSupported: groundedEvidence.length > 0 ? 1 : 0,
    toolCallsExecuted: 1,
    telemetry,
  };
}

async function adversarialChallengeHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const baseline = ctx.dependencyOutputs['stp_1'] ?? {};
  const evidenceIds = (baseline.matchedEvidenceIds as string[] | undefined) ?? [];
  const objections: string[] = [];
  if (evidenceIds.length === 0) {
    objections.push('Zero verified primary evidence supports the baseline claim; risk of unsupported assumption.');
  }
  if (evidenceIds.length < 2) {
    objections.push('Single-source or missing corroboration; requires independent secondary or filing check.');
  }
  objections.push(
    `Pre-mortem test for "${ctx.run.objective}": verify falsification criteria and counterfactual downside before advancing.`
  );

  return {
    status: 'completed',
    summary: `Generated ${objections.length} adversarial challenge(s) against upstream findings.`,
    output: {
      objections,
      requiresAdditionalEvidence: evidenceIds.length < 2,
      reviewedEvidenceIds: evidenceIds,
    },
    evidenceIds,
    claimsProduced: objections.length,
    claimsSupported: evidenceIds.length > 0 ? Math.min(objections.length, evidenceIds.length) : 0,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

async function policyAndExecutionHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  if (ctx.run.approvalRequired && !ctx.run.approvedBy) {
    return {
      status: 'blocked',
      summary: 'Blocked: explicit human approval signature is missing.',
      output: { approved: false },
      error: 'APPROVAL_REQUIRED',
      claimsProduced: 0,
      claimsSupported: 0,
      toolCallsExecuted: 0,
    };
  }
  return {
    status: 'completed',
    summary: `Verified authorisation (${ctx.run.approvedBy || 'policy-permitted'}) and recorded execution output.`,
    output: {
      executedAt: new Date().toISOString(),
      approvedBy: ctx.run.approvedBy ?? null,
      upstreamKeys: Object.keys(ctx.dependencyOutputs),
    },
    evidenceIds: ctx.run.evidenceIds,
    claimsProduced: 1,
    claimsSupported: ctx.run.evidenceIds.length > 0 ? 1 : 0,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

export function registerDefaultStepHandlers(): void {
  registerStepHandler('core.retrieve_context', retrieveContextHandler);
  registerStepHandler('core.external_research', externalResearchHandler);
  registerStepHandler('core.audit_evidence', auditAndContradictionHandler);
  registerStepHandler('core.synthesize', synthesisHandler);
  registerStepHandler('core.adversarial_challenge', adversarialChallengeHandler);
  registerStepHandler('core.policy_execute', policyAndExecutionHandler);
}

registerDefaultStepHandlers();

const DEFAULT_BUDGET: RunBudget = {
  maxIterations: 6,
  maxElapsedMs: 60_000,
  maxToolCalls: 20,
};

export interface CustomStepSpec {
  stepId?: string;
  handlerKey: string;
  agentId?: string;
  name: string;
  dependsOn?: string[];
  input?: Record<string, unknown>;
}

function buildLoopPlan(
  loopType: LoopType,
  customSteps?: CustomStepSpec[]
): Array<{ stepId: string; handlerKey: string; agentId: string; name: string; dependsOn: string[]; input: Record<string, unknown> }> {
  const agents = APP_PLATFORM_CONFIG.agents;
  const pick = (idx: number) => agents[idx % agents.length]?.id ?? 'supervisor';

  if (customSteps && customSteps.length > 0) {
    return customSteps.map((s, idx) => ({
      stepId: s.stepId || `stp_${idx + 1}`,
      handlerKey: s.handlerKey,
      agentId: s.agentId || pick(idx),
      name: s.name,
      dependsOn: s.dependsOn ?? (idx === 0 ? [] : [customSteps[idx - 1].stepId || `stp_${idx}`]),
      input: s.input ?? {},
    }));
  }

  switch (loopType) {
    case 'A_research':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Retrieve Scoped Org Context', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.external_research', agentId: pick(1), name: 'Execute Source Harvest', dependsOn: ['stp_1'], input: {} },
        { stepId: 'stp_3', handlerKey: 'core.audit_evidence', agentId: pick(2), name: 'Audit Contradictions & Reliability', dependsOn: ['stp_2'], input: {} },
        { stepId: 'stp_4', handlerKey: 'core.synthesize', agentId: pick(3), name: 'Synthesise Validated Findings', dependsOn: ['stp_3'], input: {} },
      ];
    case 'B_adversarial':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Load Baseline Claims & Evidence', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.adversarial_challenge', agentId: pick(1), name: 'Red-Team Adversarial Challenge', dependsOn: ['stp_1'], input: {} },
        { stepId: 'stp_3', handlerKey: 'core.synthesize', agentId: pick(2), name: 'Reconcile & Revise Verdict', dependsOn: ['stp_2'], input: {} },
      ];
    case 'C_decision':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Retrieve Decision Context', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.adversarial_challenge', agentId: pick(1), name: 'Downside & Counterfactual Audit', dependsOn: ['stp_1'], input: {} },
        { stepId: 'stp_3', handlerKey: 'core.policy_execute', agentId: pick(2), name: 'Human-Gated Decision Commit', dependsOn: ['stp_2'], input: {} },
      ];
    case 'D_execution':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Verify Policy & Preconditions', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.policy_execute', agentId: pick(1), name: 'Execute Authorised Action', dependsOn: ['stp_1'], input: {} },
      ];
    case 'E_outcome_learning':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Inspect Historical Outcomes', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.synthesize', agentId: pick(1), name: 'Draft Reviewable Learning Proposal', dependsOn: ['stp_1'], input: {} },
      ];
    case 'F_monitoring':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Load Prior Monitor Baseline', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.external_research', agentId: pick(1), name: 'Verify External Source Delta', dependsOn: ['stp_1'], input: {} },
        { stepId: 'stp_3', handlerKey: 'core.audit_evidence', agentId: pick(2), name: 'Assess Materiality & Record Evidence', dependsOn: ['stp_2'], input: {} },
      ];
    case 'G_self_eval':
      return [
        { stepId: 'stp_1', handlerKey: 'core.retrieve_context', agentId: pick(0), name: 'Gather Run Claims & Evidence', dependsOn: [], input: {} },
        { stepId: 'stp_2', handlerKey: 'core.audit_evidence', agentId: pick(1), name: 'Verify Grounding & Uncertainty', dependsOn: ['stp_1'], input: {} },
      ];
  }
}

export async function listControlPlaneRuns(
  principal: RequestPrincipal,
  filters?: { state?: AgentRunRecord['state']; loopType?: LoopType; limit?: number }
): Promise<{
  runs: AgentRunRecord[];
  agents: AgentCapabilityDef[];
  registeredHandlers: string[];
  summary: {
    total: number;
    running: number;
    awaitingApproval: number;
    paused: number;
    blocked: number;
    completed: number;
    deadLetter: number;
  };
}> {
  const state = await loadPlatformState();
  const accessible = state.runs.filter((r) => canPrincipalAccessRecord(principal, r));

  const summary = {
    total: accessible.length,
    running: accessible.filter((r) => r.state === 'running' || r.state === 'queued').length,
    awaitingApproval: accessible.filter((r) => r.state === 'awaiting_approval').length,
    paused: accessible.filter((r) => r.state === 'paused').length,
    blocked: accessible.filter((r) => r.state === 'blocked').length,
    completed: accessible.filter((r) => r.state === 'completed').length,
    deadLetter: accessible.filter((r) => r.state === 'dead_letter' || r.state === 'failed').length,
  };

  let filtered = accessible;
  if (filters?.state) filtered = filtered.filter((r) => r.state === filters.state);
  if (filters?.loopType) filtered = filtered.filter((r) => r.loopType === filters.loopType);

  return {
    runs: filtered.slice(0, filters?.limit ?? 40),
    agents: getAgentRegistry(),
    registeredHandlers: listRegisteredStepHandlers(),
    summary,
  };
}

export async function createControlPlaneRun(
  principal: RequestPrincipal,
  input: {
    workflowType: string;
    loopType: LoopType;
    trigger?: RunTrigger;
    objective: string;
    entityId?: string;
    restrictedRoomId?: string;
    idempotencyKey?: string;
    approvalRequired?: boolean;
    approvalReason?: string;
    inputRefs?: Record<string, unknown>;
    budget?: Partial<RunBudget>;
    customSteps?: CustomStepSpec[];
    queueOnly?: boolean;
  }
): Promise<{ run: AgentRunRecord; deduplicated: boolean }> {
  if (!input.objective.trim()) throw new Error('Run objective is required.');

  const budget: RunBudget = {
    maxIterations: Math.max(1, Math.min(12, input.budget?.maxIterations ?? DEFAULT_BUDGET.maxIterations)),
    maxElapsedMs: Math.max(1000, Math.min(180_000, input.budget?.maxElapsedMs ?? DEFAULT_BUDGET.maxElapsedMs)),
    maxToolCalls: Math.max(1, Math.min(40, input.budget?.maxToolCalls ?? DEFAULT_BUDGET.maxToolCalls)),
  };

  const created = await mutatePlatformState((state) => {
    if (input.idempotencyKey) {
      const existing = state.runs.find(
        (r) => r.orgId === principal.orgId && r.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        return { run: structuredClone(existing), deduplicated: true };
      }
    }

    const activeCount = state.runs.filter(
      (r) => r.orgId === principal.orgId && r.state === 'running'
    ).length;
    if (activeCount >= MAX_CONCURRENT_RUNS_PER_ORG) {
      throw new Error(
        `CONCURRENCY_LIMIT: Organisation already has ${activeCount} running workflow(s) (max ${MAX_CONCURRENT_RUNS_PER_ORG}).`
      );
    }

    const now = new Date().toISOString();
    const plan = buildLoopPlan(input.loopType, input.customSteps);
    const boundedSteps: WorkflowStepRecord[] = plan
      .slice(0, budget.maxIterations)
      .map((step, i) => ({
        stepId: step.stepId,
        handlerKey: step.handlerKey,
        agentId: step.agentId,
        name: step.name,
        status: 'pending',
        iteration: i + 1,
        dependsOn: step.dependsOn,
        input: step.input,
        durationMs: 0,
        summary: '',
        evidenceIds: [],
        telemetry: {
          source: 'deterministic_local',
          tokensInput: null,
          tokensOutput: null,
          costUsd: null,
          claimsProduced: 0,
          claimsSupported: 0,
          toolCallsExecuted: 0,
        },
      }));

    const requiresApproval =
      input.approvalRequired ??
      (input.loopType === 'C_decision' || input.loopType === 'D_execution');

    const run: AgentRunRecord = {
      id: `run_${crypto.randomBytes(5).toString('hex')}`,
      orgId: principal.orgId,
      workflowType: input.workflowType.trim() || `${input.loopType}_workflow`,
      loopType: input.loopType,
      trigger: input.trigger ?? 'manual',
      objective: input.objective.trim(),
      entityId: input.entityId,
      restrictedRoomId: input.restrictedRoomId,
      state: 'queued',
      idempotencyKey: input.idempotencyKey,
      workflowVersion: 'ascension-3.0',
      modelVersion: isOpenRouterConfigured() ? VERIFIED_GOOGLE_MODELS.default : 'deterministic-runtime-v3',
      promptVersion: 'v3.0',
      inputRefs: input.inputRefs ?? {},
      steps: boundedSteps,
      evidenceIds: [],
      outputs: {},
      validation: {
        passed: false,
        materialClaimsCount: 0,
        supportedClaimsCount: 0,
        unsupportedClaimsCount: 0,
        evidenceCoveragePct: 0,
        notes: [],
      },
      budget,
      resourceUsage: {
        iterationsUsed: 0,
        toolCallsUsed: 0,
        elapsedMs: 0,
        telemetrySource: 'deterministic_local',
        tokensInput: null,
        tokensOutput: null,
        costUsd: null,
        tokensEstimated: null,
        costEstimatedUsd: null,
      },
      approvalRequired: requiresApproval,
      approvalReason:
        input.approvalReason ??
        (requiresApproval
          ? 'Human approval required before external execution or capital/policy decision.'
          : undefined),
      retryCount: 0,
      maxRetries: 2,
      errorHistory: [],
      followUpConditions: ['Re-run on material external source delta or explicit user feedback.'],
      leaseOwner: null,
      leaseExpiresAt: null,
      checkpointStepIndex: 0,
      createdBy: principal.userId,
      createdAt: now,
      updatedAt: now,
    };

    state.runs.unshift(run);
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'control_plane.run_created',
      resourceType: 'agent_run',
      resourceId: run.id,
      details: {
        loopType: run.loopType,
        workflowType: run.workflowType,
        trigger: run.trigger,
        stepHandlers: run.steps.map((s) => s.handlerKey),
      },
    });

    return { run: structuredClone(run), deduplicated: false };
  });

  if (!created.deduplicated && !input.queueOnly) {
    const executed = await executeRunWithLease(created.run.id, `inline_${process.pid}`);
    if (executed) return { run: structuredClone(executed), deduplicated: false };
  }

  return created;
}

export async function executeRunWithLease(
  runId: string,
  workerId = `worker_${process.pid}_${crypto.randomBytes(3).toString('hex')}`,
  options?: { maxStepsPerTick?: number }
): Promise<AgentRunRecord | null> {
  const startWall = performance.now();
  const leaseExpiry = new Date(Date.now() + DEFAULT_LEASE_MS).toISOString();

  const acquired = await mutatePlatformState((state) => {
    const run = state.runs.find((r) => r.id === runId);
    if (!run) return null;
    if (
      run.state === 'cancelled' ||
      run.state === 'paused' ||
      run.state === 'completed' ||
      run.state === 'dead_letter' ||
      run.state === 'failed'
    ) {
      return { run: structuredClone(run), leased: false };
    }
    const nowMs = Date.now();
    const existingLeaseActive =
      run.leaseOwner &&
      run.leaseOwner !== workerId &&
      run.leaseExpiresAt &&
      new Date(run.leaseExpiresAt).getTime() > nowMs;
    if (existingLeaseActive) {
      return { run: structuredClone(run), leased: false };
    }

    run.state = 'running';
    run.leaseOwner = workerId;
    run.leaseExpiresAt = leaseExpiry;
    run.updatedAt = new Date().toISOString();
    return { run: structuredClone(run), leased: true };
  });

  if (!acquired) return null;
  if (!acquired.leased) return acquired.run;

  let stepsExecutedThisTick = 0;
  const maxSteps = options?.maxStepsPerTick ?? 100;

  while (stepsExecutedThisTick < maxSteps) {
    const state = await loadPlatformState();
    const run = state.runs.find((r) => r.id === runId);
    if (!run || run.state !== 'running') return run ? structuredClone(run) : null;

    const nextIdx = run.steps.findIndex((s) => s.status === 'pending' || s.status === 'running');
    if (nextIdx === -1) break;

    const step = run.steps[nextIdx];

    if (
      run.resourceUsage.iterationsUsed >= run.budget.maxIterations ||
      run.resourceUsage.toolCallsUsed >= run.budget.maxToolCalls ||
      performance.now() - startWall > run.budget.maxElapsedMs
    ) {
      await mutatePlatformState((st) => {
        const r = st.runs.find((x) => x.id === runId);
        if (!r) return;
        for (const s of r.steps) {
          if (s.status === 'pending') s.status = 'skipped';
        }
        r.validation.notes.push('Terminated cleanly at configured execution budget bound.');
        r.state = 'completed';
        r.leaseOwner = null;
        r.leaseExpiresAt = null;
        r.updatedAt = new Date().toISOString();
      });
      break;
    }

    if (run.approvalRequired && !run.approvedBy && nextIdx === run.steps.length - 1) {
      const gated = await mutatePlatformState((st) => {
        const r = st.runs.find((x) => x.id === runId);
        if (!r) return null;
        r.steps[nextIdx].status = 'awaiting_approval';
        r.state = 'awaiting_approval';
        r.checkpointStepIndex = nextIdx;
        r.leaseOwner = null;
        r.leaseExpiresAt = null;
        r.updatedAt = new Date().toISOString();
        return structuredClone(r);
      });
      return gated;
    }

    const dependencyOutputs: Record<string, Record<string, unknown>> = {};
    let missingDep: string | null = null;
    for (const depId of step.dependsOn) {
      const depStep = run.steps.find((s) => s.stepId === depId);
      if (!depStep || depStep.status !== 'completed') {
        missingDep = depId;
        break;
      }
      dependencyOutputs[depId] = depStep.output ?? {};
    }

    if (missingDep) {
      const blocked = await mutatePlatformState((st) => {
        const r = st.runs.find((x) => x.id === runId);
        if (!r) return null;
        const target = r.steps[nextIdx];
        target.status = 'blocked';
        target.error = `BLOCKED: Upstream dependency step "${missingDep}" has not completed.`;
        r.state = 'blocked';
        r.errorHistory.push({
          timestamp: new Date().toISOString(),
          message: target.error,
          stepId: target.stepId,
        });
        r.leaseOwner = null;
        r.leaseExpiresAt = null;
        r.updatedAt = new Date().toISOString();
        return structuredClone(r);
      });
      return blocked;
    }

    const handler = stepHandlerRegistry.get(step.handlerKey);
    if (!handler) {
      const failed = await mutatePlatformState((st) => {
        const r = st.runs.find((x) => x.id === runId);
        if (!r) return null;
        const target = r.steps[nextIdx];
        target.status = 'failed';
        target.error = `HANDLER_NOT_REGISTERED: No executable handler registered for "${target.handlerKey}".`;
        r.retryCount += 1;
        r.errorHistory.push({
          timestamp: new Date().toISOString(),
          message: target.error,
          stepId: target.stepId,
        });
        r.state = r.retryCount >= r.maxRetries ? 'dead_letter' : 'failed';
        r.leaseOwner = null;
        r.leaseExpiresAt = null;
        r.updatedAt = new Date().toISOString();
        return structuredClone(r);
      });
      return failed;
    }

    const stepStartedAt = new Date().toISOString();
    const stepT0 = performance.now();
    await mutatePlatformState((st) => {
      const r = st.runs.find((x) => x.id === runId);
      if (!r) return;
      r.steps[nextIdx].status = 'running';
      r.steps[nextIdx].startedAt = stepStartedAt;
      r.leaseExpiresAt = new Date(Date.now() + DEFAULT_LEASE_MS).toISOString();
      r.updatedAt = stepStartedAt;
    });

    const principalScope = {
      orgId: run.orgId,
      role: 'analyst' as const,
      restrictedRoomIds: run.restrictedRoomId ? [run.restrictedRoomId] : [],
    };
    const scopedMemories = state.memories.filter((m) => canPrincipalAccessRecord(principalScope, m));
    const scopedEvidence = state.evidence.filter((e) => canPrincipalAccessRecord(principalScope, e));

    const newlyRecordedEvidenceIds: string[] = [];

    const ctx: StepExecutionContext = {
      run: structuredClone(run),
      step: structuredClone(step),
      dependencyOutputs,
      scopedMemories,
      scopedEvidence,
      async recordEvidence(evInput) {
        const now = new Date().toISOString();
        const contentHash = crypto
          .createHash('sha256')
          .update(`${evInput.claim}|${evInput.documentRef}|${evInput.excerpt.slice(0, 200)}`)
          .digest('hex')
          .slice(0, 16);
        const rec: EvidenceRecord = {
          id: `ev_${crypto.randomBytes(5).toString('hex')}`,
          orgId: run.orgId,
          entityId: run.entityId,
          restrictedRoomId: run.restrictedRoomId,
          claim: evInput.claim,
          classification: evInput.classification,
          sourceUrl: evInput.sourceUrl,
          documentRef: evInput.documentRef,
          excerpt: evInput.excerpt,
          sourceType: evInput.sourceType,
          sourceReliability: evInput.sourceReliability,
          extractionMethod: evInput.extractionMethod,
          evidenceVersion: 1,
          retrievedAt: now,
          citedEvidenceIds: [],
          contradictsEvidenceIds: [],
          reviewStatus: 'unreviewed',
          contentHash,
        };
        await mutatePlatformState((st) => {
          st.evidence.unshift(rec);
        });
        newlyRecordedEvidenceIds.push(rec.id);
        scopedEvidence.unshift(rec);
        return rec;
      },
      async recordMemory(memInput) {
        const rec: MemoryRecord = {
          id: `mem_${crypto.randomBytes(5).toString('hex')}`,
          orgId: run.orgId,
          layer: memInput.layer,
          entityId: run.entityId,
          restrictedRoomId: run.restrictedRoomId,
          title: memInput.title,
          content: memInput.content,
          tags: memInput.tags,
          sourceRef: memInput.sourceRef,
          immutableOriginal: true,
          createdBy: `agent:${step.agentId}`,
          createdAt: new Date().toISOString(),
        };
        await mutatePlatformState((st) => {
          st.memories.unshift(rec);
        });
        scopedMemories.unshift(rec);
        return rec;
      },
    };

    let result: StepExecutionResult;
    try {
      result = await handler(ctx);
    } catch (err) {
      result = {
        status: 'failed',
        summary: `Handler "${step.handlerKey}" threw an error.`,
        output: {},
        error: err instanceof Error ? err.message : 'Unknown handler execution error',
        claimsProduced: 0,
        claimsSupported: 0,
        toolCallsExecuted: 1,
      };
    }

    const durationMs = Math.max(0, Math.round(performance.now() - stepT0));
    const completedAt = new Date().toISOString();

    const afterStep = await mutatePlatformState((st) => {
      const r = st.runs.find((x) => x.id === runId);
      if (!r) return null;
      const target = r.steps[nextIdx];
      target.status = result.status;
      target.completedAt = completedAt;
      target.durationMs = durationMs;
      target.summary = result.summary;
      target.output = result.output;
      target.evidenceIds = [...new Set([...(result.evidenceIds ?? []), ...newlyRecordedEvidenceIds])];
      target.error = result.error;
      target.telemetry = {
        source: result.telemetry?.source ?? 'deterministic_local',
        modelUsed: result.telemetry?.modelUsed,
        tokensInput: result.telemetry?.tokensInput ?? null,
        tokensOutput: result.telemetry?.tokensOutput ?? null,
        costUsd: result.telemetry?.costUsd ?? null,
        claimsProduced: result.claimsProduced ?? 0,
        claimsSupported: result.claimsSupported ?? 0,
        toolCallsExecuted: result.toolCallsExecuted ?? 1,
      };

      r.evidenceIds = [...new Set([...r.evidenceIds, ...target.evidenceIds])];
      r.resourceUsage.iterationsUsed += 1;
      r.resourceUsage.toolCallsUsed += target.telemetry.toolCallsExecuted;
      r.resourceUsage.elapsedMs += durationMs;

      if (target.telemetry.tokensInput !== null) {
        r.resourceUsage.tokensInput = (r.resourceUsage.tokensInput ?? 0) + target.telemetry.tokensInput;
        r.resourceUsage.telemetrySource = 'provider_reported';
      }
      if (target.telemetry.tokensOutput !== null) {
        r.resourceUsage.tokensOutput = (r.resourceUsage.tokensOutput ?? 0) + target.telemetry.tokensOutput;
      }
      if (target.telemetry.costUsd !== null) {
        r.resourceUsage.costUsd = Number(((r.resourceUsage.costUsd ?? 0) + target.telemetry.costUsd).toFixed(6));
      }

      if (result.status === 'failed' || result.status === 'blocked') {
        r.retryCount += result.status === 'failed' ? 1 : 0;
        r.errorHistory.push({
          timestamp: completedAt,
          message: result.error || result.summary,
          stepId: target.stepId,
        });
        r.state =
          result.status === 'blocked'
            ? 'blocked'
            : r.retryCount >= r.maxRetries
              ? 'dead_letter'
              : 'failed';
        r.leaseOwner = null;
        r.leaseExpiresAt = null;
        r.updatedAt = completedAt;
        return structuredClone(r);
      }

      r.checkpointStepIndex = nextIdx + 1;
      r.updatedAt = completedAt;
      return structuredClone(r);
    });

    if (!afterStep || afterStep.state !== 'running') {
      return afterStep;
    }

    stepsExecutedThisTick += 1;
  }

  return mutatePlatformState((st) => {
    const r = st.runs.find((x) => x.id === runId);
    if (!r) return null;
    const allDone = r.steps.every((s) => s.status === 'completed' || s.status === 'skipped');
    if (allDone && r.state === 'running') {
      const materialClaims = r.steps.reduce((acc, s) => acc + (s.telemetry.claimsProduced || 0), 0);
      const supportedClaims = r.steps.reduce((acc, s) => acc + (s.telemetry.claimsSupported || 0), 0);
      const unsupportedClaims = Math.max(0, materialClaims - supportedClaims);
      const coveragePct =
        r.evidenceIds.length === 0 || materialClaims === 0
          ? 0
          : Math.round((supportedClaims / materialClaims) * 100);

      const finalOutputs: Record<string, unknown> = {
        stepOutputs: Object.fromEntries(r.steps.map((s) => [s.stepId, s.output ?? {}])),
        linkedEvidenceIds: r.evidenceIds,
        terminationReason: 'all_steps_verified_within_budget',
      };
      const lastCompleted = [...r.steps].reverse().find((s) => s.status === 'completed');
      if (lastCompleted) {
        finalOutputs.summary = lastCompleted.summary;
      }

      r.state = 'completed';
      r.outputs = finalOutputs;
      r.validation = {
        passed: unsupportedClaims === 0 && (materialClaims === 0 || r.evidenceIds.length > 0),
        materialClaimsCount: materialClaims,
        supportedClaimsCount: supportedClaims,
        unsupportedClaimsCount: unsupportedClaims,
        evidenceCoveragePct: coveragePct,
        notes: [
          `Executed ${r.resourceUsage.iterationsUsed}/${r.steps.length} real registered step handler(s) in ${r.resourceUsage.elapsedMs}ms.`,
          r.evidenceIds.length > 0
            ? `${supportedClaims}/${materialClaims} material claim(s) grounded across ${r.evidenceIds.length} evidence record(s).`
            : 'No supporting evidence records exist yet (0% evidence coverage).',
        ],
      };
      r.leaseOwner = null;
      r.leaseExpiresAt = null;
      r.updatedAt = new Date().toISOString();
    } else if (r.state === 'running') {
      r.leaseOwner = null;
      r.leaseExpiresAt = null;
      r.updatedAt = new Date().toISOString();
    }
    return structuredClone(r);
  });
}

export async function claimAndExecutePendingRuns(
  workerId = `worker_${process.pid}`,
  maxRuns = 5
): Promise<{ claimedRunIds: string[]; completedRunIds: string[]; failedRunIds: string[] }> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const candidates = await db.query<{ id: string }>(
    `SELECT id FROM agent_runs
     WHERE state = 'queued'
        OR (state = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < $1)
     ORDER BY created_at ASC
     LIMIT $2`,
    [nowIso, maxRuns]
  );

  const claimedRunIds: string[] = [];
  const completedRunIds: string[] = [];
  const failedRunIds: string[] = [];

  for (const row of candidates.rows) {
    const id = String(row.id);
    claimedRunIds.push(id);
    const finalRun = await executeRunWithLease(id, workerId);
    if (finalRun?.state === 'completed') completedRunIds.push(id);
    else if (finalRun && (finalRun.state === 'failed' || finalRun.state === 'dead_letter' || finalRun.state === 'blocked')) {
      failedRunIds.push(id);
    }
  }

  return { claimedRunIds, completedRunIds, failedRunIds };
}

export async function controlRunLifecycle(
  principal: RequestPrincipal,
  runId: string,
  action: 'pause' | 'resume' | 'cancel' | 'approve' | 'reject' | 'retry_dlq',
  note?: string
): Promise<AgentRunRecord> {
  if ((action === 'approve' || action === 'reject') && !hasRoleAtLeast(principal.role, 'partner')) {
    throw new Error('FORBIDDEN: Only Partner or Admin roles may approve or reject gated runs.');
  }

  let shouldAdvance = false;
  const updated = await mutatePlatformState((state) => {
    const run = state.runs.find((r) => r.id === runId && canPrincipalAccessRecord(principal, r));
    if (!run) throw new Error('Run not found or access denied.');

    const now = new Date().toISOString();
    switch (action) {
      case 'pause':
        if (run.state === 'completed' || run.state === 'cancelled') {
          throw new Error(`Cannot pause run in state ${run.state}.`);
        }
        run.state = 'paused';
        run.leaseOwner = null;
        run.leaseExpiresAt = null;
        break;
      case 'resume':
        if (run.state !== 'paused' && run.state !== 'queued' && run.state !== 'blocked') {
          throw new Error(`Cannot resume run in state ${run.state}.`);
        }
        for (const s of run.steps) {
          if (s.status === 'blocked') {
            s.status = 'pending';
            s.error = undefined;
          }
        }
        run.state = 'queued';
        shouldAdvance = true;
        break;
      case 'cancel':
        run.state = 'cancelled';
        run.leaseOwner = null;
        run.leaseExpiresAt = null;
        if (note) run.validation.notes.push(`Cancelled: ${note}`);
        break;
      case 'approve':
        if (run.state !== 'awaiting_approval') {
          throw new Error(`Run is not awaiting approval (current state: ${run.state}).`);
        }
        run.approvedBy = principal.email;
        run.approvedAt = now;
        for (const s of run.steps) {
          if (s.status === 'awaiting_approval') s.status = 'pending';
        }
        run.state = 'queued';
        if (note) run.validation.notes.push(`Approved by ${principal.email}: ${note}`);
        shouldAdvance = true;
        break;
      case 'reject':
        if (run.state !== 'awaiting_approval') {
          throw new Error(`Run is not awaiting approval (current state: ${run.state}).`);
        }
        run.state = 'cancelled';
        run.validation.notes.push(`Rejected by ${principal.email}${note ? `: ${note}` : ''}`);
        break;
      case 'retry_dlq':
        if (run.state !== 'dead_letter' && run.state !== 'failed' && run.state !== 'blocked') {
          throw new Error('Run is not in dead_letter/failed/blocked state.');
        }
        for (const s of run.steps) {
          if (s.status === 'failed' || s.status === 'blocked') {
            s.status = 'pending';
            s.error = undefined;
          }
        }
        run.state = 'queued';
        shouldAdvance = true;
        break;
    }

    run.updatedAt = now;
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: `control_plane.run_${action}`,
      resourceType: 'agent_run',
      resourceId: run.id,
      details: { action, note: note ?? '' },
    });
    return structuredClone(run);
  });

  if (shouldAdvance) {
    const advanced = await executeRunWithLease(runId, `lifecycle_${process.pid}`);
    if (advanced) return structuredClone(advanced);
  }
  return updated;
}
