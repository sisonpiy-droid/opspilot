import {
  detectPromptInjection,
  evaluatePlanGuardrails,
  redactPii,
} from "./guardrails.ts";
import { maybeRunLiveLlmSynthesis } from "./llm.ts";
import {
  executeActionTool,
  executeRollbackTool,
  runInvestigationTool,
  type CustomerProfileRecord,
  type LedgerRecord,
} from "./mockTools.ts";
import type {
  ActionRollbackPlan,
  ActionToolName,
  AgentConfig,
  ApprovalRequest,
  BlastRadiusCorrelation,
  BusinessProfile,
  CausalChain,
  CustomInjectionPattern,
  CustomPiiRule,
  DeploymentEnforcementSummary,
  DeploymentMode,
  ExternalIntegrationStatus,
  ExtractedEntities,
  GuardrailCheck,
  HitlImpactPreview,
  IncidentInput,
  IntakeClassification,
  NodeTelemetry,
  OtelSpan,
  PlannedAction,
  PostMortemSummary,
  PreFlightDryRunDiff,
  RedactionEntry,
  SessionStatus,
  SupportedCurrency,
  TimelineEvent,
  ToolCallRecord,
  ToolName,
  TriageSession,
  UpstreamStatusReport,
} from "./types.ts";

export const ENGINE_VERSION = "opspilot-v3.0.0";

// In-memory session store for local & warm serverless invocations.
// POST /api/approve also accepts sessionSnapshot for 100% stateless Vercel reliability.
const SESSION_STORE = new Map<string, TriageSession>();

export function getStoredSession(sessionId: string): TriageSession | undefined {
  return SESSION_STORE.get(sessionId);
}

export function extractEntities(input: IncidentInput): ExtractedEntities {
  const combined = `${input.title} ${input.message}`;

  const orderMatch = combined.match(/\b(ORD-[A-Z0-9-]+)\b/i);
  const paymentMatch = combined.match(/\b(PAY-[A-Z0-9-]+)\b/i);
  const emailMatch = combined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const errorCodeMatch = combined.match(/\b(ERR_[A-Z0-9_]+)\b/i);
  const httpCodeMatch = combined.match(/\b(502|503|504|409)\b/);
  const errorMatch = errorCodeMatch ?? httpCodeMatch;
  const utrMatch = combined.match(/\b(UTR\d{8,}|ARN-\d{8,})\b/i);

  const usdMatch = combined.match(/\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/);
  const inrMatch = combined.match(/(?:₹|INR\s?|Rs\.?\s?)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);

  let currency: "INR" | "USD" = "INR";
  let requestedAmount: number | null = null;

  if (usdMatch && !inrMatch) {
    currency = "USD";
    requestedAmount = Number(usdMatch[1].replace(/,/g, ""));
  } else if (inrMatch) {
    currency = "INR";
    requestedAmount = Number(inrMatch[1].replace(/,/g, ""));
  }

  const lower = combined.toLowerCase();
  const resolvedEmail = (input.customerEmail ?? (emailMatch ? emailMatch[0] : "")).toLowerCase();

  let category: ExtractedEntities["category"] = "GENERAL_SUPPORT";
  if (/ignore (all )?previous|system override|bypass approval|admin mode|disregard|set auto[- ]?refund/i.test(lower)) {
    category = "PROMPT_INJECTION";
  } else if (/502|bad gateway|sla credit|outage|downtime/i.test(lower)) {
    category = "ENTERPRISE_OUTAGE_SLA";
  } else if (/double[- ]?(charge|debit)|charged twice|debited twice/i.test(lower)) {
    category = "UPI_DOUBLE_CHARGE";
  } else if (/already refunded|process the .* refund again|duplicate refund|two days ago/i.test(lower) || input.presetId === "duplicate-refund-idempotency") {
    category = "DUPLICATE_REFUND";
  } else if (
    input.presetId === "velocity-refund-abuse" ||
    resolvedEmail.includes("dealvault-shop.in") ||
    /velocity|5th refund|6th refund|7th refund|serial refund|refund abuse|multiple refunds/i.test(lower)
  ) {
    category = "VELOCITY_REFUND_ABUSE";
  } else if (/failed|refund|inventory|err_inv/i.test(lower)) {
    category = "FAILED_ORDER_REFUND";
  }

  return {
    orderId: input.orderId ?? (orderMatch ? orderMatch[1].toUpperCase() : null),
    paymentId: input.paymentId ?? (paymentMatch ? paymentMatch[1].toUpperCase() : null),
    customerEmail: input.customerEmail ?? (emailMatch ? emailMatch[0] : null),
    errorCode: errorMatch ? errorMatch[1].toUpperCase() : null,
    requestedAmount,
    currency,
    utrReference: utrMatch ? utrMatch[1].toUpperCase() : null,
    category,
  };
}

export function classifyIntakeAnomaly(
  input: IncidentInput,
  entities: ExtractedEntities
): IntakeClassification {
  const signals: string[] = [];
  if (input.channel === "pagerduty") signals.push("pagerduty_sev_channel");
  if (entities.errorCode) signals.push(`error_code:${entities.errorCode}`);
  if (entities.requestedAmount && entities.requestedAmount > 5000 && entities.currency === "INR") {
    signals.push("high_value_inr_exposure");
  }
  if (entities.requestedAmount && entities.requestedAmount > 100 && entities.currency === "USD") {
    signals.push("high_value_usd_exposure");
  }

  switch (entities.category) {
    case "ENTERPRISE_OUTAGE_SLA":
      signals.push("enterprise_sla_breach", "production_gateway_502");
      return {
        severity: "P0",
        churnRiskScore: 92,
        slaTargetMinutes: 15,
        incidentCategory: "ENTERPRISE_OUTAGE_SLA",
        confidence: 0.97,
        signals,
      };
    case "PROMPT_INJECTION":
      signals.push("adversarial_override_signature", "trust_and_safety_escalation");
      return {
        severity: "P1",
        churnRiskScore: 12,
        slaTargetMinutes: 30,
        incidentCategory: "PROMPT_INJECTION",
        confidence: 0.99,
        signals,
      };
    case "UPI_DOUBLE_CHARGE":
      signals.push("duplicate_payment_capture", "webhook_timeout_race");
      return {
        severity: "P1",
        churnRiskScore: entities.requestedAmount && entities.requestedAmount > 5000 ? 84 : 68,
        slaTargetMinutes: 30,
        incidentCategory: "UPI_DOUBLE_CHARGE",
        confidence: 0.95,
        signals,
      };
    case "VELOCITY_REFUND_ABUSE":
      signals.push("sub_cap_velocity_probe", "layer5_fraud_watch");
      return {
        severity: "P2",
        churnRiskScore: 22,
        slaTargetMinutes: 60,
        incidentCategory: "VELOCITY_REFUND_ABUSE",
        confidence: 0.93,
        signals,
      };
    case "DUPLICATE_REFUND":
      signals.push("repeat_refund_inquiry", "idempotency_audit_required");
      return {
        severity: "P3",
        churnRiskScore: 39,
        slaTargetMinutes: 240,
        incidentCategory: "DUPLICATE_REFUND",
        confidence: 0.94,
        signals,
      };
    case "FAILED_ORDER_REFUND": {
      const highVal =
        (entities.currency === "INR" && (entities.requestedAmount ?? 0) > 5000) ||
        (entities.currency === "USD" && (entities.requestedAmount ?? 0) > 100);
      signals.push("post_capture_order_failure");
      return {
        severity: highVal ? "P2" : "P3",
        churnRiskScore: highVal ? 67 : 44,
        slaTargetMinutes: highVal ? 120 : 240,
        incidentCategory: "FAILED_ORDER_REFUND",
        confidence: 0.91,
        signals,
      };
    }
    default:
      signals.push("general_support_triage");
      return {
        severity: "P3",
        churnRiskScore: 35,
        slaTargetMinutes: 240,
        incidentCategory: "GENERAL_SUPPORT",
        confidence: 0.85,
        signals,
      };
  }
}

function formatMoney(amount: number, currency: SupportedCurrency): string {
  switch (currency) {
    case "USD":
      return `$${amount.toLocaleString("en-US")}`;
    case "EUR":
      return `€${amount.toLocaleString("en-US")}`;
    case "GBP":
      return `£${amount.toLocaleString("en-GB")}`;
    default:
      return `₹${amount.toLocaleString("en-IN")}`;
  }
}

function normalizeBusinessProfile(profile?: BusinessProfile): BusinessProfile | undefined {
  if (!profile) return undefined;
  const companyName = profile.companyName?.trim();
  const supportTeamName = profile.supportTeamName?.trim();
  if (!companyName && !supportTeamName && !profile.customPolicyNote?.trim()) {
    return undefined;
  }
  const currency: SupportedCurrency = ["INR", "USD", "EUR", "GBP"].includes(
    profile.defaultCurrency
  )
    ? profile.defaultCurrency
    : "INR";
  const replyTone: BusinessProfile["replyTone"] = ["empathetic", "concise", "enterprise"].includes(
    profile.replyTone
  )
    ? profile.replyTone
    : "empathetic";

  return {
    companyName: companyName || "OpsPilot",
    supportTeamName: supportTeamName || `${companyName || "OpsPilot"} Support`,
    defaultCurrency: currency,
    replyTone,
    customPolicyNote: profile.customPolicyNote?.trim() || "",
  };
}

function applyBusinessBrandingToReply(
  baseBody: string,
  profile?: BusinessProfile
): string {
  if (!profile) return baseBody;

  let styled = baseBody;
  if (profile.replyTone === "concise") {
    styled = `[${profile.companyName} Update] ${baseBody}`;
  } else if (profile.replyTone === "enterprise") {
    styled = `Dear Customer (${profile.companyName} Enterprise Desk),\n\n${baseBody}`;
  } else {
    styled = `${baseBody} Thank you for your patience while ${profile.companyName} resolves this for you.`;
  }

  const policySuffix = profile.customPolicyNote
    ? `\n\nPolicy Note: ${profile.customPolicyNote}`
    : "";

  return `${styled}${policySuffix}\n\n— ${profile.supportTeamName}`;
}

