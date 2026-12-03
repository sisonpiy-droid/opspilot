// OpsPilot V3 — Real Executable Control-Plane Handlers
// Registers 5 real domain handlers in `src/lib/platform/controlPlane.ts`:
//   1. ops.ingest_and_guardrail
//   2. ops.cluster_root_causes
//   3. ops.evaluate_policy
//   4. ops.execute_or_shadow
//   5. ops.verify_recurrence
// Wires the full: Ingest -> Classify -> Context -> Cluster -> Root Cause -> Policy ->
// Recommend -> Approval -> Non-Financial Action -> Verify -> Monitor Recurrence loop.
// Strictly preserves verbatim customer text and NEVER executes real payments/refunds.

import {
  createControlPlaneRun,
  registerStepHandler,
  type StepExecutionContext,
  type StepExecutionResult,
} from '../platform/controlPlane';
import type { AgentRunRecord, RequestPrincipal } from '../platform/types';
import {
  executePermittedHelpdeskAction,
  isHelpdeskProvider,
  listLiveWorkspaceTickets,
  type HelpdeskProvider,
} from './helpdeskConnectors';
import {
  analyzeMultilingualTicket,
  buildMultilingualResponseDraft,
  type MultilingualTicketAnalysis,
} from './multilingual';
import {
  evaluateActionAgainstOrgPolicy,
  getOrgPolicyConfig,
  type OrgPolicyDocument,
} from './policyEngine';
import {
  classifyRootCauseSignature,
  clusterIncidentsForOrg,
  listPreventionState,
  type TicketClusterInput,
} from './preventionEngine';

export const OPS_V3_HANDLER_KEYS = [
  'ops.ingest_and_guardrail',
  'ops.cluster_root_causes',
  'ops.evaluate_policy',
  'ops.execute_or_shadow',
  'ops.verify_recurrence',
] as const;

interface RawLoopTicket {
  id: string;
  title: string;
  message: string;
  orderId?: string;
  paymentId?: string;
  customerEmail?: string;
  channel?: string;
  alreadyRefunded?: boolean;
  refundsLast30d?: number;
  errorCode?: string;
  ledgerStatus?: string;
  trackingStatus?: string;
  externalTicketId?: string;
}

function buildStepPrincipal(ctx: StepExecutionContext): RequestPrincipal {
  return {
    authenticated: true,
    authMode: 'scheduler-token',
    userId: ctx.run.createdBy || 'control-plane-worker',
    email: ctx.run.approvedBy || 'control-plane@opspilot.local',
    displayName: 'OpsPilot V3 Control Plane',
    orgId: ctx.run.orgId,
    orgName: ctx.run.orgId,
    orgSlug: ctx.run.orgId,
    role: 'partner',
    restrictedRoomIds: ctx.run.restrictedRoomId ? [ctx.run.restrictedRoomId] : [],
    availableOrgs: [],
  };
}

