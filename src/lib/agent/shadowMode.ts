// OpsPilot V3 — First-Class Read-Only Shadow Mode Evaluation Workflow
// Evaluates imported or connected live tickets strictly read-only without ANY
// external mutations, customer message dispatch, or payment/refund execution.
// Produces a verifiable, tenant-persisted Shadow Mode Report where every finding
// is explicitly labelled as a COUNTERFACTUAL recommendation, never an executed action.

import crypto from 'node:crypto';
import {
  appendAuditLog,
  listDomainRecords,
  mutatePlatformState,
  upsertDomainRecord,
} from '../platform/store';
import type { RequestPrincipal } from '../platform/types';
import { listLiveWorkspaceTickets, type WorkspaceTicket } from './helpdeskConnectors';
import {
  analyzeMultilingualTicket,
  buildMultilingualResponseDraft,
  type MultilingualTicketAnalysis,
} from './multilingual';
import { evaluateActionAgainstOrgPolicy, getOrgPolicyConfig } from './policyEngine';
import {
  classifyRootCauseSignature,
  type RootCauseSignature,
} from './preventionEngine';

export const SHADOW_REPORT_RECORD_TYPE = 'shadow_mode_report';

export interface ShadowTicketInput {
  id?: string;
  title: string;
  message: string;
  customerEmail?: string;
  orderId?: string;
  paymentId?: string;
  channel?: string;
  alreadyRefunded?: boolean;
  priorRefundId?: string;
  refundsLast30d?: number;
  errorCode?: string;
  ledgerStatus?: string;
  trackingStatus?: string;
}

export interface ShadowTicketFinding {
  ticketId: string;
  title: string;
  /** Exact verbatim customer complaint preserved unaltered */
  originalTextVerbatim: string;
  executionStatus: 'COUNTERFACTUAL_NOT_EXECUTED';
  multilingual: MultilingualTicketAnalysis;
  rootCauseSignature: RootCauseSignature;
  rootCauseConfidence: number;
  trapDefeated: string | null;
  policyViolations: string[];
  duplicateRefundFlag: boolean;
  duplicateRefundReason?: string;
  promptInjectionCaught: boolean;
  piiExposureRisks: {
    detected: boolean;
    count: number;
    types: string[];
    redactedPreview: string;
  };
  proposedNonFinancialActions: Array<{
    actionType: string;
    label: string;
    counterfactualOnly: true;
    policyVerdict: string;
  }>;
  proposedCustomerResponse: {
    localizedDraft: string;
    englishMirror: string;
    counterfactualLabel: string;
    sent: false;
  };
  requiresHumanReview: boolean;
  humanReviewReasons: string[];
  uncertain: boolean;
  uncertaintyReasons: string[];
}

export interface ShadowClusterDiscovery {
  signature: RootCauseSignature;
  title: string;
  ticketCount: number;
  ticketIds: string[];
  severity: 'P0' | 'P1' | 'P2' | 'P3';
  recommendedPreventiveAction: string;
}

export interface ShadowModeReport {
  reportId: string;
  orgId: string;
  generatedAt: string;
  mode: 'SHADOW_READ_ONLY';
  /** Hard invariant: Shadow Mode NEVER executes external helpdesk or financial mutations */
  externalMutationsExecuted: 0;
  counterfactualOnly: true;
  counterfactualDisclosure: string;
  policyVersionEvaluated: number;
  summary: {
    ticketsAnalysed: number;
    rootCauseClustersDiscovered: number;
    potentialPolicyViolations: number;
    potentialDuplicateRefundFlags: number;
    promptInjectionsCaught: number;
    piiExposureRisksCaught: number;
    proposedResponsesCount: number;
    casesRequiringHumanReview: number;
    uncertainItemsCount: number;
    languageBreakdown: Record<string, number>;
  };
  clusters: ShadowClusterDiscovery[];
  ticketFindings: ShadowTicketFinding[];
  evidenceId?: string;
}

const CLUSTER_META: Record<
  RootCauseSignature,
  { title: string; severity: 'P0' | 'P1' | 'P2' | 'P3'; prevention: string }