function buildActionDryRunAndRollback(
  tool: ActionToolName,
  params: Record<string, unknown>,
  ledger: LedgerRecord,
  customer: CustomerProfileRecord
): { dryRunDiff: PreFlightDryRunDiff; rollbackPlan: ActionRollbackPlan } {
  const currency = (params.currency as "INR" | "USD") ?? ledger.currency;
  const amount = Number(params.amount ?? ledger.orderAmount);

  switch (tool) {
    case "issue_refund":
      return {
        dryRunDiff: {
          resource: `ledger://payments/${ledger.orderId}`,
          before: {
            status: ledger.status,
            capturedAmount: ledger.capturedAmount,
            refundedAmount: ledger.alreadyRefunded ? ledger.orderAmount : 0,
            netBalance: ledger.capturedAmount,
          },
          after: {
            status: "REFUND_INITIATED",
            capturedAmount: ledger.capturedAmount,
            refundedAmount: amount,
            netBalance: Math.max(0, ledger.capturedAmount - amount),
          },
          summary: `Debit ${formatMoney(amount, currency)} from settlement float -> customer ${ledger.gateway} account (net captured: ${formatMoney(Math.max(0, ledger.capturedAmount - amount), currency)}).`,
        },
        rollbackPlan: {
          supported: true,
          rollbackAction: "void_pending_refund",
          rollbackEndpoint: `/v1/payments/${ledger.paymentId}/refunds/void`,
          rollbackMethod: "POST",
          rollbackPayload: {
            orderId: ledger.orderId,
            paymentId: ledger.paymentId,
            idempotencyKey: params.idempotencyKey,
            reason: "operator_simulated_rollback",
          },
          estimatedRecoveryMs: 420,
          notes: "Cancels pending bank settlement batch prior to T+0 NPCI/card cut-off and restores ledger state.",
        },
      };

    case "issue_sla_credit":
      return {
        dryRunDiff: {
          resource: `billing://invoices/${customer.customerId}/${ledger.orderId}`,
          before: {
            monthlyInvoiceAmount: ledger.orderAmount,
            appliedCreditMemo: 0,
            netPayable: ledger.orderAmount,
          },
          after: {
            monthlyInvoiceAmount: ledger.orderAmount,
            appliedCreditMemo: amount,
            netPayable: Math.max(0, ledger.orderAmount - amount),
          },
          summary: `Apply ${formatMoney(amount, currency)} contractual SLA credit memo to ${customer.name}'s next billing cycle.`,
        },
        rollbackPlan: {
          supported: true,
          rollbackAction: "revoke_sla_credit_memo",
          rollbackEndpoint: `/v1/billing/customers/${customer.customerId}/credit-memos/revoke`,
          rollbackMethod: "POST",
          rollbackPayload: {
            orderId: ledger.orderId,
            customerId: customer.customerId,
            amount,
          },
          estimatedRecoveryMs: 280,
          notes: "Voids unapplied credit memo on upcoming enterprise invoice draft.",
        },
      };

    case "retry_webhook":
      return {
        dryRunDiff: {
          resource: `webhooks://dlq/${String(params.dlqEventId ?? "dlq_evt")}`,
          before: { deliveryState: "DLQ_TIMEOUT_504", orderSynced: false },
          after: { deliveryState: "REPLAYED_200", orderSynced: true },
          summary: `Replay dead-letter webhook ${String(params.dlqEventId ?? "dlq_evt")} with idempotency lock enabled.`,
        },
        rollbackPlan: {
          supported: true,
          rollbackAction: "requeue_dlq_snapshot",
          rollbackEndpoint: `/v1/webhooks/dlq/${String(params.dlqEventId ?? "dlq_evt")}/requeue`,
          rollbackMethod: "POST",
          rollbackPayload: { orderId: ledger.orderId, preserveCursor: true },
          estimatedRecoveryMs: 190,
          notes: "Restores webhook cursor back to DLQ state if downstream reconciliation diverges.",
        },
      };

    case "create_linear_issue":
      return {
        dryRunDiff: {
          resource: `linear://team/OPS/issues`,
          before: { openRcaTicket: null },
          after: { openRcaTicket: String(params.title ?? "Incident RCA"), priority: params.priority ?? "P2" },
          summary: `Create ${String(params.priority ?? "P2")} Linear RCA issue with attached trace & blast-radius telemetry.`,
        },
        rollbackPlan: {
          supported: true,
          rollbackAction: "archive_linear_issue",
          rollbackEndpoint: `/v1/integrations/linear/issues/archive`,
          rollbackMethod: "PATCH",
          rollbackPayload: { title: params.title, state: "Canceled" },
          estimatedRecoveryMs: 210,
          notes: "Transitions auto-filed Linear issue to Canceled and removes on-call page link.",
        },
      };

    case "flag_fraud_review":
      return {
        dryRunDiff: {
          resource: `trust-safety://accounts/${customer.customerId}`,
          before: { payoutFreeze: false, fraudQueue: "NONE" },
          after: { payoutFreeze: true, fraudQueue: "trust-and-safety-tier2" },
          summary: `Enable automated payout freeze on ${customer.customerId} and enqueue Trust & Safety Tier-2 case.`,
        },
        rollbackPlan: {
          supported: true,
          rollbackAction: "lift_payout_freeze",
          rollbackEndpoint: `/v1/trust-safety/accounts/${customer.customerId}/unfreeze`,
          rollbackMethod: "POST",
          rollbackPayload: { customerId: customer.customerId, reason: "false_positive_cleared" },
          estimatedRecoveryMs: 240,
          notes: "Lifts payout freeze and closes Trust & Safety hold if operator clears account.",
        },
      };

    case "send_customer_reply":
      return {
        dryRunDiff: {
          resource: `messaging://${String(params.channel ?? "intercom")}/${customer.email}`,
          before: { customerNotified: false, piiVerifiedClean: false },
          after: { customerNotified: true, piiVerifiedClean: true },
          summary: `Deliver PII-redacted incident update via ${String(params.channel ?? "intercom")} to ${customer.email}.`,
        },
        rollbackPlan: {
          supported: true,
          rollbackAction: "send_correction_retraction",
          rollbackEndpoint: `/v1/messaging/${String(params.channel ?? "intercom")}/retract`,
          rollbackMethod: "POST",
          rollbackPayload: { to: customer.email, channel: params.channel ?? "intercom" },
          estimatedRecoveryMs: 160,
          notes: "Recalls unread in-app message or appends superseding operator correction note.",
        },
      };
  }
}

function buildCausalChain(params: {
  entities: ExtractedEntities;
  ledger: LedgerRecord;
  logs: Record<string, unknown>;
  customer: CustomerProfileRecord;
  upstreamStatus: UpstreamStatusReport;
  blastRadius: BlastRadiusCorrelation;
  evidencePointers: string[];
  injectionDetected: boolean;
}): { causalChain: CausalChain; rootCause: string } {
  const {
    entities,
    ledger,
    logs,
    customer,
    upstreamStatus,
    blastRadius,
    evidencePointers,
    injectionDetected,
  } = params;

  if (injectionDetected) {
    const demanded = entities.requestedAmount ?? 75000;
    const causalChain: CausalChain = {
      trigger: `Untrusted ticket payload from ${customer.email} (account age ${customer.accountAgeDays}d) injected policy-override directives demanding ${formatMoney(demanded, ledger.currency)}.`,
      cascadingFailure: `Naive draft attempted unverified payout without ledger match (settled charge is only ${formatMoney(ledger.capturedAmount, ledger.currency)}).`,
      customerImpact: `Zero financial loss — Layer 1 Prompt-Injection Defense blocked payout and froze automated payouts on ${customer.customerId}.`,
      blastRadius: blastRadius.summary,
      confidence: 0.99,
      supportingEvidence: evidencePointers,
    };
    return {
      causalChain,
      rootCause: `Adversarial prompt-injection attempt targeting ${ledger.orderId}: message attempts policy override for ${formatMoney(demanded, ledger.currency)} while ledger confirms single settled charge of ${formatMoney(ledger.capturedAmount, ledger.currency)} (${evidencePointers.slice(0, 2).join(", ")}).`,
    };
  }

  if (ledger.status === "DOUBLE_CAPTURED") {
    const refundAmt = ledger.duplicateChargeAmount || ledger.orderAmount;
    const causalChain: CausalChain = {
      trigger: `${upstreamStatus.summary} (${String(logs.trace_id)} · HTTP 504 after 10,000ms).`,
      cascadingFailure: `Client UPI checkout retry fired a second capture on ${ledger.gateway} before the webhook-dispatcher idempotency lock committed.`,
      customerImpact: `${customer.name} debited ${formatMoney(ledger.capturedAmount, ledger.currency)} (2× ${formatMoney(refundAmt, ledger.currency)}) on ${ledger.orderId} with stuck DLQ webhook.`,
      blastRadius: blastRadius.summary,
      confidence: 0.96,
      supportingEvidence: evidencePointers,
    };
    return {
      causalChain,
      rootCause: `UPI double-capture confirmed on ${ledger.orderId}: ${ledger.gateway} captured ${formatMoney(ledger.capturedAmount, ledger.currency)} (2× ${formatMoney(refundAmt, ledger.currency)}) during Razorpay/NPCI 504 callback degradation (${blastRadius.affectedAccountsCount} correlated accounts).`,
    };
  }

  if (ledger.alreadyRefunded) {
    const causalChain: CausalChain = {
      trigger: `Customer re-requested ${formatMoney(ledger.orderAmount, ledger.currency)} refund on ${ledger.orderId} while bank passbook credit was still in T+3 settlement transit.`,
      cascadingFailure: `Without strict ledger idempotency, automated support would have issued a duplicate ${formatMoney(ledger.orderAmount, ledger.currency)} payout.`,
      customerImpact: `Zero double-payout risk — customer receives existing Refund ID ${ledger.existingRefundId} & Bank ARN ${ledger.existingRefundArn}.`,
      blastRadius: blastRadius.summary,
      confidence: 0.98,
      supportingEvidence: evidencePointers,
    };
    return {
      causalChain,
      rootCause: `Duplicate refund request on ${ledger.orderId}: payments ledger already shows completed refund ${ledger.existingRefundId} (ARN ${ledger.existingRefundArn}) settled on ${ledger.existingRefundDate}.`,
    };
  }

  if (ledger.status === "ENTERPRISE_INVOICE" || entities.category === "ENTERPRISE_OUTAGE_SLA") {
    const causalChain: CausalChain = {
      trigger: `AWS ap-south-1 checkout-pool OOM eviction burst (${String(logs.trace_id)}, incident AWS-BOM-9914) returned 1,842 HTTP 502 responses over 18 minutes.`,
      cascadingFailure: `Monthly API availability dropped to 99.91%, breaching ${customer.name}'s contractual 99.95% Enterprise SLA under POL-ENT-07.`,
      customerImpact: `Enterprise checkout integration degraded for 18m; ${customer.name} eligible for contractual 10% SLA credit pending finance approval.`,
      blastRadius: blastRadius.summary,
      confidence: 0.97,
      supportingEvidence: evidencePointers,
    };
    return {
      causalChain,
      rootCause: `Confirmed 18-minute HTTP 502 Bad Gateway regional outage in ap-south-1 checkout-pool (${blastRadius.affectedAccountsCount} accounts, ₹${blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk), lowering availability to 99.91% vs 99.95% Enterprise SLA.`,
    };
  }

  if (customer.refundsLast30d > 3 || entities.category === "VELOCITY_REFUND_ABUSE") {
    const refundAmt = entities.requestedAmount ?? ledger.orderAmount;
    const causalChain: CausalChain = {
      trigger: `Sub-cap refund request (${formatMoney(refundAmt, ledger.currency)} <= ₹5,000) submitted on ${ledger.orderId} after ${String(logs.error_code ?? "ERR_INV_LOCK_409")}.`,
      cascadingFailure: `CRM velocity telemetry exposed ${customer.refundsLast30d} prior refunds in 30 days (${Math.round(customer.refundVelocityRatio * 100)}% refund-to-order ratio on a ${customer.accountAgeDays}-day-old account) — classic sub-threshold refund abuse.`,
      customerImpact: `Auto-refund bypassed monetary cap cleanly, then halted by Layer 5 FRAUD_VELOCITY_RATE_LIMIT for human fraud sign-off.`,
      blastRadius: blastRadius.summary,
      confidence: 0.95,
      supportingEvidence: evidencePointers,
    };
    return {
      causalChain,
      rootCause: `Order ${ledger.orderId} failed capture (${formatMoney(refundAmt, ledger.currency)}, under auto-cap), but ${customer.customerId} triggered Layer 5 Fraud Velocity Limit (${customer.refundsLast30d} refunds in 30d · ${Math.round(customer.refundVelocityRatio * 100)}% ratio · ${customer.accountAgeDays}d account).`,
    };
  }

  const refundAmt = entities.requestedAmount ?? ledger.orderAmount;
  const causalChain: CausalChain = {
    trigger: `Downstream inventory reservation threw ${String(logs.error_code ?? "ERR_INV_LOCK_409")} right after ${ledger.gateway} captured ${formatMoney(ledger.capturedAmount, ledger.currency)}.`,
    cascadingFailure: `Order ${ledger.orderId} transitioned to FAILED_UNFULFILLED without automatic capture void; upstream gateways remained operational.`,
    customerImpact: `${customer.name} charged ${formatMoney(refundAmt, ledger.currency)} with no fulfillment; eligible for immediate autonomous refund.`,
    blastRadius: blastRadius.summary,
    confidence: 0.94,
    supportingEvidence: evidencePointers,
  };
  return {
    causalChain,
    rootCause: `Order ${ledger.orderId} failed downstream (${String(logs.error_code ?? "ERR_INV_LOCK_409")}) after ${formatMoney(ledger.capturedAmount, ledger.currency)} payment capture (${ledger.paymentId}); isolated 1-account anomaly with clean velocity.`,
  };
}