// ============================================================================
// HANDLER 1: ops.ingest_and_guardrail
// ============================================================================
async function ingestAndGuardrailHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const principal = buildStepPrincipal(ctx);
  const policy = await getOrgPolicyConfig(principal);

  const inputTickets = Array.isArray(ctx.run.inputRefs.tickets)
    ? (ctx.run.inputRefs.tickets as Array<Record<string, unknown>>)
    : [];

  let normalizedTickets: RawLoopTicket[] = [];
  if (inputTickets.length > 0) {
    normalizedTickets = inputTickets.map((t, idx) => ({
      id: String(t.id ?? t.ticketId ?? `run_tkt_${idx + 1}`),
      title: String(t.title ?? `Ticket #${idx + 1}`),
      message: String(t.message ?? t.originalTextVerbatim ?? ''),
      orderId: typeof t.orderId === 'string' ? t.orderId : undefined,
      paymentId: typeof t.paymentId === 'string' ? t.paymentId : undefined,
      customerEmail: typeof t.customerEmail === 'string' ? t.customerEmail : undefined,
      channel: typeof t.channel === 'string' ? t.channel : 'intercom',
      alreadyRefunded: Boolean(t.alreadyRefunded),
      refundsLast30d: typeof t.refundsLast30d === 'number' ? t.refundsLast30d : undefined,
      errorCode: typeof t.errorCode === 'string' ? t.errorCode : undefined,
      ledgerStatus: typeof t.ledgerStatus === 'string' ? t.ledgerStatus : undefined,
      trackingStatus: typeof t.trackingStatus === 'string' ? t.trackingStatus : undefined,
      externalTicketId: typeof t.externalTicketId === 'string' ? t.externalTicketId : undefined,
    }));
  } else {
    const liveTickets = await listLiveWorkspaceTickets(principal);
    normalizedTickets = liveTickets.map((lt) => ({
      id: lt.id,
      title: lt.title,
      message: lt.originalTextVerbatim,
      orderId: lt.orderId,
      paymentId: lt.paymentId,
      customerEmail: lt.customerEmail,
      channel: lt.channel,
      alreadyRefunded: lt.alreadyRefunded,
      refundsLast30d: lt.refundsLast30d,
      errorCode: lt.errorCode,
      ledgerStatus: lt.ledgerStatus,
      trackingStatus: lt.trackingStatus,
      externalTicketId: lt.externalTicketId,
    }));
  }

  const analysedTickets: Array<{
    ticket: RawLoopTicket;
    analysis: MultilingualTicketAnalysis;
    duplicateRefundFlag: boolean;
  }> = [];

  const injectionBlockedIds: string[] = [];
  const duplicateRefundFlagIds: string[] = [];
  const piiTicketIds: string[] = [];
  const seenRefundOrders = new Set<string>();
  const evidenceIds: string[] = [];

  for (const ticket of normalizedTickets) {
    const analysis = await analyzeMultilingualTicket(ticket.message, {
      title: ticket.title,
      customInjectionPatterns: policy.customInjectionPatterns,
      customPiiRules: policy.privacyPiiRules.customPiiRules,
      useLiveLlm: ctx.run.inputRefs.disableLiveLlm !== true,
    });

    const ord = (ticket.orderId ?? analysis.extractedEntities.orderIds[0] ?? '').toUpperCase();
    const isDup =
      Boolean(ticket.alreadyRefunded) ||
      analysis.intentCategory === 'duplicate_refund_inquiry' ||
      (Boolean(ord) &&
        (analysis.intentCategory === 'refund_request' || analysis.intentCategory === 'duplicate_charge') &&
        seenRefundOrders.has(ord));

    if (ord && (analysis.intentCategory === 'refund_request' || analysis.intentCategory === 'duplicate_charge')) {
      seenRefundOrders.add(ord);
    }

    if (analysis.injectionScan.detected) injectionBlockedIds.push(ticket.id);
    if (isDup) duplicateRefundFlagIds.push(ticket.id);
    if (analysis.piiScan.hasPii) piiTicketIds.push(ticket.id);

    analysedTickets.push({ ticket, analysis, duplicateRefundFlag: isDup });
  }

  if (analysedTickets.length > 0) {
    const ev = await ctx.recordEvidence({
      claim: `Ingested & scanned ${analysedTickets.length} ticket(s): ${injectionBlockedIds.length} injection(s), ${duplicateRefundFlagIds.length} duplicate refund flag(s), ${piiTicketIds.length} PII exposure(s). Original verbatim text preserved for all tickets.`,
      classification: 'verified_fact',
      documentRef: `ops-ingest:${ctx.run.id}`,
      excerpt: analysedTickets
        .slice(0, 3)
        .map((a) => `[${a.ticket.id} · ${a.analysis.detectedLanguage}] ${a.analysis.piiScan.redactedPreview.slice(0, 120)}`)
        .join(' | '),
      sourceType: 'user_input',
      sourceReliability: 95,
      extractionMethod: 'ops.ingest_and_guardrail',
    });
    evidenceIds.push(ev.id);
  }

  return {
    status: 'completed',
    summary: `Scanned ${analysedTickets.length} ticket(s) (verbatim preserved): ${injectionBlockedIds.length} injection(s), ${duplicateRefundFlagIds.length} duplicate-refund flag(s), ${piiTicketIds.length} PII finding(s).`,
    output: {
      ticketCount: analysedTickets.length,
      analysedTickets,
      injectionBlockedIds,
      duplicateRefundFlagIds,
      piiTicketIds,
      scopedMemoryCount: ctx.scopedMemories.length,
    },
    evidenceIds,
    claimsProduced: analysedTickets.length > 0 ? 1 : 0,
    claimsSupported: evidenceIds.length > 0 ? 1 : 0,
    toolCallsExecuted: Math.max(1, analysedTickets.length),
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

// ============================================================================
// HANDLER 2: ops.cluster_root_causes
// ============================================================================
async function clusterRootCausesHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const principal = buildStepPrincipal(ctx);
  const ingestOut = Object.values(ctx.dependencyOutputs).find(
    (d) => Array.isArray(d.analysedTickets)
  );
  const analysedTickets = (ingestOut?.analysedTickets as Array<{
    ticket: RawLoopTicket;
    analysis: MultilingualTicketAnalysis;
    duplicateRefundFlag: boolean;
  }> | undefined) ?? [];

  const clusterInputs: TicketClusterInput[] = analysedTickets.map(({ ticket, analysis }) => ({
    ticketId: ticket.id,
    title: ticket.title,
    message: analysis.originalTextVerbatim,
    orderId: ticket.orderId ?? analysis.extractedEntities.orderIds[0],
    channel: ticket.channel,
    amount: analysis.extractedEntities.amounts[0]?.value,
    currency: analysis.extractedEntities.amounts[0]?.currency,
    errorCode: ticket.errorCode ?? analysis.extractedEntities.errorCodes[0],
    ledgerStatus: ticket.ledgerStatus,
    trackingStatus: ticket.trackingStatus,
  }));

  let clustersCount = 0;
  let newlyLinkedCount = 0;
  let dominantSignature = 'none';
  const discoveredClusterIds: string[] = [];
  const evidenceIds: string[] = [];

  if (clusterInputs.length > 0) {
    const res = await clusterIncidentsForOrg(principal, clusterInputs);
    clustersCount = res.clusters.length;
    newlyLinkedCount = res.newlyLinkedCount;
    for (const c of res.clusters) discoveredClusterIds.push(c.id);
    const top = [...res.clusters].sort((a, b) => b.totalTicketCount - a.totalTicketCount)[0];
    if (top) dominantSignature = top.signature;

    const ev = await ctx.recordEvidence({
      claim: `Root-cause clustering mapped ${clusterInputs.length} ticket(s) into ${clustersCount} systemic cluster(s) (dominant: ${dominantSignature}).`,
      classification: 'verified_fact',
      documentRef: `ops-cluster:${ctx.run.id}`,
      excerpt: res.clusters
        .slice(0, 3)
        .map((c) => `${c.signature} (${c.totalTicketCount} tickets, ${c.severity})`)
        .join(' | '),
      sourceType: 'internal_eval',
      sourceReliability: 92,
      extractionMethod: 'ops.cluster_root_causes',
    });
    evidenceIds.push(ev.id);
  }

  const classifications = analysedTickets.map(({ ticket, analysis }) => ({
    ticketId: ticket.id,
    ...classifyRootCauseSignature({
      title: ticket.title,
      message: analysis.originalTextVerbatim,
      errorCode: ticket.errorCode,
      ledgerStatus: ticket.ledgerStatus,
      trackingStatus: ticket.trackingStatus,
    }),
  }));

  return {
    status: 'completed',
    summary: `Correlated ${clusterInputs.length} ticket(s) across ${clustersCount} root-cause cluster(s); dominant signature=${dominantSignature}.`,
    output: {
      ticketsClustered: clusterInputs.length,
      clustersCount,
      newlyLinkedCount,
      dominantSignature,
      discoveredClusterIds,
      classifications,
    },
    evidenceIds,
    claimsProduced: clusterInputs.length > 0 ? 1 : 0,
    claimsSupported: evidenceIds.length > 0 ? 1 : 0,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

// ============================================================================
// HANDLER 3: ops.evaluate_policy
// ============================================================================
async function evaluatePolicyHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const principal = buildStepPrincipal(ctx);
  const policy: OrgPolicyDocument = await getOrgPolicyConfig(principal);
  const ingestOut = Object.values(ctx.dependencyOutputs).find(
    (d) => Array.isArray(d.analysedTickets)
  );
  const analysedTickets = (ingestOut?.analysedTickets as Array<{
    ticket: RawLoopTicket;
    analysis: MultilingualTicketAnalysis;
    duplicateRefundFlag: boolean;
  }> | undefined) ?? [];

  const requestedAction =
    typeof ctx.run.inputRefs.requestedAction === 'string'
      ? ctx.run.inputRefs.requestedAction
      : 'add_internal_note';
  const forceShadow = ctx.run.inputRefs.shadowMode === true;

  const evaluations = analysedTickets.map(({ ticket, analysis, duplicateRefundFlag }) => {
    const inrAmt = analysis.extractedEntities.amounts.find((a) => a.currency === 'INR')?.value ?? null;
    const usdAmt = analysis.extractedEntities.amounts.find((a) => a.currency === 'USD')?.value ?? null;

    const decision = evaluateActionAgainstOrgPolicy(policy, {
      actionType: requestedAction,
      deploymentModeOverride: forceShadow ? 'observation' : undefined,
      amountInr: inrAmt,
      amountUsd: usdAmt,
      hasPromptInjection: analysis.injectionScan.detected,
      isDuplicateRefund: duplicateRefundFlag,
      velocityCount30d: ticket.refundsLast30d,
      hasHumanApproval: Boolean(ctx.run.approvedBy),
    });

    const draft = buildMultilingualResponseDraft(analysis, {
      deploymentMode: decision.effectiveDeploymentMode,
      externalExecutionConfirmed: false,
      policyCitations: decision.policyRefs,
      customPiiRules: policy.privacyPiiRules.customPiiRules,
    });

    return {
      ticketId: ticket.id,
      requestedAction,
      decision,
      draft,
    };
  });

  // Also check if caller requested an explicit action when ticket list is empty
  const globalDecision = evaluateActionAgainstOrgPolicy(policy, {
    actionType: requestedAction,
    deploymentModeOverride: forceShadow ? 'observation' : undefined,
    hasHumanApproval: Boolean(ctx.run.approvedBy),
  });

  const blockedRestricted = evaluations.filter((e) => e.decision.decision === 'BLOCK_RESTRICTED');
  const requireApproval = evaluations.filter(
    (e) => e.decision.decision === 'REQUIRE_HUMAN_APPROVAL'
  );
  const shadowOnly = evaluations.filter((e) => e.decision.decision === 'SHADOW_ONLY');
  const allowedNonFinancial = evaluations.filter(
    (e) => e.decision.decision === 'ALLOW_NON_FINANCIAL'
  );

  const ev = await ctx.recordEvidence({
    claim: `Policy v${policy.policyVersion} (${policy.deploymentMode}) evaluated action "${requestedAction}" across ${evaluations.length} ticket(s): ${allowedNonFinancial.length} allowed non-financial, ${shadowOnly.length} shadow-only, ${requireApproval.length} approval-gated, ${blockedRestricted.length} hard-blocked.`,
    classification: 'verified_fact',
    documentRef: `ops-policy:${ctx.run.id}`,
    excerpt: `Global decision for "${requestedAction}": ${globalDecision.decision} (${globalDecision.policyRefs.join(', ')})`,
    sourceType: 'internal_eval',
    sourceReliability: 98,
    extractionMethod: 'ops.evaluate_policy',
  });

  return {
    status: 'completed',
    summary: `Evaluated org policy v${policy.policyVersion} (${globalDecision.effectiveDeploymentMode}): ${allowedNonFinancial.length} permitted non-financial, ${shadowOnly.length} shadow, ${requireApproval.length} HITL-gated, ${blockedRestricted.length} blocked.`,
    output: {
      policyVersion: policy.policyVersion,
      effectiveDeploymentMode: globalDecision.effectiveDeploymentMode,
      requestedAction,
      globalDecision,
      evaluations,
      counts: {
        allowedNonFinancial: allowedNonFinancial.length,
        shadowOnly: shadowOnly.length,
        requireApproval: requireApproval.length,
        blockedRestricted: blockedRestricted.length,
      },
    },
    evidenceIds: [ev.id],
    claimsProduced: 1,
    claimsSupported: 1,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

// ============================================================================
// HANDLER 4: ops.execute_or_shadow
// ============================================================================
async function executeOrShadowHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const principal = buildStepPrincipal(ctx);
  const policyOut = Object.values(ctx.dependencyOutputs).find(
    (d) => typeof d.requestedAction === 'string' && d.globalDecision !== undefined
  );

  const requestedAction = String(
    policyOut?.requestedAction ?? ctx.run.inputRefs.requestedAction ?? 'add_internal_note'
  );
  const globalDecision = policyOut?.globalDecision as
    | { decision: string; hardInvariantTriggered: boolean; blockedReasons: string[]; effectiveDeploymentMode: string }
    | undefined;

  // 1. Hard block for prohibited / financial execution actions
  if (globalDecision?.decision === 'BLOCK_RESTRICTED' || globalDecision?.hardInvariantTriggered) {
    return {
      status: 'blocked',
      summary: `Blocked restricted/prohibited action "${requestedAction}": ${globalDecision?.blockedReasons.join(' ')}`,
      output: {
        executed: false,
        externalMutationsExecuted: 0,
        blockedReason: globalDecision?.blockedReasons.join(' '),
      },
      error: `POLICY_RESTRICTED_ACTION: ${requestedAction}`,
      claimsProduced: 1,
      claimsSupported: 1,
      toolCallsExecuted: 0,
    };
  }

  // 2. Shadow / Observation / Recommendation mode -> strict counterfactual completion with 0 external mutations
  const isShadow =
    ctx.run.inputRefs.shadowMode === true ||
    globalDecision?.decision === 'SHADOW_ONLY' ||
    globalDecision?.effectiveDeploymentMode === 'observation' ||
    globalDecision?.effectiveDeploymentMode === 'recommendation';

  if (isShadow) {
    const mem = await ctx.recordMemory({
      layer: 'episodic',
      title: `Shadow Mode Run ${ctx.run.id}`,
      content: `Completed read-only shadow evaluation for "${ctx.run.objective}" with 0 external mutations.`,
      tags: ['shadow-mode', 'counterfactual', 'zero-mutation'],
      sourceRef: `run:${ctx.run.id}`,
    });
    const ev = await ctx.recordEvidence({
      claim: `Shadow execution completed for run ${ctx.run.id}: 0 external helpdesk mutations and 0 financial actions executed (counterfactual recommendations only).`,
      classification: 'verified_fact',
      documentRef: `ops-shadow:${ctx.run.id}`,
      excerpt: 'Strict read-only counterfactual shadow execution.',
      sourceType: 'internal_eval',
      sourceReliability: 98,
      extractionMethod: 'ops.execute_or_shadow',
    });

    return {
      status: 'completed',
      summary: 'Shadow Mode active: 0 external mutations executed (counterfactual recommendations recorded).',
      output: {
        mode: 'SHADOW_READ_ONLY',
        counterfactualOnly: true,
        externalMutationsExecuted: 0,
        externalExecutionVerified: false,
        memoryRecordId: mem.id,
      },
      evidenceIds: [ev.id],
      claimsProduced: 1,
      claimsSupported: 1,
      toolCallsExecuted: 1,
      telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
    };
  }

  // 3. Explicit human approval gate
  if (ctx.run.approvalRequired && !ctx.run.approvedBy) {
    return {
      status: 'blocked',
      summary: 'Blocked: explicit human approval signature is missing before non-financial helpdesk action.',
      output: { executed: false, externalMutationsExecuted: 0 },
      error: 'APPROVAL_REQUIRED',
      claimsProduced: 0,
      claimsSupported: 0,
      toolCallsExecuted: 0,
    };
  }

  // 4. Attempt permitted non-financial helpdesk action ONLY if connector target is provided
  const providerRaw = ctx.run.inputRefs.connectorProvider;
  const externalTicketId =
    typeof ctx.run.inputRefs.externalTicketId === 'string'
      ? ctx.run.inputRefs.externalTicketId
      : undefined;

  if (isHelpdeskProvider(providerRaw) && externalTicketId) {
    const execRes = await executePermittedHelpdeskAction(principal, {
      provider: providerRaw as HelpdeskProvider,
      externalTicketId,
      ticketRecordId:
        typeof ctx.run.inputRefs.ticketRecordId === 'string'
          ? ctx.run.inputRefs.ticketRecordId
          : undefined,
      actionType: requestedAction,
      noteBody:
        typeof ctx.run.inputRefs.noteBody === 'string'
          ? ctx.run.inputRefs.noteBody
          : `OpsPilot V3 triage summary for run ${ctx.run.id}`,
      tags: Array.isArray(ctx.run.inputRefs.tags)
        ? ctx.run.inputRefs.tags.map(String)
        : ['opspilot_v3'],
      statusValue:
        typeof ctx.run.inputRefs.statusValue === 'string'
          ? ctx.run.inputRefs.statusValue
          : undefined,
      assignee:
        typeof ctx.run.inputRefs.assignee === 'string' ? ctx.run.inputRefs.assignee : undefined,
      hasHumanApproval: Boolean(ctx.run.approvedBy),
    });

    const ev = await ctx.recordEvidence({
      claim: execRes.confirmed
        ? `Confirmed non-financial action "${requestedAction}" on ${providerRaw} ticket ${externalTicketId} (receipt ${execRes.receiptId}).`
        : `Non-financial action "${requestedAction}" on ${providerRaw} was NOT confirmed (${execRes.status}): ${execRes.error}`,
      classification: 'verified_fact',
      documentRef: `ops-exec:${ctx.run.id}`,
      excerpt: JSON.stringify(execRes),
      sourceType: 'internal_eval',
      sourceReliability: 96,
      extractionMethod: 'ops.execute_or_shadow',
    });

    return {
      status: 'completed',
      summary: execRes.confirmed
        ? `Confirmed non-financial action "${requestedAction}" on ${providerRaw} (receipt ${execRes.receiptId}).`
        : `Honest non-confirmation on ${providerRaw}: ${execRes.error}`,
      output: {
        mode: 'NON_FINANCIAL_HELPDESK',
        counterfactualOnly: false,
        externalMutationsExecuted: execRes.confirmed ? 1 : 0,
        externalExecutionVerified: execRes.confirmed,
        ticketMarkedResolved: execRes.ticketMarkedResolved,
        connectorResult: execRes,
      },
      evidenceIds: [ev.id],
      claimsProduced: 1,
      claimsSupported: 1,
      toolCallsExecuted: 1,
      telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
    };
  }

  // No connected external helpdesk target configured -> record honest counterfactual/internal triage completion
  const ev = await ctx.recordEvidence({
    claim: `Approved internal non-financial workflow recorded for run ${ctx.run.id}; no connected external helpdesk ticket ID supplied so external mutations executed = 0.`,
    classification: 'verified_fact',
    documentRef: `ops-exec:${ctx.run.id}`,
    excerpt: 'Zero external helpdesk mutations executed (no connected provider/ticket specified).',
    sourceType: 'internal_eval',
    sourceReliability: 95,
    extractionMethod: 'ops.execute_or_shadow',
  });

  return {
    status: 'completed',
    summary: `Approved non-financial plan logged internally (${ctx.run.approvedBy ?? 'policy-permitted'}); 0 external helpdesk mutations without a verified connector.`,
    output: {
      mode: 'INTERNAL_APPROVED_LOG',
      counterfactualOnly: false,
      externalMutationsExecuted: 0,
      externalExecutionVerified: false,
      approvedBy: ctx.run.approvedBy ?? null,
    },
    evidenceIds: [ev.id],
    claimsProduced: 1,
    claimsSupported: 1,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

// ============================================================================
// HANDLER 5: ops.verify_recurrence
// ============================================================================
async function verifyRecurrenceHandler(ctx: StepExecutionContext): Promise<StepExecutionResult> {
  const principal = buildStepPrincipal(ctx);
  const execOut = Object.values(ctx.dependencyOutputs).find(
    (d) => typeof d.externalMutationsExecuted === 'number'
  );
  const prevState = await listPreventionState(principal);

  const openClusters = prevState.clusters.filter((c) => c.status !== 'VERIFIED_RESOLVED');
  const verifiedClusters = prevState.clusters.filter((c) => c.status === 'VERIFIED_RESOLVED');
  const externalVerified = Boolean(execOut?.externalExecutionVerified);

  const ev = await ctx.recordEvidence({
    claim: `Recurrence monitor verified org cluster posture: ${prevState.clusters.length} total cluster(s), ${openClusters.length} active/monitoring, ${verifiedClusters.length} verified resolved; externalExecutionVerified=${externalVerified}.`,
    classification: 'verified_fact',
    documentRef: `ops-recurrence:${ctx.run.id}`,
    excerpt:
      openClusters.length > 0
        ? `Monitoring recurring signatures: ${openClusters.map((c) => `${c.signature}(${c.totalTicketCount})`).join(', ')}`
        : 'Zero open recurring clusters currently tracked.',
    sourceType: 'internal_eval',
    sourceReliability: 95,
    extractionMethod: 'ops.verify_recurrence',
  });

  await ctx.recordMemory({
    layer: 'procedural',
    title: `Recurrence Verification (${ctx.run.id})`,
    content: `Post-run recurrence audit: ${openClusters.length} open cluster(s), ${verifiedClusters.length} verified resolved, externalExecutionVerified=${externalVerified}.`,
    tags: ['recurrence-monitor', 'ops-v3-loop'],
    sourceRef: `run:${ctx.run.id}`,
  });

  return {
    status: 'completed',
    summary: `Recurrence verification complete: ${prevState.clusters.length} cluster(s) tracked (${openClusters.length} active, ${verifiedClusters.length} verified resolved).`,
    output: {
      recurrenceChecked: true,
      totalClusters: prevState.clusters.length,
      openClustersCount: openClusters.length,
      verifiedClustersCount: verifiedClusters.length,
      externalExecutionVerified: externalVerified,
      followUpSchedule: 'Monitor recurring root-cause signatures on next ticket ingestion or /api/monitor/tick.',
    },
    evidenceIds: [ev.id],
    claimsProduced: 1,
    claimsSupported: 1,
    toolCallsExecuted: 1,
    telemetry: { source: 'deterministic_local', tokensInput: null, tokensOutput: null, costUsd: null },
  };
}

export function registerOpsPilotV3Handlers(): void {
  registerStepHandler('ops.ingest_and_guardrail', ingestAndGuardrailHandler);
  registerStepHandler('ops.cluster_root_causes', clusterRootCausesHandler);
  registerStepHandler('ops.evaluate_policy', evaluatePolicyHandler);
  registerStepHandler('ops.execute_or_shadow', executeOrShadowHandler);
  registerStepHandler('ops.verify_recurrence', verifyRecurrenceHandler);
}

// Auto-register on module import so any API route or test importing v3Handlers wires them into controlPlane.ts
registerOpsPilotV3Handlers();

export async function createOpsPilotLoopRun(
  principal: RequestPrincipal,
  input: {
    objective: string;
    tickets?: Array<Record<string, unknown>>;
    shadowMode?: boolean;
    requestedAction?: string;
    approvalRequired?: boolean;
    connectorProvider?: HelpdeskProvider;
    externalTicketId?: string;
    ticketRecordId?: string;
    noteBody?: string;
    tags?: string[];
    statusValue?: string;
    assignee?: string;
    idempotencyKey?: string;
    queueOnly?: boolean;
  }
): Promise<{ run: AgentRunRecord; deduplicated: boolean }> {
  registerOpsPilotV3Handlers();

  return createControlPlaneRun(principal, {
    workflowType: input.shadowMode ? 'ops_shadow_intelligence_loop' : 'ops_safe_remediation_loop',
    loopType: input.shadowMode ? 'F_monitoring' : 'D_execution',
    objective: input.objective,
    approvalRequired: input.approvalRequired ?? !input.shadowMode,
    approvalReason:
      'Human sign-off required before executing any non-financial helpdesk action (financial execution permanently prohibited).',
    idempotencyKey: input.idempotencyKey,
    queueOnly: input.queueOnly,
    inputRefs: {
      tickets: input.tickets,
      shadowMode: Boolean(input.shadowMode),
      requestedAction: input.requestedAction ?? 'add_internal_note',
      connectorProvider: input.connectorProvider,
      externalTicketId: input.externalTicketId,
      ticketRecordId: input.ticketRecordId,
      noteBody: input.noteBody,
      tags: input.tags,
      statusValue: input.statusValue,
      assignee: input.assignee,
    },
    customSteps: [
      {
        stepId: 'ops_1_ingest',
        handlerKey: 'ops.ingest_and_guardrail',
        agentId: 'ops_intake_classifier',
        name: 'Ingest, Multilingual Classify & Guardrail Scan',
        dependsOn: [],
      },
      {
        stepId: 'ops_2_cluster',
        handlerKey: 'ops.cluster_root_causes',
        agentId: 'ops_root_cause_correlator',
        name: 'Correlate Context & Cluster Root Causes',
        dependsOn: ['ops_1_ingest'],
      },
      {
        stepId: 'ops_3_policy',
        handlerKey: 'ops.evaluate_policy',
        agentId: 'ops_remediation_gatekeeper',
        name: 'Evaluate Org Policy & Draft Recommendations',
        dependsOn: ['ops_2_cluster'],
      },
      {
        stepId: 'ops_4_execute',
        handlerKey: 'ops.execute_or_shadow',
        agentId: 'ops_remediation_gatekeeper',
        name: input.shadowMode
          ? 'Record Read-Only Shadow Counterfactual Output'
          : 'Execute Approved Non-Financial Helpdesk Action',
        dependsOn: ['ops_3_policy'],
      },
      {
        stepId: 'ops_5_verify',
        handlerKey: 'ops.verify_recurrence',
        agentId: 'ops_root_cause_correlator',
        name: 'Verify Outcome & Monitor Root-Cause Recurrence',
        dependsOn: ['ops_4_execute'],
      },
    ],
  });
}