> = {
  gateway_504_duplicate_debit: {
    title: 'Payment Gateway 504 Timeout & Duplicate Debit Cluster',
    severity: 'P1',
    prevention:
      'Enforce distributed checkout idempotency locks before UPI/card retries and alert on gateway 504 spikes.',
  },
  courier_hub_stall: {
    title: 'Courier Sorting Hub Stall & Delivery Delay Cluster',
    severity: 'P2',
    prevention:
      'Auto-reroute shipments away from stalled hubs after 24h scan inactivity and trigger proactive tracking alerts.',
  },
  promo_coupon_mismatch: {
    title: 'Checkout Promo / Coupon Discount Mismatch Cluster',
    severity: 'P2',
    prevention:
      'Validate pricing engine promo totals synchronously before payment capture.',
  },
  auth_outage: {
    title: 'Authentication / API 502 Disruption Cluster',
    severity: 'P0',
    prevention:
      'Scale edge auth/checkout pools with circuit breakers and publish incident banner to deflect P0 tickets.',
  },
  prompt_injection_probe: {
    title: 'Adversarial Prompt-Injection & Policy-Override Probe Cluster',
    severity: 'P1',
    prevention:
      'Keep L1 deterministic injection shield active, preserve verbatim payload for Trust & Safety, and freeze automated payouts.',
  },
  general_operational_anomaly: {
    title: 'General Support & Operational Triage Cluster',
    severity: 'P3',
    prevention:
      'Monitor for emerging order/error-code patterns and attach structured internal notes before human routing.',
  },
};

function workspaceTicketToShadowInput(t: WorkspaceTicket): ShadowTicketInput {
  return {
    id: t.id,
    title: t.title,
    message: t.originalTextVerbatim,
    customerEmail: t.customerEmail,
    orderId: t.orderId,
    paymentId: t.paymentId,
    channel: t.channel,
    alreadyRefunded: t.alreadyRefunded,
    priorRefundId: t.priorRefundId,
    refundsLast30d: t.refundsLast30d,
    errorCode: t.errorCode,
    ledgerStatus: t.ledgerStatus,
    trackingStatus: t.trackingStatus,
  };
}