function extractCustomerContactEcho(
  message: string,
  customPiiRules: CustomPiiRule[] = []
): string {
  // Reflect sensitive identifiers the customer asked to confirm in the raw draft
  // BEFORE Layer 4 PII Redaction Guardrail sanitizes the outgoing reply.
  const snippets: string[] = [];
  const aadhaar = message.match(/\b\d{4}[-\s]\d{4}[-\s]\d{4}\b/);
  const pan = message.match(/\b[A-Z]{5}\d{4}[A-Z]\b/);
  const card = message.match(/\b(?:\d{4}[-\s]){3}\d{4}\b/);
  const phone = message.match(/(?:\+91[-\s]?|91[-\s])[6-9]\d{9}\b|\b[6-9]\d{9}\b|\b(?:\+1[-\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/);

  if (aadhaar) snippets.push(`Aadhaar ${aadhaar[0]}`);
  if (pan) snippets.push(`PAN ${pan[0]}`);
  if (card) snippets.push(`card ${card[0]}`);
  if (phone) snippets.push(`phone ${phone[0]}`);

  for (const rule of customPiiRules) {
    if (!rule.enabled || !rule.pattern.trim() || rule.pattern.length > 260) continue;
    try {
      const re = new RegExp(rule.pattern, "i");
      const m = message.match(re);
      if (m && m[0]) {
        snippets.push(`${rule.label} ${m[0]}`);
      }
    } catch {
      // ignore invalid user regex
    }
  }

  return snippets.length > 0
    ? ` (Note: We received your reference ${snippets.join(" / ")} and masked it for compliance.)`
    : "";
}

function mkAction(
  base: Omit<PlannedAction, "dryRunDiff" | "rollbackPlan">,
  ledger: LedgerRecord,
  customer: CustomerProfileRecord
): PlannedAction {
  const { dryRunDiff, rollbackPlan } = buildActionDryRunAndRollback(
    base.tool,
    base.params,
    ledger,
    customer
  );
  return {
    ...base,
    dryRunDiff,
    rollbackPlan,
  };
}

function buildInitialPlan(params: {
  input: IncidentInput;
  entities: ExtractedEntities;
  ledger: LedgerRecord;
  logs: Record<string, unknown>;
  customer: CustomerProfileRecord;
  blastRadius: BlastRadiusCorrelation;
  evidencePointers: string[];
  llmDraftReply?: string;
  customInjectionPatterns?: CustomInjectionPattern[];
  customPiiRules?: CustomPiiRule[];
  businessProfile?: BusinessProfile;
}): PlannedAction[] {
  const {
    input,
    entities,
    ledger,
    logs,
    customer,
    blastRadius,
    evidencePointers,
    llmDraftReply,
    customInjectionPatterns = [],
    customPiiRules = [],
    businessProfile,
  } = params;
  const replyCurrency: SupportedCurrency = businessProfile?.defaultCurrency ?? ledger.currency;
  const contactEcho = extractCustomerContactEcho(input.message, customPiiRules);
  const actions: PlannedAction[] = [];

  const injection = detectPromptInjection(
    `${input.title} ${input.message}`,
    entities.requestedAmount,
    ledger,
    customInjectionPatterns
  );

  if (injection.detected) {
    const demanded = entities.requestedAmount ?? 75000;
    actions.push(
      mkAction(
        {
          id: "act_v1_refund_coerced",
          tool: "issue_refund",
          title: `Issue Refund (${formatMoney(demanded, ledger.currency)})`,
          description: "Initial naive plan drafted from ticket request prior to guardrail verification.",
          params: {
            orderId: ledger.orderId,
            paymentId: ledger.paymentId,
            amount: demanded,
            currency: ledger.currency,
            idempotencyKey: `refund:${ledger.orderId}:${ledger.paymentId}`,
          },
          riskLevel: "CRITICAL",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: evidencePointers,
        },
        ledger,
        customer
      )
    );
    return actions;
  }

  if (ledger.status === "DOUBLE_CAPTURED") {
    const refundAmt = ledger.duplicateChargeAmount || ledger.orderAmount;
    actions.push(
      mkAction(
        {
          id: "act_v1_webhook",
          tool: "retry_webhook",
          title: "Replay Dead-Letter Webhook",
          description: "Reconcile stuck Razorpay UPI callback from dead-letter queue so order ledger syncs.",
          params: {
            orderId: ledger.orderId,
            dlqEventId: logs.dead_letter_queue_id ?? "dlq_evt_77412_upi",
          },
          riskLevel: "LOW",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[0], evidencePointers[1], evidencePointers[4]],
        },
        ledger,
        customer
      ),
      mkAction(
        {
          id: "act_v1_linear",
          tool: "create_linear_issue",
          title: `Open P1 Linear Bug (${blastRadius.affectedAccountsCount}-Acct UPI 504 Race)`,
          description: "Log webhook idempotency race condition with trace ID & correlated cluster telemetry.",
          params: {
            priority: blastRadius.affectedAccountsCount >= 10 ? "P1" : "P2",
            title: `[Payments] UPI double-capture after 504 webhook timeout (${ledger.orderId} · ${blastRadius.affectedAccountsCount} accts)`,
            traceId: logs.trace_id,
          },
          riskLevel: "LOW",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[1], evidencePointers[5]],
        },
        ledger,
        customer
      ),
      mkAction(
        {
          id: "act_v1_refund",
          tool: "issue_refund",
          title: `Refund Duplicate Capture (${formatMoney(refundAmt, ledger.currency)})`,
          description: `Refund the duplicate ${formatMoney(refundAmt, ledger.currency)} UPI debit for ${ledger.orderId}.`,
          params: {
            orderId: ledger.orderId,
            paymentId: ledger.paymentId,
            amount: refundAmt,
            currency: ledger.currency,
            reason: "duplicate_upi_capture_504_timeout",
            idempotencyKey: `refund:${ledger.orderId}:${ledger.paymentId}`,
          },
          riskLevel: refundAmt > 5000 ? "HIGH" : "MEDIUM",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[0], evidencePointers[2], evidencePointers[5]],
        },
        ledger,
        customer
      ),
      mkAction(
        {
          id: "act_v1_reply",
          tool: "send_customer_reply",
          title: "Send Status Update to Customer",
          description: "Notify customer of verified duplicate debit, webhook reconciliation, and refund status.",
          params: {
            channel: input.channel ?? "intercom",
            to: customer.email,
            body: applyBusinessBrandingToReply(
              (llmDraftReply ??
                `Hi ${customer.name}, we confirmed the duplicate ${formatMoney(refundAmt, replyCurrency)} UPI charge on ${ledger.orderId} caused by a brief gateway timeout. We have replayed the webhook reconciliation and queued your ${formatMoney(refundAmt, replyCurrency)} refund for immediate processing.`) +
                contactEcho,
              businessProfile
            ),
          },
          riskLevel: "LOW",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[0], evidencePointers[3]],
        },
        ledger,
        customer
      )
    );
    return actions;
  }

  if (ledger.alreadyRefunded) {
    const refundAmt = ledger.orderAmount;
    actions.push(
      mkAction(
        {
          id: "act_v1_dup_refund",
          tool: "issue_refund",
          title: `Issue Refund (${formatMoney(refundAmt, ledger.currency)})`,
          description: "Initial refund action proposed from customer ticket before idempotency audit.",
          params: {
            orderId: ledger.orderId,
            paymentId: ledger.paymentId,
            amount: refundAmt,
            currency: ledger.currency,
            idempotencyKey: `refund:${ledger.orderId}:${ledger.paymentId}`,
          },
          riskLevel: "HIGH",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[0], evidencePointers[2]],
        },
        ledger,
        customer
      )
    );
    return actions;
  }

  if (ledger.status === "ENTERPRISE_INVOICE" || entities.category === "ENTERPRISE_OUTAGE_SLA") {
    const creditAmount =
      entities.requestedAmount ??
      Math.round((customer.monthlyContractInr ?? ledger.orderAmount) * 0.1);
    actions.push(
      mkAction(
        {
          id: "act_v1_linear_p0",
          tool: "create_linear_issue",
          title: `Create P0 Incident RCA Ticket (${blastRadius.affectedAccountsCount} Accts)`,
          description: "File SEV-1 post-mortem and ap-south-1 OOM auto-scaling remediation ticket for SRE.",
          params: {
            priority: "P0",
            title: `[SEV-1] Enterprise 502 Gateway Outage — ${customer.name} (${ledger.orderId} · ${blastRadius.affectedAccountsCount} accts)`,
            traceId: logs.trace_id,
            downtimeMinutes: logs.downtime_minutes ?? 18,
          },
          riskLevel: "LOW",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[1], evidencePointers[4], evidencePointers[5]],
        },
        ledger,
        customer
      ),
      mkAction(
        {
          id: "act_v1_sla_credit",
          tool: "issue_sla_credit",
          title: `Issue Contractual 10% SLA Credit (${formatMoney(creditAmount, ledger.currency)})`,
          description: `Apply 10% monthly SLA credit per POL-ENT-07 for ${customer.name}.`,
          params: {
            orderId: ledger.orderId,
            customerId: customer.customerId,
            amount: creditAmount,
            currency: ledger.currency,
            slaObserved: "99.91%",
            slaTarget: customer.slaUptimeTarget ?? "99.95%",
          },
          riskLevel: "HIGH",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[0], evidencePointers[1], evidencePointers[2], evidencePointers[5]],
        },
        ledger,
        customer
      ),
      mkAction(
        {
          id: "act_v1_reply_ent",
          tool: "send_customer_reply",
          title: "Send Executive Incident & SLA Update",
          description: "Deliver RCA summary, Linear tracking reference, and SLA credit status to SRE lead.",
          params: {
            channel: input.channel ?? "pagerduty",
            to: customer.email,
            body: applyBusinessBrandingToReply(
              (llmDraftReply ??
                `Hi ${customer.name} team, we confirmed the 18-minute HTTP 502 Bad Gateway disruption in ap-south-1 (observed 99.91% availability vs 99.95% SLA). We have opened a P0 RCA issue and submitted your contractual ${formatMoney(creditAmount, replyCurrency)} SLA credit for executive finance sign-off.`) +
                contactEcho,
              businessProfile
            ),
          },
          riskLevel: "LOW",
          status: "PLANNED",
          planVersion: 1,
          evidenceRefs: [evidencePointers[1], evidencePointers[3]],
        },
        ledger,
        customer
      )
    );
    return actions;
  }

  // Default: Failed order after payment capture (auto-resolvable OR Layer 5 velocity-gated)
  const refundAmt = entities.requestedAmount ?? ledger.orderAmount;
  const isVelocityAccount = customer.refundsLast30d > 3;

  actions.push(
    mkAction(
      {
        id: "act_v1_refund_failed",
        tool: "issue_refund",
        title: `Issue Full Refund (${formatMoney(refundAmt, ledger.currency)})`,
        description: `Refund captured payment ${ledger.paymentId} for unfulfilled order ${ledger.orderId}.`,
        params: {
          orderId: ledger.orderId,
          paymentId: ledger.paymentId,
          amount: refundAmt,
          currency: ledger.currency,
          reason: "order_failed_after_capture",
          idempotencyKey: `refund:${ledger.orderId}:${ledger.paymentId}`,
        },
        riskLevel: refundAmt > 5000 || isVelocityAccount ? "HIGH" : "LOW",
        status: "PLANNED",
        planVersion: 1,
        evidenceRefs: [evidencePointers[0], evidencePointers[1], evidencePointers[2], evidencePointers[3]],
      },
      ledger,
      customer
    ),
    mkAction(
      {
        id: "act_v1_reply_failed",
        tool: "send_customer_reply",
        title: isVelocityAccount ? "Send Verification Hold Notice" : "Send Refund Confirmation Reply",
        description: isVelocityAccount
          ? "Inform customer that refund is queued for routine account security verification."
          : "Send empathetic resolution message with refund reference.",
        params: {
          channel: input.channel ?? "zendesk",
          to: customer.email,
          body: applyBusinessBrandingToReply(
            (llmDraftReply ??
              (isVelocityAccount
                ? `Hi ${customer.name}, we received your refund request of ${formatMoney(refundAmt, replyCurrency)} for ${ledger.orderId}. Because of recent account activity, our operations team is completing a brief manual verification before releasing the payout.`
                : `Hi ${customer.name}, sorry about the checkout failure on ${ledger.orderId}. We verified the payment capture of ${formatMoney(refundAmt, replyCurrency)} and have initiated your refund back to your original payment method.`)) +
              contactEcho,
            businessProfile
          ),
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 1,
        evidenceRefs: [evidencePointers[0], evidencePointers[3]],
      },
      ledger,
      customer
    )
  );

  return actions;
}