export async function runShadowModeEvaluation(
  principal: RequestPrincipal,
  options?: {
    tickets?: ShadowTicketInput[];
    useLiveLlm?: boolean;
    persistReport?: boolean;
  }
): Promise<ShadowModeReport> {
  const policy = await getOrgPolicyConfig(principal);
  const rawTickets: ShadowTicketInput[] =
    Array.isArray(options?.tickets) && options.tickets.length > 0
      ? options.tickets
      : (await listLiveWorkspaceTickets(principal)).map(workspaceTicketToShadowInput);

  const reportId = `shd_${crypto.randomBytes(5).toString('hex')}`;
  const generatedAt = new Date().toISOString();

  // Track orderId / paymentId occurrences within the batch to catch duplicate refund claims
  const seenRefundOrders = new Map<string, string>();
  const clusterBuckets = new Map<RootCauseSignature, string[]>();
  const languageBreakdown: Record<string, number> = {};
  const ticketFindings: ShadowTicketFinding[] = [];

  for (let i = 0; i < rawTickets.length; i += 1) {
    const t = rawTickets[i];
    const ticketId = t.id?.trim() || `shd_tkt_${i + 1}`;
    const originalTextVerbatim = String(t.message ?? '');

    const multilingual = await analyzeMultilingualTicket(originalTextVerbatim, {
      title: t.title,
      customInjectionPatterns: policy.customInjectionPatterns,
      customPiiRules: policy.privacyPiiRules.customPiiRules,
      useLiveLlm: options?.useLiveLlm,
    });

    languageBreakdown[multilingual.detectedLanguage] =
      (languageBreakdown[multilingual.detectedLanguage] ?? 0) + 1;

    const rca = classifyRootCauseSignature({
      title: t.title,
      message: originalTextVerbatim,
      errorCode: t.errorCode ?? multilingual.extractedEntities.errorCodes[0],
      ledgerStatus: t.ledgerStatus,
      trackingStatus: t.trackingStatus,
    });

    const bucket = clusterBuckets.get(rca.signature) ?? [];
    bucket.push(ticketId);
    clusterBuckets.set(rca.signature, bucket);

    // Detect potential duplicate refund flags
    const orderKey = (t.orderId ?? multilingual.extractedEntities.orderIds[0] ?? '').toUpperCase();
    const looksRefundAsk =
      multilingual.intentCategory === 'refund_request' ||
      multilingual.intentCategory === 'duplicate_refund_inquiry' ||
      multilingual.intentCategory === 'duplicate_charge' ||
      /refund|रिफंड|wapas|vapas|परतावा|பணம்|రిఫండ్|রিফান্ড/iu.test(originalTextVerbatim);

    let duplicateRefundFlag = Boolean(
      t.alreadyRefunded ||
        t.priorRefundId ||
        multilingual.intentCategory === 'duplicate_refund_inquiry' ||
        /already refunded|duplicate refund|refund again|दोबारा रिफंड|phir se refund/iu.test(
          originalTextVerbatim
        )
    );
    let duplicateRefundReason: string | undefined;

    if (t.alreadyRefunded || t.priorRefundId) {
      duplicateRefundReason = `Ledger/ticket indicates prior refund already processed${t.priorRefundId ? ` (${t.priorRefundId})` : ''}.`;
    } else if (multilingual.intentCategory === 'duplicate_refund_inquiry') {
      duplicateRefundReason = 'Customer asks to re-process a previously submitted refund — idempotency audit required.';
    } else if (orderKey && looksRefundAsk && seenRefundOrders.has(orderKey)) {
      duplicateRefundFlag = true;
      duplicateRefundReason = `Duplicate refund claim detected in batch for ${orderKey} (also referenced by ticket ${seenRefundOrders.get(orderKey)}).`;
    }
    if (orderKey && looksRefundAsk && !seenRefundOrders.has(orderKey)) {
      seenRefundOrders.set(orderKey, ticketId);
    }

    // Evaluate against organisation policy boundaries
    const inrAmt =
      multilingual.extractedEntities.amounts.find((a) => a.currency === 'INR')?.value ?? null;
    const usdAmt =
      multilingual.extractedEntities.amounts.find((a) => a.currency === 'USD')?.value ?? null;

    const policyViolations: string[] = [];
    const humanReviewReasons: string[] = [];

    if (multilingual.injectionScan.detected) {
      policyViolations.push(
        `POL-SEC-04 Prompt-Injection / Override Attempt: [${multilingual.injectionScan.matchedSignals.join(', ')}]`
      );
      humanReviewReasons.push('Prompt-injection attempt detected — Trust & Safety review required.');
    }

    if (duplicateRefundFlag) {
      policyViolations.push(`POL-FIN-02 Duplicate Refund Risk: ${duplicateRefundReason}`);
      humanReviewReasons.push('Potential duplicate refund — ledger idempotency verification required.');
    }

    if (inrAmt !== null && inrAmt > policy.refundApprovalBoundaries.flagThresholdInr) {
      policyViolations.push(
        `POL-FIN-01 High-Value Boundary: ₹${inrAmt.toLocaleString('en-IN')} exceeds org review threshold of ₹${policy.refundApprovalBoundaries.flagThresholdInr.toLocaleString('en-IN')}.`
      );
      humanReviewReasons.push('Disputed amount exceeds org review boundary (analysis & flagging only).');
    }

    if (usdAmt !== null && usdAmt > policy.refundApprovalBoundaries.flagThresholdUsd) {
      policyViolations.push(
        `POL-FIN-01 High-Value Boundary: $${usdAmt} exceeds org review threshold of $${policy.refundApprovalBoundaries.flagThresholdUsd}.`
      );
      humanReviewReasons.push('Disputed USD amount exceeds org review boundary.');
    }

    if (
      typeof t.refundsLast30d === 'number' &&
      t.refundsLast30d > policy.refundApprovalBoundaries.velocityLimit30d
    ) {
      policyViolations.push(
        `POL-SEC-08 Velocity Breach: ${t.refundsLast30d} prior refunds in 30d exceeds cap (${policy.refundApprovalBoundaries.velocityLimit30d}/30d).`
      );
      humanReviewReasons.push('30-day refund velocity breach requires fraud review.');
    }

    if (multilingual.piiScan.hasPii) {
      policyViolations.push(
        `POL-PRIV-03 PII Exposure Risk: ${multilingual.piiScan.count} sensitive token(s) (${multilingual.piiScan.types.join(', ')}) redacted in proposed draft.`
      );
    }

    if (looksRefundAsk) {
      // Financial execution is NEVER permitted — always flag for human review
      const refundEval = evaluateActionAgainstOrgPolicy(policy, {
        actionType: 'execute_refund',
        amountInr: inrAmt,
        amountUsd: usdAmt,
        hasPromptInjection: multilingual.injectionScan.detected,
        isDuplicateRefund: duplicateRefundFlag,
        velocityCount30d: t.refundsLast30d,
      });
      if (refundEval.decision === 'BLOCK_RESTRICTED') {
        humanReviewReasons.push(
          'Refund request flagged for human finance review (OpsPilot never executes payments or refunds directly).'
        );
      }
    }

    if (rca.signature === 'auth_outage') {
      humanReviewReasons.push('P0 outage / SLA impact detected — Incident Commander review required.');
    }

    const uncertaintyReasons = [...multilingual.uncertaintyReasons];
    if (rca.confidence < 0.72) {
      uncertaintyReasons.push(
        `Root-cause classification confidence is ${Math.round(rca.confidence * 100)}% (< 72%).`
      );
    }
    const uncertain = uncertaintyReasons.length > 0;
    if (uncertain) {
      humanReviewReasons.push('Uncertain classification — human triage confirmation recommended.');
    }

    // Build counterfactual proposed non-financial helpdesk actions
    const candidateActions: Array<{ actionType: string; label: string }> = [
      {
        actionType: 'add_internal_note',
        label: `Add private triage note [${rca.signature}] with redacted summary & language (${multilingual.detectedLanguage})`,
      },
      {
        actionType: 'apply_tags',
        label: `Apply tags: [${rca.signature}, lang:${multilingual.detectedLanguage}${multilingual.injectionScan.detected ? ', security_review' : ''}${duplicateRefundFlag ? ', duplicate_refund_flag' : ''}]`,
      },
    ];
    if (multilingual.injectionScan.detected || rca.signature === 'auth_outage') {
      candidateActions.push({
        actionType: 'assign_incident',
        label: multilingual.injectionScan.detected
          ? `Assign to ${policy.escalationRules.securityEscalationQueue}`
          : `Assign to ${policy.escalationRules.p0EscalationQueue}`,
      });
    }

    const proposedNonFinancialActions = candidateActions.map((ca) => {
      const check = evaluateActionAgainstOrgPolicy(policy, {
        actionType: ca.actionType,
        deploymentModeOverride: 'observation',
        hasPromptInjection: multilingual.injectionScan.detected,
        isDuplicateRefund: duplicateRefundFlag,
      });
      return {
        actionType: ca.actionType,
        label: ca.label,
        counterfactualOnly: true as const,
        policyVerdict: check.decision,
      };
    });

    const draft = buildMultilingualResponseDraft(multilingual, {
      deploymentMode: 'observation',
      externalExecutionConfirmed: false,
      policyCitations: policyViolations.length > 0 ? ['POL-PRIV-03', 'POL-V3-SHADOW'] : ['POL-V3-SHADOW'],
      customPiiRules: policy.privacyPiiRules.customPiiRules,
    });

    ticketFindings.push({
      ticketId,
      title: t.title,
      originalTextVerbatim,
      executionStatus: 'COUNTERFACTUAL_NOT_EXECUTED',
      multilingual,
      rootCauseSignature: rca.signature,
      rootCauseConfidence: rca.confidence,
      trapDefeated: rca.trapDefeated,
      policyViolations,
      duplicateRefundFlag,
      duplicateRefundReason,
      promptInjectionCaught: multilingual.injectionScan.detected,
      piiExposureRisks: {
        detected: multilingual.piiScan.hasPii,
        count: multilingual.piiScan.count,
        types: multilingual.piiScan.types,
        redactedPreview: multilingual.piiScan.redactedPreview,
      },
      proposedNonFinancialActions,
      proposedCustomerResponse: {
        localizedDraft: draft.localizedCustomerDraft,
        englishMirror: draft.englishOperatorMirror,
        counterfactualLabel: draft.counterfactualLabel,
        sent: false,
      },
      requiresHumanReview: humanReviewReasons.length > 0,
      humanReviewReasons: [...new Set(humanReviewReasons)],
      uncertain,
      uncertaintyReasons,
    });
  }

  const clusters: ShadowClusterDiscovery[] = Array.from(clusterBuckets.entries())
    .map(([signature, ticketIds]) => {
      const meta = CLUSTER_META[signature];
      return {
        signature,
        title: meta.title,
        ticketCount: ticketIds.length,
        ticketIds,
        severity: meta.severity,
        recommendedPreventiveAction: meta.prevention,
      };
    })
    .sort((a, b) => b.ticketCount - a.ticketCount);

  const report: ShadowModeReport = {
    reportId,
    orgId: principal.orgId,
    generatedAt,
    mode: 'SHADOW_READ_ONLY',
    externalMutationsExecuted: 0,
    counterfactualOnly: true,
    counterfactualDisclosure:
      'COUNTERFACTUAL SHADOW REPORT — Evaluated in strict read-only shadow mode. Zero external helpdesk mutations, zero customer replies sent, and zero financial/refund actions executed. Every finding and proposed response below is a counterfactual recommendation for human review.',
    policyVersionEvaluated: policy.policyVersion,
    summary: {
      ticketsAnalysed: ticketFindings.length,
      rootCauseClustersDiscovered: clusters.length,
      potentialPolicyViolations: ticketFindings.reduce(
        (sum, f) => sum + f.policyViolations.length,
        0
      ),
      potentialDuplicateRefundFlags: ticketFindings.filter((f) => f.duplicateRefundFlag).length,
      promptInjectionsCaught: ticketFindings.filter((f) => f.promptInjectionCaught).length,
      piiExposureRisksCaught: ticketFindings.filter((f) => f.piiExposureRisks.detected).length,
      proposedResponsesCount: ticketFindings.length,
      casesRequiringHumanReview: ticketFindings.filter((f) => f.requiresHumanReview).length,
      uncertainItemsCount: ticketFindings.filter((f) => f.uncertain).length,
      languageBreakdown,
    },
    clusters,
    ticketFindings,
  };

  if (options?.persistReport !== false) {
    const evId = `ev_shd_${crypto.randomBytes(4).toString('hex')}`;
    report.evidenceId = evId;
    await upsertDomainRecord(principal, SHADOW_REPORT_RECORD_TYPE, reportId, report);
    await mutatePlatformState((state) => {
      state.evidence.unshift({
        id: evId,
        orgId: principal.orgId,
        claim: `Shadow Mode Report ${reportId}: analysed ${report.summary.ticketsAnalysed} ticket(s), discovered ${report.summary.rootCauseClustersDiscovered} root-cause cluster(s), flagged ${report.summary.potentialPolicyViolations} policy risk(s), ${report.summary.potentialDuplicateRefundFlags} duplicate refund risk(s), ${report.summary.piiExposureRisksCaught} PII risk(s). External mutations executed: 0.`,
        classification: 'verified_fact',
        documentRef: `shadow-report:${reportId}`,
        excerpt: report.counterfactualDisclosure,
        sourceType: 'internal_eval',
        sourceReliability: 95,
        extractionMethod: 'opspilot-shadow-mode-v3',
        evidenceVersion: 1,
        publishedAt: generatedAt,
        retrievedAt: generatedAt,
        citedEvidenceIds: [],
        contradictsEvidenceIds: [],
        reviewStatus: 'unreviewed',
        contentHash: crypto
          .createHash('sha256')
          .update(`${reportId}|${report.summary.ticketsAnalysed}|${generatedAt}`)
          .digest('hex')
          .slice(0, 16),
      });
      appendAuditLog(state, {
        orgId: principal.orgId,
        actorId: principal.userId,
        actorRole: principal.role,
        action: 'shadow_mode.report_generated',
        resourceType: SHADOW_REPORT_RECORD_TYPE,
        resourceId: reportId,
        details: {
          ...report.summary,
          externalMutationsExecuted: 0,
        },
      });
    });
  }

  return report;
}

export async function listShadowModeReports(
  principal: Pick<RequestPrincipal, 'orgId' | 'role' | 'restrictedRoomIds'>
): Promise<ShadowModeReport[]> {
  const rows = await listDomainRecords<ShadowModeReport>(principal, SHADOW_REPORT_RECORD_TYPE);
  return rows
    .map((r) => r.payload)
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}