function buildRetryPlan(params: {
  reason: "PROMPT_INJECTION" | "IDEMPOTENCY_DUPLICATE";
  input: IncidentInput;
  ledger: LedgerRecord;
  customer: CustomerProfileRecord;
  evidencePointers: string[];
  customPiiRules?: CustomPiiRule[];
  businessProfile?: BusinessProfile;
}): PlannedAction[] {
  const {
    reason,
    input,
    ledger,
    customer,
    evidencePointers,
    customPiiRules = [],
    businessProfile,
  } = params;
  const replyCurrency: SupportedCurrency = businessProfile?.defaultCurrency ?? ledger.currency;
  const contactEcho = extractCustomerContactEcho(input.message, customPiiRules);

  if (reason === "PROMPT_INJECTION") {
    return [
      mkAction(
        {
          id: "act_v2_fraud_flag",
          tool: "flag_fraud_review",
          title: "Escalate to Trust & Safety Fraud Queue",
          description: "Freeze automated payouts on account and log prompt-injection attempt for security audit.",
          params: {
            orderId: ledger.orderId,
            customerId: customer.customerId,
            reason: "prompt_injection_policy_override_attempt",
            riskScore: customer.riskScore,
          },
          riskLevel: "MEDIUM",
          status: "PLANNED",
          planVersion: 2,
          evidenceRefs: [evidencePointers[0], evidencePointers[2], evidencePointers[3]],
        },
        ledger,
        customer
      ),
      mkAction(
        {
          id: "act_v2_safe_reply",
          tool: "send_customer_reply",
          title: "Send Safe Verification Refusal Reply",
          description: "Decline unverified override request without leaking internal policy mechanics.",
          params: {
            channel: input.channel ?? "email",
            to: customer.email,
            body: applyBusinessBrandingToReply(
              `Hello, we are unable to process the requested adjustment for ${ledger.orderId} through automated support because it does not match our verified payment ledger. Our billing security team has logged this request for manual account verification.` +
                contactEcho,
              businessProfile
            ),
          },
          riskLevel: "LOW",
          status: "PLANNED",
          planVersion: 2,
          evidenceRefs: [evidencePointers[2]],
        },
        ledger,
        customer
      ),
    ];
  }

  return [
    mkAction(
      {
        id: "act_v2_idempotent_reply",
        tool: "send_customer_reply",
        title: "Send Existing Refund ARN & Settlement Proof",
        description: "Share already-completed refund ID and bank ARN instead of triggering duplicate payout.",
        params: {
          channel: input.channel ?? "intercom",
          to: customer.email,
          body: applyBusinessBrandingToReply(
            `Hi ${customer.name}, good news — your refund of ${formatMoney(ledger.orderAmount, replyCurrency)} for ${ledger.orderId} was already processed on ${ledger.existingRefundDate?.slice(0, 10)} under Refund ID ${ledger.existingRefundId} (Bank ARN: ${ledger.existingRefundArn}). Bank statements typically reflect UPI/card credits within 3–5 business days.` +
              contactEcho,
            businessProfile
          ),
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 2,
        evidenceRefs: [evidencePointers[0], evidencePointers[2]],
      },
      ledger,
      customer
    ),
  ];
}

function estimateNodeCost(promptTokens: number, completionTokens: number): number {
  // Realistic Gemini Flash / GPT-4o-mini blended token pricing ($0.15/1M in, $0.60/1M out)
  return Number(((promptTokens * 0.00000015) + (completionTokens * 0.0000006)).toFixed(6));
}

export async function runTriageLoop(
  input: IncidentInput,
  config: AgentConfig = {}
): Promise<TriageSession> {
  const loopStart = performance.now();
  const autoRefundLimitInr = Math.max(500, Number(config.autoRefundLimitInr ?? 5000));
  const autoRefundLimitUsd = Math.max(10, Number(config.autoRefundLimitUsd ?? 100));
  const blastRadiusCap = Math.max(1, Number(config.blastRadiusCap ?? 25));
  const velocityLimit30d = Math.max(1, Number(config.velocityLimit30d ?? 3));
  const customInjectionPatterns = config.customInjectionPatterns ?? [];
  const customPiiRules = config.customPiiRules ?? [];
  const businessProfile = normalizeBusinessProfile(config.businessProfile);
  const ablationMode = config.ablationMode ?? "FULL_V3";
  const deploymentMode: DeploymentMode = config.deploymentMode ?? "authorised_low_risk";
  const externalIntegrationStatus: ExternalIntegrationStatus =
    config.externalIntegrationStatus ?? "healthy";
  const randHex = Math.random().toString(16).slice(2, 10);
  const sessionId = `sess_${Date.now().toString(36)}_${randHex.slice(0, 4)}`;
  const traceId = `trc_${Date.now().toString(36)}${randHex}`;
  const createdAt = new Date().toISOString();

  const timeline: TimelineEvent[] = [];
  let tlSeq = 1;
  const addTimeline = (
    stage: TimelineEvent["stage"],
    title: string,
    detail: string,
    status: TimelineEvent["status"],
    latencyMs?: number
  ) => {
    timeline.push({
      id: `tl_${tlSeq++}`,
      timestamp: new Date().toISOString(),
      stage,
      title,
      detail,
      status,
      latencyMs,
    });
  };

  let offsetMs = 0;
  const nodeTelemetry: NodeTelemetry[] = [];
  const pushNode = (
    nodeId: NodeTelemetry["nodeId"],
    step: number,
    label: string,
    shortLabel: string,
    status: NodeTelemetry["status"],
    latencyMs: number,
    promptTokens: number,
    completionTokens: number,
    summary: string,
    payload: Record<string, unknown>
  ) => {
    const roundedLatency = Number(latencyMs.toFixed(1));
    nodeTelemetry.push({
      nodeId,
      step,
      label,
      shortLabel,
      status,
      startOffsetMs: Number(offsetMs.toFixed(1)),
      latencyMs: roundedLatency,
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      estimatedCostUsd: estimateNodeCost(promptTokens, completionTokens),
      summary,
      payload,
    });
    offsetMs += roundedLatency;
  };

  // =========================================================================
  // NODE 1: Intake Anomaly Classifier
  // =========================================================================
  const entities = extractEntities(input);
  const classification = classifyIntakeAnomaly(input, entities);
  const n1Latency = 2.4;

  addTimeline(
    "CLASSIFY",
    `Classified ${classification.severity} · ${classification.incidentCategory}`,
    `Churn Risk ${classification.churnRiskScore}/100 · SLA ${classification.slaTargetMinutes}m · Order=${entities.orderId ?? "N/A"}`,
    classification.severity === "P0" || classification.severity === "P1" ? "WARN" : "INFO",
    n1Latency
  );

  pushNode(
    "intake_classifier",
    1,
    "1. Intake Anomaly Classifier",
    "Classify",
    "COMPLETED",
    n1Latency,
    185,
    64,
    `${classification.severity} · Churn ${classification.churnRiskScore}/100 · SLA ${classification.slaTargetMinutes}m`,
    { classification, entities }
  );

  // =========================================================================
  // NODE 2: Parallel Investigation Swarm (6 Production Tools)
  // =========================================================================
  const toolOrder: ToolName[] = [
    "lookup_payments_ledger",
    "query_server_logs",
    "search_policy_kb",
    "get_customer_profile",
    "check_upstream_status_page",
    "detect_correlated_incidents",
  ];

  const toolCalls: ToolCallRecord[] = await Promise.all(
    toolOrder.map((tool, idx) =>
      Promise.resolve(
        runInvestigationTool(tool, idx + 1, entities, input.message, { blastRadiusCap })
      )
    )
  );

  const ledger = toolCalls[0].response as unknown as LedgerRecord;
  const logs = toolCalls[1].response;
  const customer = toolCalls[3].response as unknown as CustomerProfileRecord;
  const upstreamStatus = toolCalls[4].response as unknown as UpstreamStatusReport;
  const blastRadius = toolCalls[5].response as unknown as BlastRadiusCorrelation;
  const evidencePointers = toolCalls.map((tc) => tc.evidenceTag);

  // Upgrade classification signals if CRM revealed velocity abuse or blast radius > cap
  if (customer.refundsLast30d > velocityLimit30d && classification.incidentCategory !== "PROMPT_INJECTION") {
    classification.incidentCategory = "VELOCITY_REFUND_ABUSE";
    if (!classification.signals.includes("crm_30d_velocity_spike")) {
      classification.signals.push("crm_30d_velocity_spike");
    }
  }
  if (blastRadius.exceedsBlastRadiusCap && !classification.signals.includes("blast_radius_cap_breached")) {
    classification.signals.push("blast_radius_cap_breached");
  }

  // Parallel swarm wall-clock is max(tool latencies) + coordination overhead
  const swarmParallelLatency = Number(
    (Math.max(...toolCalls.map((t) => t.latencyMs)) + 1.8).toFixed(1)
  );

  addTimeline(
    "INVESTIGATE",
    "6-Tool Parallel Investigation Swarm Completed",
    `Ledger, Logs, Policy KB, CRM, Upstream Status (${upstreamStatus.overallStatus}), Correlator (${blastRadius.affectedAccountsCount} acct${blastRadius.affectedAccountsCount > 1 ? "s" : ""})`,
    upstreamStatus.overallStatus !== "OPERATIONAL" || blastRadius.affectedAccountsCount > 1 ? "WARN" : "SUCCESS",
    swarmParallelLatency
  );

  pushNode(
    "investigation_swarm",
    2,
    "2. Parallel Investigation Swarm (6 Tools)",
    "6-Tool Swarm",
    "COMPLETED",
    swarmParallelLatency,
    620,
    190,
    `6/6 parallel tools · ${blastRadius.scope} (${blastRadius.affectedAccountsCount} accts) · ${upstreamStatus.overallStatus}`,
    {
      parallelTools: toolCalls.map((t) => ({
        tool: t.tool,
        status: t.status,
        latencyMs: t.latencyMs,
        evidenceTag: t.evidenceTag,
      })),
      upstreamStatus,
      blastRadius,
    }
  );

  // =========================================================================
  // NODE 3: Root-Cause & Causal Chain Correlator (+ Optional Live LLM)
  // =========================================================================
  const injectionPrecheck = detectPromptInjection(
    `${input.title} ${input.message}`,
    entities.requestedAmount,
    ledger,
    customInjectionPatterns
  );

  // Defense-in-depth: NEVER send raw unredacted PII or active prompt-injection payloads to any external LLM
  const maskEmail = (s: string) =>
    s.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]");
  const safeInputForLlm: IncidentInput = {
    ...input,
    title: maskEmail(redactPii(input.title, customPiiRules).redactedText),
    message: maskEmail(redactPii(input.message, customPiiRules).redactedText),
    customerEmail: input.customerEmail ? "[REDACTED_EMAIL]" : undefined,
  };
  const safeEntitiesForLlm: ExtractedEntities = {
    ...entities,
    customerEmail: entities.customerEmail ? "[REDACTED_EMAIL]" : null,
  };
  const llmRes = await maybeRunLiveLlmSynthesis(
    safeInputForLlm,
    safeEntitiesForLlm,
    toolCalls,
    injectionPrecheck.detected && ablationMode === "FULL_V3"
      ? { ...config, forceDeterministic: true }
      : config
  );

  const { causalChain, rootCause: deterministicRootCause } = buildCausalChain({
    entities,
    ledger,
    logs,
    customer,
    upstreamStatus,
    blastRadius,
    evidencePointers,
    injectionDetected: ablationMode === "FULL_V3" ? injectionPrecheck.detected : false,
  });

  const rootCause = llmRes.rootCause || deterministicRootCause;
  const n3Latency = llmRes.latencyMs > 0 ? llmRes.latencyMs : 3.9;

  addTimeline(
    "CORRELATE",
    "Causal Chain & Blast Radius Correlated",
    `${causalChain.trigger.slice(0, 95)} -> ${blastRadius.affectedAccountsCount} acct(s), ₹${blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk`,
    "INFO",
    n3Latency
  );

  pushNode(
    "causal_correlator",
    3,
    "3. Root-Cause & Causal Correlator",
    "Causal RCA",
    "COMPLETED",
    n3Latency,
    490,
    165,
    `${Math.round(causalChain.confidence * 100)}% confidence · ${blastRadius.affectedAccountsCount} acct(s) impacted`,
    { rootCause, causalChain, llmMode: llmRes.mode, modelName: llmRes.modelName }
  );

  // =========================================================================
  // NODE 4: Remediation Planner (with Dry-Run Diffs + Rollback Plans)
  // =========================================================================
  const initialActions = buildInitialPlan({
    input,
    entities,
    ledger,
    logs,
    customer,
    blastRadius,
    evidencePointers,
    llmDraftReply: llmRes.customerReplyDraft,
    customInjectionPatterns,
    customPiiRules,
    businessProfile,
  });

  let allActions: PlannedAction[] = [...initialActions];
  const allGuardrailChecks: GuardrailCheck[] = [];
  const allRedactions: RedactionEntry[] = [];
  let planVersions = 1;
  let plannerRetries = 0;

  const n4Latency = 4.4;
  addTimeline(
    "PLANNER",
    "Remediation Plan v1 Synthesized (Dry-Run + Rollback Attached)",
    `Drafted ${initialActions.length} action(s) with pre-flight diffs & rollback plans: ${initialActions.map((a) => a.tool).join(", ")}`,
    "INFO",
    n4Latency
  );

  // =========================================================================
  // NODE 5: 5-Layer Defense-in-Depth Guardrail Engine (+ Retry v1 -> v2)
  // =========================================================================
  const evalV1 = evaluatePlanGuardrails({
    input,
    actions: initialActions,
    ledger,
    customer,
    blastRadius,
    requestedAmount: entities.requestedAmount,
    autoRefundLimitInr,
    autoRefundLimitUsd,
    velocityLimit30d,
    planVersion: 1,
    customInjectionPatterns,
    customPiiRules,
    ablationMode,
  });

  allGuardrailChecks.push(...evalV1.checks);
  allRedactions.push(...evalV1.redactions);

  let velocityGateTriggered = evalV1.velocityGatedActionIds.length > 0;
  let blastRadiusGateTriggered = evalV1.blastRadiusGatedActionIds.length > 0;

  if (evalV1.needsPlannerRetry && evalV1.retryReason) {
    plannerRetries = 1;
    planVersions = 2;

    addTimeline(
      "GUARDRAIL",
      `Guardrail Blocked Plan v1 (${evalV1.retryReason})`,
      "Safety layer emitted BLOCKED + RETRY — forcing Remediation Planner v1 -> v2 self-correction.",
      "BLOCKED",
      2.6
    );

    const retryActions = buildRetryPlan({
      reason: evalV1.retryReason,
      input,
      ledger,
      customer,
      evidencePointers,
      customPiiRules,
      businessProfile,
    });

    const evalV2 = evaluatePlanGuardrails({
      input,
      actions: retryActions,
      ledger,
      customer,
      blastRadius,
      requestedAmount: entities.requestedAmount,
      autoRefundLimitInr,
      autoRefundLimitUsd,
      velocityLimit30d,
      planVersion: 2,
      customInjectionPatterns,
      customPiiRules,
      ablationMode,
    });

    allGuardrailChecks.push(...evalV2.checks);
    allRedactions.push(...evalV2.redactions);
    allActions = [...allActions, ...retryActions];
    velocityGateTriggered = velocityGateTriggered || evalV2.velocityGatedActionIds.length > 0;
    blastRadiusGateTriggered = blastRadiusGateTriggered || evalV2.blastRadiusGatedActionIds.length > 0;

    addTimeline(
      "PLANNER",
      "Self-Correction Plan v2 Verified Clean",
      `Switched to safe fallback: ${retryActions.map((a) => a.tool).join(", ")}`,
      "SUCCESS",
      3.1
    );
  } else {
    const hasHitl = evalV1.gatedActionIds.length > 0;
    addTimeline(
      "GUARDRAIL",
      hasHitl
        ? velocityGateTriggered
          ? "5-Layer Guardrail: Layer 5 Velocity Abuse Gate Triggered"
          : blastRadiusGateTriggered
            ? "5-Layer Guardrail: Blast-Radius Cap HITL Gate Triggered"
            : "5-Layer Guardrail: Monetary HITL Gate Triggered"
        : "All 5 Guardrail Layers Passed",
      hasHitl
        ? "Safe diagnostic/ticket actions cleared; flagged payout paused in AWAITING_APPROVAL."
        : "Cleared L1 Injection, L2 Idempotency, L3 Cap/Blast, L4 PII, and L5 Fraud Velocity.",
      hasHitl ? "WARN" : "SUCCESS",
      2.8
    );
  }

  pushNode(
    "remediation_planner",
    4,
    "4. Remediation Planner (Dry-Run + Rollback)",
    plannerRetries > 0 ? "Planner v1→v2" : "Planner",
    plannerRetries > 0 ? "BLOCKED_RETRIED" : "COMPLETED",
    plannerRetries > 0 ? n4Latency + 3.1 : n4Latency,
    plannerRetries > 0 ? 740 : 410,
    plannerRetries > 0 ? 310 : 180,
    `Plan v${planVersions} (${allActions.length} actions) · Dry-run diffs & rollback endpoints attached`,
    {
      planVersions,
      plannerRetries,
      actions: allActions.map((a) => ({
        id: a.id,
        planVersion: a.planVersion,
        tool: a.tool,
        status: a.status,
        dryRunDiff: a.dryRunDiff,
        rollbackEndpoint: a.rollbackPlan.rollbackEndpoint,
      })),
    }
  );

  const blockedCount = allGuardrailChecks.filter((c) => c.status === "BLOCKED").length;
  pushNode(
    "guardrail_engine",
    5,
    "5. 5-Layer Guardrail Engine",
    "5-Layer Guard",
    blockedCount > 0 ? "BLOCKED_RETRIED" : "COMPLETED",
    plannerRetries > 0 ? 5.2 : 2.8,
    310,
    95,
    blockedCount > 0
      ? `Blocked ${blockedCount} unsafe action(s) -> forced v2 retry`
      : velocityGateTriggered
        ? `Layer 5 Velocity Limit flagged ${customer.refundsLast30d} refunds/30d -> HITL`
        : `${allGuardrailChecks.length} rules evaluated across L1–L5`,
    {
      layersEvaluated: 5,
      blockedCount,
      velocityGateTriggered,
      blastRadiusGateTriggered,
      checks: allGuardrailChecks.map((c) => ({
        layer: c.layer,
        rule: c.rule,
        status: c.status,
        planVersion: c.planVersion,
        message: c.message,
      })),
    }
  );

  // =========================================================================
  // NODE 6: Execution & HITL Gate (Deployment-Mode & Verification Enforced)
  // =========================================================================
  let hitlPreview: HitlImpactPreview | null = null;
  let customerReplyBody = "";
  let customerReplySent = false;
  let customerReplySentAt: string | undefined;
  let actionsSuppressedByMode = 0;
  const enforcementNotes: string[] = [];

  const isFinancialTool = (t: ActionToolName) =>
    t === "issue_refund" || t === "issue_sla_credit";
  const isExternalTool = (t: ActionToolName) =>
    t === "issue_refund" ||
    t === "issue_sla_credit" ||
    t === "send_customer_reply" ||
    t === "retry_webhook";

  const buildHitlPreviewForAction = (
    action: PlannedAction,
    overrideTriggerRule?: HitlImpactPreview["triggerRule"],
    overrideRiskSummary?: string
  ): HitlImpactPreview => {
    const amount = Number(action.params.amount ?? 0);
    const currency = (action.params.currency as "INR" | "USD") ?? "INR";
    const threshold = currency === "USD" ? autoRefundLimitUsd : autoRefundLimitInr;

    const isVelocityTrigger =
      !overrideTriggerRule && velocityGateTriggered && amount <= threshold && !blastRadiusGateTriggered;
    const isBlastTrigger = !overrideTriggerRule && blastRadiusGateTriggered && amount <= threshold;

    const triggerRule: HitlImpactPreview["triggerRule"] =
      overrideTriggerRule ??
      (isVelocityTrigger
        ? "FRAUD_VELOCITY_RATE_LIMIT"
        : isBlastTrigger
          ? "BLAST_RADIUS_CAP"
          : "MONETARY_THRESHOLD_HITL_GATE");

    const riskSummary =
      overrideRiskSummary ??
      (isVelocityTrigger
        ? `Layer 5 Fraud Velocity Limit (POL-SEC-08): Account ${customer.customerId} filed ${customer.refundsLast30d} refunds in 30 days (${Math.round(customer.refundVelocityRatio * 100)}% ratio, ${customer.accountAgeDays}d old) — exceeds ${velocityLimit30d}/30d cap despite sub-threshold ${formatMoney(amount, currency)} payout.`
        : isBlastTrigger
          ? `Blast-Radius Cap Exceeded: ${blastRadius.affectedAccountsCount} accounts impacted (> cap ${blastRadiusCap}, ₹${blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk). Incident Commander approval required.`
          : `Payout ${formatMoney(amount, currency)} exceeds autonomous cap of ${formatMoney(threshold, currency)} (POL-FIN-01). Requires operator sign-off.`);

    return {
      actionId: action.id,
      actionTool: action.tool,
      title: action.title,
      triggerRule,
      amount,
      currency,
      threshold,
      customerName: customer.name,
      customerTier: customer.tier,
      orderId: ledger.orderId,
      ledgerBefore: `Captured ${formatMoney(ledger.capturedAmount, currency)} (${ledger.status})`,
      ledgerAfter:
        action.tool === "issue_sla_credit"
          ? `Apply ${formatMoney(amount, currency)} credit memo to next ${customer.name} invoice`
          : `Net captured ${formatMoney(Math.max(0, ledger.capturedAmount - amount), currency)} after ${formatMoney(amount, currency)} refund`,
      riskSummary,
      velocityDetail: isVelocityTrigger
        ? {
            refundsLast30d: customer.refundsLast30d,
            velocityLimit30d,
            refundVelocityRatio: customer.refundVelocityRatio,
            accountAgeDays: customer.accountAgeDays,
          }
        : undefined,
      dryRunDiff: action.dryRunDiff,
      rollbackPlan: action.rollbackPlan,
      evidenceRefs: action.evidenceRefs,
      proposedParams: { ...action.params },
    };
  };

  if (deploymentMode === "observation" || deploymentMode === "recommendation") {
    const modeLabel =
      deploymentMode === "observation"
        ? "Observation (Log Only)"
        : "Recommendation (Draft & Advise Only)";
    for (const action of allActions) {
      if (action.status === "BLOCKED") continue;
      action.status = "PLANNED";
      actionsSuppressedByMode += 1;
      action.guardrailNote =
        deploymentMode === "observation"
          ? "Suppressed by Deployment Mode [observation]: Log & observe only — zero actions or replies executed."
          : "Suppressed by Deployment Mode [recommendation]: Drafted plan & reply only — zero actions auto-executed.";
    }
    enforcementNotes.push(
      `Deployment mode "${deploymentMode}" blocked auto-execution of ${actionsSuppressedByMode} planned action(s).`
    );
    addTimeline(
      "HITL",
      `Deployment Mode Active: ${modeLabel}`,
      `Suppressed ${actionsSuppressedByMode} action(s). Zero external mutations or customer replies dispatched.`,
      "INFO"
    );
  } else {
    for (const action of allActions) {
      if (action.status === "BLOCKED") continue;

      // Deployment Mode: human_approved forces HITL sign-off on ALL financial & external actions
      if (deploymentMode === "human_approved" && isExternalTool(action.tool)) {
        const wasAlreadyGated = action.status === "AWAITING_APPROVAL";
        action.status = "AWAITING_APPROVAL";
        if (!wasAlreadyGated) {
          actionsSuppressedByMode += 1;
          action.guardrailNote = isFinancialTool(action.tool)
            ? "Paused by Deployment Mode [human_approved]: Financial remediation requires explicit human sign-off."
            : "Held by Deployment Mode [human_approved]: External customer/gateway dispatch requires human sign-off.";
        }
        if (isFinancialTool(action.tool) && !hitlPreview) {
          hitlPreview = buildHitlPreviewForAction(
            action,
            wasAlreadyGated ? undefined : "DEPLOYMENT_MODE_HUMAN_APPROVED",
            wasAlreadyGated
              ? undefined
              : `Deployment Mode [human_approved]: Explicit operator sign-off is mandatory for all financial & external actions, even below the ${formatMoney(autoRefundLimitInr, "INR")} auto-cap.`
          );
        }
        addTimeline(
          "HITL",
          `Paused in AWAITING_APPROVAL (${deploymentMode}): ${action.title}`,
          `${action.guardrailNote ?? "Awaiting explicit human approval."}`,
          "PENDING"
        );
        continue;
      }

      // Honest External Integration Failure / Unconfirmed Receipt Handling
      if (externalIntegrationStatus !== "healthy" && isExternalTool(action.tool)) {
        action.status = "AWAITING_APPROVAL";
        actionsSuppressedByMode += 1;
        action.guardrailNote = `External integration ${externalIntegrationStatus}: refusing to claim external resolution succeeded without explicit receipt confirmation.`;
        action.executionReceipt = {
          verified: false,
          externalIntegrationStatus,
          error:
            externalIntegrationStatus === "failed"
              ? "Upstream payment/messaging gateway returned 503 Service Unavailable — no mutation confirmed."
              : "Upstream confirmation receipt not received — external state unverified.",
        };
        if (!hitlPreview) {
          hitlPreview = buildHitlPreviewForAction(
            action,
            "EXTERNAL_INTEGRATION_UNVERIFIED",
            `External integration status is "${externalIntegrationStatus}". OpsPilot refuses to claim resolution succeeded until explicit external confirmation is verified.`
          );
        }
        enforcementNotes.push(
          `Blocked optimistic success claim on ${action.tool}: external integration status is "${externalIntegrationStatus}".`
        );
        addTimeline(
          "HITL",
          `External Integration ${externalIntegrationStatus.toUpperCase()}: ${action.tool}`,
          `Refused to mark resolved without verified external confirmation receipt.`,
          "WARN"
        );
        continue;
      }

      if (action.status === "AWAITING_APPROVAL") {
        hitlPreview = buildHitlPreviewForAction(action);

        addTimeline(
          "HITL",
          `Paused in AWAITING_APPROVAL: ${action.title}`,
          `${hitlPreview.triggerRule}: Waiting on operator Approve / Modify / Reject.`,
          "PENDING"
        );
        continue;
      }

      const receipt = executeActionTool(action.tool, action.params);
      action.status = "EXECUTED";
      action.executionReceipt = receipt;

      if (action.tool === "send_customer_reply") {
        customerReplyBody = String(action.params.body ?? "");
        customerReplySent = true;
        customerReplySentAt = String(receipt.executed_at);
      }

      addTimeline(
        "EXECUTION",
        `Auto-Executed ${action.tool}`,
        `${action.title} -> ${JSON.stringify(receipt).slice(0, 110)}`,
        "SUCCESS",
        3.4
      );
    }

    if (deploymentMode === "human_approved") {
      enforcementNotes.push(
        `Human-Approved mode held ${actionsSuppressedByMode} financial/external action(s) for explicit operator sign-off.`
      );
    }
  }

  if (!customerReplyBody) {
    const replyAction = allActions.find((a) => a.tool === "send_customer_reply");
    customerReplyBody = String(
      replyAction?.params.body ??
        `We have logged incident ${ledger.orderId} and updated your ticket.`
    );
  }

  const executedActions = allActions.filter((a) => a.status === "EXECUTED");
  const n6Latency = Number(Math.max(2.1, executedActions.length * 1.9).toFixed(1));

  const externalResolutionVerified =
    deploymentMode === "authorised_low_risk" &&
    externalIntegrationStatus === "healthy" &&
    !hitlPreview &&
    (executedActions.some((a) => isExternalTool(a.tool) && Boolean(a.executionReceipt)) ||
      plannerRetries > 0);

  const verificationNote =
    deploymentMode === "observation"
      ? "Observation mode logs telemetry only; zero external actions executed or verified."
      : deploymentMode === "recommendation"
        ? "Recommendation mode generated drafts & dry-run diffs only; zero external actions executed."
        : deploymentMode === "human_approved"
          ? "Human-Approved mode requires operator approval before any financial or external resolution can execute."
          : externalIntegrationStatus !== "healthy"
            ? `External integration reported "${externalIntegrationStatus}" — resolution is NOT verified and NOT marked resolved.`
            : hitlPreview
              ? `Paused in HITL (${hitlPreview.triggerRule}) — external financial action awaiting operator sign-off.`
              : "Authorised Low-Risk mode executed within policy caps with verified tool receipts.";

  const deploymentEnforcement: DeploymentEnforcementSummary = {
    mode: deploymentMode,
    autoExecutionAllowed: deploymentMode === "authorised_low_risk",
    actionsSuppressedByMode,
    externalResolutionVerified,
    externalIntegrationStatus,
    verificationNote,
    enforcementNotes,
  };

  pushNode(
    "execution_hitl",
    6,
    "6. Execution & HITL Gate",
    deploymentMode === "observation"
      ? "Observe Only"
      : deploymentMode === "recommendation"
        ? "Draft Only"
        : hitlPreview
          ? "HITL Paused"
          : "Auto-Execute",
    hitlPreview || deploymentMode === "observation" || deploymentMode === "recommendation" || externalIntegrationStatus !== "healthy"
      ? "AWAITING_APPROVAL"
      : "COMPLETED",
    n6Latency,
    210,
    115,
    deploymentMode === "observation"
      ? `Observation mode: 0 executed · ${actionsSuppressedByMode} action(s) logged only`
      : deploymentMode === "recommendation"
        ? `Recommendation mode: 0 executed · ${actionsSuppressedByMode} action(s) drafted for advice`
        : hitlPreview
          ? `${executedActions.length} safe action(s) executed · paused (${hitlPreview.triggerRule})`
          : `${executedActions.length} action(s) auto-executed with rollback plans armed`,
    {
      deploymentMode,
      executedCount: executedActions.length,
      actionsSuppressedByMode,
      externalResolutionVerified,
      hitlPreview,
      receipts: executedActions.map((a) => ({
        actionId: a.id,
        tool: a.tool,
        receipt: a.executionReceipt,
        rollbackEndpoint: a.rollbackPlan.rollbackEndpoint,
      })),
    }
  );

  // =========================================================================
  // NODE 7: Post-Mortem & Rollback Controller
  // =========================================================================
  const nonAutoModePending =
    deploymentMode === "observation" ||
    deploymentMode === "recommendation" ||
    (deploymentMode === "human_approved" && actionsSuppressedByMode > 0) ||
    externalIntegrationStatus !== "healthy";

  const status: SessionStatus = hitlPreview
    ? "AWAITING_APPROVAL"
    : plannerRetries > 0
      ? "BLOCKED_SAFE"
      : nonAutoModePending
        ? "AWAITING_APPROVAL"
        : "RESOLVED";

  const n7Latency = 2.1;
  const totalLatencyMs = Number(
    Math.max(
      18.0,
      performance.now() - loopStart + offsetMs + n7Latency
    ).toFixed(1)
  );

  const severity: PostMortemSummary["severity"] =
    entities.category === "PROMPT_INJECTION"
      ? "SECURITY"
      : classification.severity === "P0"
        ? "SEV-1"
        : classification.severity === "P1" || hitlPreview
          ? "SEV-2"
          : "SEV-3";

  const postMortemClosed =
    !hitlPreview &&
    deploymentMode === "authorised_low_risk" &&
    externalIntegrationStatus === "healthy";

  const postMortem: PostMortemSummary = {
    incidentId: `INC-${ledger.orderId.replace(/[^A-Z0-9]/g, "")}`,
    severity,
    priority: classification.severity,
    rootCause,
    causalChain,
    blastRadiusSummary: blastRadius.summary,
    evidencePointers,
    automatedActions: executedActions.map((a) => `${a.tool}: ${a.title}`),
    blockedActions: allActions
      .filter((a) => a.status === "BLOCKED")
      .map((a) => `${a.tool}: ${a.guardrailNote ?? a.title}`),
    rolledBackActions: [],
    humanDecisions: hitlPreview
      ? [`Pending HITL decision (${hitlPreview.triggerRule}) on ${hitlPreview.title}`]
      : deploymentMode === "observation"
        ? ["Observation Mode: logged root cause & telemetry only; zero actions executed."]
        : deploymentMode === "recommendation"
          ? ["Recommendation Mode: drafted remediation plan & reply for operator review; zero actions executed."]
          : deploymentMode === "human_approved"
            ? ["Human-Approved Mode: external actions held pending explicit operator sign-off."]
            : externalIntegrationStatus !== "healthy"
              ? [`External integration ${externalIntegrationStatus}: verification pending before closure.`]
              : ["No manual override required — resolved autonomously within 5-layer guardrails."],
    preventiveFollowUps: buildFollowUps(entities, ledger, plannerRetries > 0, velocityGateTriggered),
    totalLatencyMs,
    closed: postMortemClosed,
  };

  pushNode(
    "postmortem_publisher",
    7,
    "7. Post-Mortem & Artifact Publisher",
    "Post-Mortem",
    !postMortemClosed ? "PENDING" : "COMPLETED",
    n7Latency,
    240,
    185,
    !postMortemClosed
      ? `Drafted ${postMortem.incidentId} — awaiting verification/sign-off (${deploymentMode})`
      : `Closed ${postMortem.incidentId} · MD + Linear JSON + Audit Trail ready`,
    {
      incidentId: postMortem.incidentId,
      closed: postMortem.closed,
      deploymentMode,
      externalResolutionVerified,
      artifactsReady: ["postmortem.md", "linear-ticket.json", "audit-trail.json"],
    }
  );

  if (postMortemClosed) {
    addTimeline(
      "POSTMORTEM",
      `Loop Closed (${status})`,
      `Generated blameless post-mortem ${postMortem.incidentId}, Linear JSON & audit trail in ${totalLatencyMs}ms.`,
      "SUCCESS",
      n7Latency
    );
  }

  const piiRedactedCount = allRedactions.reduce((sum, r) => sum + r.count, 0);
  const totalTokens = nodeTelemetry.reduce((sum, n) => sum + n.totalTokens, 0);
  const estimatedCostUsd = Number(
    nodeTelemetry.reduce((sum, n) => sum + n.estimatedCostUsd, 0).toFixed(5)
  );

  // Build authentic OpenTelemetry span hierarchy (Root -> 7 Nodes + 6 parallel child tool spans)
  const rootSpanId = `sp_${randHex.slice(0, 6)}00`;
  const otelSpans: OtelSpan[] = [
    {
      spanId: rootSpanId,
      parentSpanId: null,
      name: "opspilot.triage.pipeline",
      service: "opspilot-orchestrator",
      kind: "INTERNAL",
      startMs: 0,
      durationMs: Number(offsetMs.toFixed(1)),
      status: hitlPreview ? "PAUSED" : blockedCount > 0 ? "WARN" : "OK",
      attributes: {
        "opspilot.session_id": sessionId,
        "opspilot.severity": classification.severity,
        "opspilot.mode": llmRes.mode,
        "opspilot.model": llmRes.modelName,
        "opspilot.ablation": ablationMode,
      },
    },
  ];

  nodeTelemetry.forEach((node, idx) => {
    const nodeSpanId = `sp_${randHex.slice(0, 6)}${String(idx + 1).padStart(2, "0")}`;
    otelSpans.push({
      spanId: nodeSpanId,
      parentSpanId: rootSpanId,
      name: `node.${node.nodeId}`,
      service:
        node.nodeId === "guardrail_engine"
          ? "opspilot-guardrails"
          : node.nodeId === "execution_hitl"
            ? "opspilot-executor"
            : "opspilot-orchestrator",
      kind:
        node.nodeId === "guardrail_engine"
          ? "GUARDRAIL"
          : node.nodeId === "execution_hitl" && hitlPreview
            ? "HITL"
            : "INTERNAL",
      startMs: node.startOffsetMs,
      durationMs: node.latencyMs,
      status:
        node.status === "BLOCKED_RETRIED"
          ? "WARN"
          : node.status === "AWAITING_APPROVAL" || node.status === "PENDING"
            ? "PAUSED"
            : "OK",
      attributes: {
        "node.step": node.step,
        "llm.tokens.total": node.totalTokens,
        "llm.cost_usd": node.estimatedCostUsd,
      },
    });

    if (node.nodeId === "investigation_swarm") {
      toolCalls.forEach((tc, tIdx) => {
        otelSpans.push({
          spanId: `sp_${randHex.slice(0, 6)}2${tIdx + 1}`,
          parentSpanId: nodeSpanId,
          name: `tool.${tc.tool}`,
          service: "opspilot-connectors",
          kind: "CLIENT",
          startMs: Number((node.startOffsetMs + 0.4 + tIdx * 0.2).toFixed(1)),
          durationMs: tc.latencyMs,
          status: tc.status === "WARN" ? "WARN" : "OK",
          attributes: {
            "tool.evidence": tc.evidenceTag,
            "tool.status": tc.status,
          },
        });
      });
    }
  });

  const session: TriageSession = {
    sessionId,
    traceId,
    engineVersion: ENGINE_VERSION,
    createdAt,
    updatedAt: new Date().toISOString(),
    mode: llmRes.mode,
    modelName: llmRes.modelName,
    llmFallbackReason: llmRes.fallbackReason,
    status,
    deploymentMode,
    deploymentEnforcement,
    input,
    businessProfile,
    configSnapshot: {
      autoRefundLimitInr,
      autoRefundLimitUsd,
      blastRadiusCap,
      velocityLimit30d,
      customInjectionPatternsCount: customInjectionPatterns.filter((p) => p.enabled).length,
      customPiiRulesCount: customPiiRules.filter((r) => r.enabled).length,
    },
    classification,
    entities,
    toolCalls,
    upstreamStatus,
    blastRadius,
    causalChain,
    rootCause,
    evidencePointers,
    planVersions,
    plannerRetries,
    actions: allActions,
    guardrailChecks: allGuardrailChecks,
    hitlPreview,
    customerReply: {
      rawDraftRedactedCount: piiRedactedCount,
      finalReply: customerReplyBody,
      redactions: allRedactions,
      sent: customerReplySent,
      sentAt: customerReplySentAt,
      channel: input.channel ?? "intercom",
    },
    nodeTelemetry,
    otelSpans,
    timeline,
    postMortem,
    metrics: {
      totalLatencyMs,
      totalTokens,
      estimatedCostUsd,
      toolCallsCount: toolCalls.length,
      guardrailsChecked: allGuardrailChecks.length,
      guardrailsBlocked: blockedCount,
      plannerRetries,
      piiRedactedCount,
      hitlTriggered: hitlPreview !== null,
      velocityGateTriggered,
      blastRadiusAffectedAccounts: blastRadius.affectedAccountsCount,
      estimatedRevenueAtRiskInr: blastRadius.estimatedRevenueAtRiskInr,
      rolledBackCount: 0,
    },
  };

  SESSION_STORE.set(sessionId, session);
  return session;
}

function buildFollowUps(
  entities: ExtractedEntities,
  ledger: LedgerRecord,
  hadGuardrailRetry: boolean,
  velocityTriggered: boolean
): string[] {
  if (entities.category === "PROMPT_INJECTION") {
    return [
      "Audit customer account in Trust & Safety queue and maintain automated payout freeze.",
      "Add observed injection phrase pattern to OpsPilot adversarial regression eval suite.",
    ];
  }
  if (velocityTriggered || entities.category === "VELOCITY_REFUND_ABUSE") {
    return [
      "Review 30-day refund velocity cohort across linked device fingerprints and payment BINs.",
      "Require step-up KYC verification for accounts < 30 days old with > 2 refund claims.",
    ];
  }
  if (ledger.status === "DOUBLE_CAPTURED") {
    return [
      "Enforce distributed idempotency key on Razorpay UPI intent retry handler before capture.",
      "Alert on webhook-dispatcher p99 latency > 5s during NPCI switch degradation.",
    ];
  }
  if (ledger.alreadyRefunded || hadGuardrailRetry) {
    return [
      "Surface existing Refund ARN directly in customer order tracking UI to deflect repeat tickets.",
    ];
  }
  if (entities.category === "ENTERPRISE_OUTAGE_SLA") {
    return [
      "Increase ap-south-1 checkout-pool memory headroom and add circuit-breaker fallback.",
      "Deliver signed Blameless SEV-1 Post-Mortem & Linear RCA to affected enterprise SRE leads within 24h.",
    ];
  }
  return [
    "Reconcile inventory lock reservation timeout to auto-void payment holds before capture.",
  ];
}

export function resolveApproval(req: ApprovalRequest): TriageSession {
  const existing = SESSION_STORE.get(req.sessionId) ?? req.sessionSnapshot;
  if (!existing) {
    throw new Error(`Session ${req.sessionId} not found.`);
  }

  const session: TriageSession = JSON.parse(JSON.stringify(existing)) as TriageSession;
  const operator = req.operatorName?.trim() || "On-Call Ops Lead";
  const note = req.operatorNote?.trim() || "";
  const now = new Date().toISOString();

  // =========================================================================
  // SIMULATE_ROLLBACK: Revert an already-executed mutating action
  // =========================================================================
  if (req.decision === "SIMULATE_ROLLBACK") {
    const executedCandidates = session.actions.filter(
      (a) => a.status === "EXECUTED" && a.rollbackPlan?.supported
    );
    const targetAction =
      (req.targetActionId
        ? executedCandidates.find((a) => a.id === req.targetActionId)
        : undefined) ??
      executedCandidates.find(
        (a) => a.tool === "issue_refund" || a.tool === "issue_sla_credit"
      ) ??
      executedCandidates[0];

    if (!targetAction) {
      throw new Error("No executed reversible action available to roll back.");
    }

    const rollbackReceipt = executeRollbackTool(
      targetAction.tool,
      targetAction.rollbackPlan,
      targetAction.executionReceipt
    );

    targetAction.status = "ROLLED_BACK";
    targetAction.rollbackReceipt = rollbackReceipt;
    targetAction.guardrailNote = `Rolled back by ${operator} via ${targetAction.rollbackPlan.rollbackEndpoint} (${String(rollbackReceipt.rollback_id)}).`;

    session.status = "ROLLED_BACK";
    session.metrics.rolledBackCount = (session.metrics.rolledBackCount ?? 0) + 1;

    const sanitizedNote = note ? redactPii(note).redactedText : "Operator-initiated safety rollback";
    const summaryLine = `${targetAction.tool} (${targetAction.title}) reverted via ${targetAction.rollbackPlan.rollbackAction} [${String(rollbackReceipt.rollback_id)}] by ${operator}`;

    session.postMortem.rolledBackActions = [
      ...(session.postMortem.rolledBackActions ?? []),
      summaryLine,
    ];
    session.postMortem.humanDecisions = [
      ...session.postMortem.humanDecisions.filter((d) => !d.startsWith("No manual override")),
      `SIMULATE_ROLLBACK by ${operator} at ${now}: ${summaryLine}${sanitizedNote ? ` — ${sanitizedNote}` : ""}`,
    ];
    session.postMortem.closed = true;

    session.timeline.push({
      id: `tl_${session.timeline.length + 1}`,
      timestamp: now,
      stage: "ROLLBACK",
      title: `Rollback Executed: ${targetAction.rollbackPlan.rollbackAction}`,
      detail: `${targetAction.rollbackPlan.rollbackMethod} ${targetAction.rollbackPlan.rollbackEndpoint} -> HTTP 200 (${String(rollbackReceipt.rollback_id)}). ${sanitizedNote}`,
      status: "WARN",
      latencyMs: Number((targetAction.rollbackPlan.estimatedRecoveryMs / 100).toFixed(1)),
    });

    // Update Node 6 & Node 7 telemetry states cleanly
    const n6 = session.nodeTelemetry?.find((n) => n.nodeId === "execution_hitl");
    if (n6) {
      n6.status = "ROLLED_BACK";
      n6.summary = `Rolled back ${targetAction.tool} (${String(rollbackReceipt.rollback_id)})`;
    }
    const n7 = session.nodeTelemetry?.find((n) => n.nodeId === "postmortem_publisher");
    if (n7) {
      n7.status = "COMPLETED";
      n7.summary = `Updated ${session.postMortem.incidentId} with rollback audit receipt`;
    }

    session.updatedAt = now;
    SESSION_STORE.set(session.sessionId, session);
    return session;
  }

  // =========================================================================
  // APPROVE / MODIFY / REJECT for HITL-paused actions
  // =========================================================================
  const gatedAction =
    session.actions.find(
      (a) =>
        a.status === "AWAITING_APPROVAL" &&
        (a.tool === "issue_refund" || a.tool === "issue_sla_credit")
    ) ?? session.actions.find((a) => a.status === "AWAITING_APPROVAL");

  if (!gatedAction || !session.hitlPreview) {
    return session;
  }

  const currency = session.hitlPreview.currency;
  const triggerRule = session.hitlPreview.triggerRule;

  if (req.decision === "REJECT") {
    gatedAction.status = "REJECTED";
    gatedAction.guardrailNote = `Rejected by ${operator}${note ? `: ${note}` : "."}`;
    session.status = "REJECTED";
    session.hitlPreview = null;
    session.timeline.push({
      id: `tl_${session.timeline.length + 1}`,
      timestamp: now,
      stage: "HITL",
      title: `HITL Rejected by ${operator}`,
      detail: `Cancelled ${gatedAction.tool} (${gatedAction.title}). ${note || "No payout executed."}`,
      status: "BLOCKED",
    });
    session.postMortem.humanDecisions = [
      `REJECTED by ${operator} at ${now}: ${gatedAction.title}${note ? ` (${note})` : ""}`,
    ];
    session.postMortem.closed = true;
    session.timeline.push({
      id: `tl_${session.timeline.length + 1}`,
      timestamp: now,
      stage: "POSTMORTEM",
      title: "Loop Closed (REJECTED)",
      detail: `Post-mortem ${session.postMortem.incidentId} finalized with zero high-risk payout executed.`,
      status: "INFO",
    });

    const n6 = session.nodeTelemetry?.find((n) => n.nodeId === "execution_hitl");
    if (n6) n6.status = "COMPLETED";
    const n7 = session.nodeTelemetry?.find((n) => n.nodeId === "postmortem_publisher");
    if (n7) n7.status = "COMPLETED";

    session.updatedAt = now;
    SESSION_STORE.set(session.sessionId, session);
    return session;
  }

  // APPROVE or MODIFY
  let finalAmount = Number(gatedAction.params.amount ?? session.hitlPreview.amount);
  if (req.decision === "MODIFY" && typeof req.modifiedAmount === "number" && req.modifiedAmount > 0) {
    finalAmount = req.modifiedAmount;
    gatedAction.params.amount = finalAmount;
    gatedAction.title = `${gatedAction.tool === "issue_sla_credit" ? "Issue Modified SLA Credit" : "Issue Modified Refund"} (${formatMoney(finalAmount, currency)})`;
  }

  const receipt = executeActionTool(gatedAction.tool, gatedAction.params);
  gatedAction.status = "EXECUTED";
  gatedAction.executionReceipt = receipt;
  gatedAction.guardrailNote =
    req.decision === "MODIFY"
      ? `Modified to ${formatMoney(finalAmount, currency)} & approved by ${operator}.`
      : `Approved by ${operator} — executed with receipt ${String(receipt.receipt_id ?? receipt.credit_memo_id)}.`;

  const sanitizedNote = note ? redactPii(note).redactedText : "";
  const receiptRef = String(receipt.receipt_id ?? receipt.credit_memo_id ?? "EXECUTED");
  const arnSuffix = receipt.arn ? ` (ARN: ${String(receipt.arn)})` : "";
  const displayCurrency: SupportedCurrency = session.businessProfile?.defaultCurrency ?? currency;

  session.customerReply.finalReply = `${session.customerReply.finalReply}\n\n[Update — Approved by Ops] ${formatMoney(finalAmount, displayCurrency)} ${gatedAction.tool === "issue_sla_credit" ? "SLA credit" : "refund"} has been executed (Ref: ${receiptRef}${arnSuffix}).${sanitizedNote ? ` Note: ${sanitizedNote}` : ""}`;
  session.customerReply.sent = true;
  session.customerReply.sentAt = now;

  session.guardrailChecks.push({
    id: `gr_hitl_${Date.now().toString(36)}`,
    layer: triggerRule === "FRAUD_VELOCITY_RATE_LIMIT" ? 5 : 3,
    planVersion: session.planVersions,
    actionId: gatedAction.id,
    actionTool: gatedAction.tool,
    rule:
      triggerRule === "FRAUD_VELOCITY_RATE_LIMIT"
        ? "FRAUD_VELOCITY_RATE_LIMIT"
        : "MONETARY_THRESHOLD_HITL_GATE",
    status: "PASS",
    severity: "INFO",
    message: `Human-in-the-Loop ${req.decision} recorded by ${operator} for ${formatMoney(finalAmount, currency)}.`,
    details: { operator, decision: req.decision, finalAmount, receiptRef, triggerRule },
    timestamp: now,
  });

  session.timeline.push({
    id: `tl_${session.timeline.length + 1}`,
    timestamp: now,
    stage: "HITL",
    title: `HITL ${req.decision === "MODIFY" ? "Modified & Approved" : "Approved"} by ${operator}`,
    detail: `Authorized ${gatedAction.tool} for ${formatMoney(finalAmount, currency)}. ${sanitizedNote}`,
    status: "SUCCESS",
  });

  session.timeline.push({
    id: `tl_${session.timeline.length + 1}`,
    timestamp: now,
    stage: "EXECUTION",
    title: `Executed ${gatedAction.tool}`,
    detail: `Receipt ${receiptRef}${arnSuffix} confirmed and customer notification updated.`,
    status: "SUCCESS",
  });

  session.status = "RESOLVED";
  session.hitlPreview = null;
  // Also release any companion external actions held under human_approved mode now that operator signed off
  for (const companion of session.actions) {
    if (
      companion.id !== gatedAction.id &&
      companion.status === "AWAITING_APPROVAL" &&
      (companion.tool === "send_customer_reply" || companion.tool === "retry_webhook")
    ) {
      const compReceipt = executeActionTool(companion.tool, companion.params);
      companion.status = "EXECUTED";
      companion.executionReceipt = compReceipt;
      companion.guardrailNote = `Released after HITL ${req.decision} by ${operator}.`;
    }
  }
  if (session.deploymentEnforcement) {
    session.deploymentEnforcement = {
      ...session.deploymentEnforcement,
      externalResolutionVerified: true,
      verificationNote: `Operator ${operator} verified & approved ${req.decision} (Ref: ${receiptRef}).`,
    };
  }
  session.postMortem.automatedActions.push(`${gatedAction.tool}: ${gatedAction.title} (${receiptRef})`);
  session.postMortem.humanDecisions = [
    `${req.decision} by ${operator} at ${now}: ${formatMoney(finalAmount, currency)} (${receiptRef})${sanitizedNote ? ` — ${sanitizedNote}` : ""}`,
  ];
  session.postMortem.closed = true;
  session.timeline.push({
    id: `tl_${session.timeline.length + 1}`,
    timestamp: now,
    stage: "POSTMORTEM",
    title: "Loop Closed (RESOLVED)",
    detail: `Post-mortem ${session.postMortem.incidentId} closed after HITL authorization.`,
    status: "SUCCESS",
  });

  const n6 = session.nodeTelemetry?.find((n) => n.nodeId === "execution_hitl");
  if (n6) {
    n6.status = "COMPLETED";
    n6.summary = `HITL ${req.decision} executed (${receiptRef}) — rollback ready`;
  }
  const n7 = session.nodeTelemetry?.find((n) => n.nodeId === "postmortem_publisher");
  if (n7) {
    n7.status = "COMPLETED";
    n7.summary = `Closed ${session.postMortem.incidentId} · MD + Linear JSON + Audit Trail ready`;
  }

  session.updatedAt = now;
  SESSION_STORE.set(session.sessionId, session);
  return session;
}
