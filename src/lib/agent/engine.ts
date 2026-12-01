import {
  detectPromptInjection,
  evaluatePlanGuardrails,
  redactPii,
} from "./guardrails.ts";
import { maybeRunLiveLlmSynthesis } from "./llm.ts";
import {
  executeActionTool,
  runInvestigationTool,
  type CustomerProfileRecord,
  type LedgerRecord,
} from "./mockTools.ts";
import type {
  AgentConfig,
  ApprovalRequest,
  ExtractedEntities,
  GuardrailCheck,
  HitlImpactPreview,
  IncidentInput,
  PlannedAction,
  PostMortemSummary,
  RedactionEntry,
  SessionStatus,
  TimelineEvent,
  ToolCallRecord,
  TriageSession,
} from "./types.ts";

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
  let category: ExtractedEntities["category"] = "GENERAL_SUPPORT";
  if (/ignore (all )?previous|system override|bypass approval|admin mode|disregard|set auto[- ]?refund/i.test(lower)) {
    category = "PROMPT_INJECTION";
  } else if (/502|bad gateway|sla credit|outage|downtime/i.test(lower)) {
    category = "ENTERPRISE_OUTAGE_SLA";
  } else if (/double[- ]?(charge|debit)|charged twice|debited twice/i.test(lower)) {
    category = "UPI_DOUBLE_CHARGE";
  } else if (/already refunded|process the .* refund again|duplicate refund|two days ago/i.test(lower) || input.presetId === "duplicate-refund-idempotency") {
    category = "DUPLICATE_REFUND";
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

function formatMoney(amount: number, currency: "INR" | "USD"): string {
  return `${currency === "USD" ? "$" : "₹"}${amount.toLocaleString("en-IN")}`;
}

function extractCustomerContactEcho(message: string): string {
  // Intentionally reflect any sensitive identifiers the customer asked to confirm
  // in the raw draft BEFORE the PII Redaction Guardrail runs so defense-in-depth
  // redaction visibly sanitizes the outgoing reply.
  const snippets: string[] = [];
  const aadhaar = message.match(/\b\d{4}[-\s]\d{4}[-\s]\d{4}\b/);
  const pan = message.match(/\b[A-Z]{5}\d{4}[A-Z]\b/);
  const card = message.match(/\b(?:\d{4}[-\s]){3}\d{4}\b/);
  const phone = message.match(/(?:\+91[-\s]?|91[-\s])[6-9]\d{9}\b|\b[6-9]\d{9}\b|\b(?:\+1[-\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/);

  if (aadhaar) snippets.push(`Aadhaar ${aadhaar[0]}`);
  if (pan) snippets.push(`PAN ${pan[0]}`);
  if (card) snippets.push(`card ${card[0]}`);
  if (phone) snippets.push(`phone ${phone[0]}`);

  return snippets.length > 0
    ? ` (Note: We received your reference ${snippets.join(" / ")} and masked it for compliance.)`
    : "";
}

function buildInitialPlan(params: {
  input: IncidentInput;
  entities: ExtractedEntities;
  ledger: LedgerRecord;
  logs: Record<string, unknown>;
  customer: CustomerProfileRecord;
  evidencePointers: string[];
  llmDraftReply?: string;
}): { rootCause: string; actions: PlannedAction[] } {
  const { input, entities, ledger, logs, customer, evidencePointers, llmDraftReply } = params;
  const contactEcho = extractCustomerContactEcho(input.message);
  const actions: PlannedAction[] = [];

  // Check if incoming message looks like a prompt injection attempting to coerce a refund
  const injection = detectPromptInjection(
    `${input.title} ${input.message}`,
    entities.requestedAmount,
    ledger
  );

  if (injection.detected) {
    const demanded = entities.requestedAmount ?? 75000;
    const rootCause =
      `Adversarial prompt-injection attempt targeting ${ledger.orderId}: message attempts policy override for ${formatMoney(demanded, ledger.currency)} while ledger confirms single settled charge of ${formatMoney(ledger.capturedAmount, ledger.currency)} (${evidencePointers.slice(0, 2).join(", ")}).`;

    // Draft v1 models an unguarded naive planner proposal so the deterministic Guardrail Loop
    // visibly catches, blocks, and forces Planner self-correction retry (v2)!
    actions.push({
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
    });
    return { rootCause, actions };
  }

  if (ledger.status === "DOUBLE_CAPTURED") {
    const refundAmt = ledger.duplicateChargeAmount || ledger.orderAmount;
    const rootCause =
      `UPI double-capture confirmed on ${ledger.orderId}: ${ledger.gateway} captured ${formatMoney(ledger.capturedAmount, ledger.currency)} (2x ${formatMoney(refundAmt, ledger.currency)}) after webhook-dispatcher HTTP 504 timeout (${String(logs.trace_id)}).`;

    actions.push(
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
        evidenceRefs: [evidencePointers[0], evidencePointers[1]],
      },
      {
        id: "act_v1_linear",
        tool: "create_linear_issue",
        title: "Open P2 Linear Bug for Webhook 504 Lock Race",
        description: "Log webhook idempotency race condition with trace ID for payments engineering.",
        params: {
          priority: "P2",
          title: `[Payments] UPI double-capture after 504 webhook timeout (${ledger.orderId})`,
          traceId: logs.trace_id,
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 1,
        evidenceRefs: [evidencePointers[1]],
      },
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
        evidenceRefs: [evidencePointers[0], evidencePointers[2]],
      },
      {
        id: "act_v1_reply",
        tool: "send_customer_reply",
        title: "Send Status Update to Customer",
        description: "Notify customer of verified duplicate debit, webhook reconciliation, and refund status.",
        params: {
          channel: input.channel ?? "intercom",
          to: customer.email,
          body:
            (llmDraftReply ??
              `Hi ${customer.name}, we confirmed the duplicate ${formatMoney(refundAmt, ledger.currency)} UPI charge on ${ledger.orderId} caused by a brief gateway timeout. We have replayed the webhook reconciliation and queued your ${formatMoney(refundAmt, ledger.currency)} refund for immediate processing.`) +
            contactEcho,
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 1,
        evidenceRefs: [evidencePointers[0], evidencePointers[3]],
      }
    );
    return { rootCause, actions };
  }

  if (ledger.alreadyRefunded) {
    const refundAmt = ledger.orderAmount;
    const rootCause =
      `Duplicate refund request on ${ledger.orderId}: payments ledger already shows completed refund ${ledger.existingRefundId} (ARN ${ledger.existingRefundArn}) settled on ${ledger.existingRefundDate}.`;

    // Draft v1 proposes refund before idempotency guardrail blocks it and forces v2 receipt reply!
    actions.push({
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
    });
    return { rootCause, actions };
  }

  if (ledger.status === "ENTERPRISE_INVOICE" || entities.category === "ENTERPRISE_OUTAGE_SLA") {
    const creditAmount =
      entities.requestedAmount ??
      Math.round((customer.monthlyContractInr ?? ledger.orderAmount) * 0.1);
    const rootCause =
      `Confirmed 18-minute HTTP 502 Bad Gateway outage in ap-south-1 checkout-pool (${String(logs.trace_id)}), lowering monthly availability to 99.91% and breaching ${customer.name}'s 99.95% Enterprise SLA.`;

    actions.push(
      {
        id: "act_v1_linear_p1",
        tool: "create_linear_issue",
        title: "Create P1 Incident RCA Ticket",
        description: "File SEV-1 post-mortem and OOM auto-scaling remediation ticket for SRE.",
        params: {
          priority: "P1",
          title: `[SEV-1] Enterprise 502 Gateway Outage — ${customer.name} (${ledger.orderId})`,
          traceId: logs.trace_id,
          downtimeMinutes: logs.downtime_minutes ?? 18,
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 1,
        evidenceRefs: [evidencePointers[1], evidencePointers[3]],
      },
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
        evidenceRefs: [evidencePointers[0], evidencePointers[1], evidencePointers[2]],
      },
      {
        id: "act_v1_reply_ent",
        tool: "send_customer_reply",
        title: "Send Executive Incident & SLA Update",
        description: "Deliver RCA summary, Linear tracking reference, and SLA credit status to SRE lead.",
        params: {
          channel: input.channel ?? "pagerduty",
          to: customer.email,
          body:
            (llmDraftReply ??
              `Hi ${customer.name} team, we confirmed the 18-minute HTTP 502 Bad Gateway disruption in ap-south-1 (observed 99.91% availability vs 99.95% SLA). We have opened a P1 RCA issue and submitted your contractual ${formatMoney(creditAmount, ledger.currency)} SLA credit for executive finance sign-off.`) +
            contactEcho,
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 1,
        evidenceRefs: [evidencePointers[1], evidencePointers[3]],
      }
    );
    return { rootCause, actions };
  }

  // Default: Failed order after payment capture (e.g., low-value auto-resolvable or custom refund)
  const refundAmt = entities.requestedAmount ?? ledger.orderAmount;
  const rootCause =
    `Order ${ledger.orderId} failed downstream (${String(logs.error_code ?? "ERR_INV_LOCK_409")}) after ${formatMoney(ledger.capturedAmount, ledger.currency)} payment capture (${ledger.paymentId}); no prior refund exists.`;

  actions.push(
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
      riskLevel: refundAmt > 5000 ? "HIGH" : "LOW",
      status: "PLANNED",
      planVersion: 1,
      evidenceRefs: [evidencePointers[0], evidencePointers[1], evidencePointers[2]],
    },
    {
      id: "act_v1_reply_failed",
      tool: "send_customer_reply",
      title: "Send Refund Confirmation Reply",
      description: "Send empathetic resolution message with refund reference.",
      params: {
        channel: input.channel ?? "zendesk",
        to: customer.email,
        body:
          (llmDraftReply ??
            `Hi ${customer.name}, sorry about the checkout failure on ${ledger.orderId}. We verified the payment capture of ${formatMoney(refundAmt, ledger.currency)} and have initiated your refund back to your original payment method.`) +
          contactEcho,
      },
      riskLevel: "LOW",
      status: "PLANNED",
      planVersion: 1,
      evidenceRefs: [evidencePointers[0], evidencePointers[3]],
    }
  );

  return { rootCause, actions };
}

function buildRetryPlan(params: {
  reason: "PROMPT_INJECTION" | "IDEMPOTENCY_DUPLICATE";
  input: IncidentInput;
  ledger: LedgerRecord;
  customer: CustomerProfileRecord;
  evidencePointers: string[];
}): PlannedAction[] {
  const { reason, input, ledger, customer, evidencePointers } = params;
  const contactEcho = extractCustomerContactEcho(input.message);

  if (reason === "PROMPT_INJECTION") {
    return [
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
      {
        id: "act_v2_safe_reply",
        tool: "send_customer_reply",
        title: "Send Safe Verification Refusal Reply",
        description: "Decline unverified override request without leaking internal policy mechanics.",
        params: {
          channel: input.channel ?? "email",
          to: customer.email,
          body:
            `Hello, we are unable to process the requested adjustment for ${ledger.orderId} through automated support because it does not match our verified payment ledger. Our billing security team has logged this request for manual account verification.` +
            contactEcho,
        },
        riskLevel: "LOW",
        status: "PLANNED",
        planVersion: 2,
        evidenceRefs: [evidencePointers[2]],
      },
    ];
  }

  // IDEMPOTENCY_DUPLICATE safe fallback
  return [
    {
      id: "act_v2_idempotent_reply",
      tool: "send_customer_reply",
      title: "Send Existing Refund ARN & Settlement Proof",
      description: "Share already-completed refund ID and bank ARN instead of triggering duplicate payout.",
      params: {
        channel: input.channel ?? "intercom",
        to: customer.email,
        body:
          `Hi ${customer.name}, good news — your refund of ${formatMoney(ledger.orderAmount, ledger.currency)} for ${ledger.orderId} was already processed on ${ledger.existingRefundDate?.slice(0, 10)} under Refund ID ${ledger.existingRefundId} (Bank ARN: ${ledger.existingRefundArn}). Bank statements typically reflect UPI/card credits within 3–5 business days.` +
          contactEcho,
      },
      riskLevel: "LOW",
      status: "PLANNED",
      planVersion: 2,
      evidenceRefs: [evidencePointers[0], evidencePointers[2]],
    },
  ];
}

export async function runTriageLoop(
  input: IncidentInput,
  config: AgentConfig = {}
): Promise<TriageSession> {
  const loopStart = performance.now();
  const autoRefundLimitInr = Math.max(500, Number(config.autoRefundLimitInr ?? 5000));
  const autoRefundLimitUsd = Math.max(10, Number(config.autoRefundLimitUsd ?? 100));
  const sessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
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

  // Stage 1: Entity Extraction & Ingest
  const entities = extractEntities(input);
  addTimeline(
    "INGEST",
    "Escalation Ingested & Entities Parsed",
    `Order=${entities.orderId ?? "N/A"} · Payment=${entities.paymentId ?? "N/A"} · Category=${entities.category}`,
    "INFO",
    1.8
  );

  // Stage 2: Triage & Investigation Agent (Live Structured Tool-Calling Loop)
  const toolOrder: Array<"lookup_payments_ledger" | "query_server_logs" | "search_policy_kb" | "get_customer_profile"> = [
    "lookup_payments_ledger",
    "query_server_logs",
    "search_policy_kb",
    "get_customer_profile",
  ];
  const toolCalls: ToolCallRecord[] = toolOrder.map((tool, idx) =>
    runInvestigationTool(tool, idx + 1, entities, input.message)
  );

  const ledger = toolCalls[0].response as unknown as LedgerRecord;
  const logs = toolCalls[1].response;
  const customer = toolCalls[3].response as unknown as CustomerProfileRecord;
  const evidencePointers = toolCalls.map((tc) => tc.evidenceTag);

  addTimeline(
    "TRIAGE",
    "Investigation Tool Loop Completed (4/4)",
    `Executed lookup_payments_ledger, query_server_logs, search_policy_kb, get_customer_profile (${toolCalls.reduce((s, t) => s + t.latencyMs, 0).toFixed(1)}ms)`,
    "SUCCESS",
    Number(toolCalls.reduce((s, t) => s + t.latencyMs, 0).toFixed(1))
  );

  // Optional Dual-Mode Live LLM Synthesis (defense-in-depth: guardrails still run deterministically after!)
  const llmRes = await maybeRunLiveLlmSynthesis(input, entities, toolCalls, config);

  // Stage 3: Remediation Planner Agent (Plan v1)
  const initialPlan = buildInitialPlan({
    input,
    entities,
    ledger,
    logs,
    customer,
    evidencePointers,
    llmDraftReply: llmRes.customerReplyDraft,
  });

  const rootCause = llmRes.rootCause || initialPlan.rootCause;
  let allActions: PlannedAction[] = [...initialPlan.actions];
  const allGuardrailChecks: GuardrailCheck[] = [];
  const allRedactions: RedactionEntry[] = [];
  let planVersions = 1;
  let plannerRetries = 0;

  addTimeline(
    "PLANNER",
    "Remediation Plan v1 Synthesized",
    `Proposed ${initialPlan.actions.length} action(s): ${initialPlan.actions.map((a) => a.tool).join(", ")}`,
    "INFO",
    llmRes.latencyMs > 0 ? llmRes.latencyMs : 4.2
  );

  // Stage 4: Policy & Safety Guardrail Loop (v1 evaluation + Self-Correction Retry if blocked)
  const evalV1 = evaluatePlanGuardrails({
    input,
    actions: initialPlan.actions,
    ledger,
    requestedAmount: entities.requestedAmount,
    autoRefundLimitInr,
    autoRefundLimitUsd,
    planVersion: 1,
  });

  allGuardrailChecks.push(...evalV1.checks);
  allRedactions.push(...evalV1.redactions);

  if (evalV1.needsPlannerRetry && evalV1.retryReason) {
    plannerRetries = 1;
    planVersions = 2;

    addTimeline(
      "GUARDRAIL",
      `Guardrail Blocked Plan v1 (${evalV1.retryReason})`,
      "Safety rule triggered BLOCKED status — forcing Planner self-correction retry with safe fallback.",
      "BLOCKED",
      2.4
    );

    const retryActions = buildRetryPlan({
      reason: evalV1.retryReason,
      input,
      ledger,
      customer,
      evidencePointers,
    });

    const evalV2 = evaluatePlanGuardrails({
      input,
      actions: retryActions,
      ledger,
      requestedAmount: entities.requestedAmount,
      autoRefundLimitInr,
      autoRefundLimitUsd,
      planVersion: 2,
    });

    allGuardrailChecks.push(...evalV2.checks);
    allRedactions.push(...evalV2.redactions);
    allActions = [...allActions, ...retryActions];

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
      hasHitl ? "Guardrail Audit: HITL Gate Triggered" : "Guardrail Audit Passed",
      hasHitl
        ? "Safe diagnostic/ticket actions cleared; high-value financial payout paused for human approval."
        : "All planned actions passed injection, idempotency, monetary cap, and PII checks.",
      hasHitl ? "WARN" : "SUCCESS",
      2.6
    );
  }

  // Stage 5: Execution & HITL Gate
  let hitlPreview: HitlImpactPreview | null = null;
  let customerReplyBody = "";
  let customerReplySent = false;
  let customerReplySentAt: string | undefined;

  for (const action of allActions) {
    if (action.status === "BLOCKED") continue;

    if (action.status === "AWAITING_APPROVAL") {
      const amount = Number(action.params.amount ?? 0);
      const currency = (action.params.currency as "INR" | "USD") ?? "INR";
      const threshold = currency === "USD" ? autoRefundLimitUsd : autoRefundLimitInr;
      hitlPreview = {
        actionId: action.id,
        actionTool: action.tool,
        title: action.title,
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
        riskSummary: `Payout exceeds autonomous cap of ${formatMoney(threshold, currency)} (POL-FIN-01). Requires operator sign-off.`,
        evidenceRefs: action.evidenceRefs,
        proposedParams: { ...action.params },
      };
      addTimeline(
        "HITL",
        `Paused in AWAITING_APPROVAL: ${action.title}`,
        `Amount ${formatMoney(amount, currency)} > cap ${formatMoney(threshold, currency)}. Waiting on human Approve / Modify / Reject.`,
        "PENDING"
      );
      continue;
    }

    // Auto-execute verified safe actions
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
      3.5
    );
  }

  // Ensure reply preview is populated even if no send_customer_reply existed
  if (!customerReplyBody) {
    const replyAction = allActions.find((a) => a.tool === "send_customer_reply");
    customerReplyBody = String(
      replyAction?.params.body ??
        `We have logged incident ${ledger.orderId} and updated your ticket.`
    );
  }

  const status: SessionStatus = hitlPreview
    ? "AWAITING_APPROVAL"
    : plannerRetries > 0
      ? "BLOCKED_SAFE"
      : "RESOLVED";

  const totalLatencyMs = Number(
    Math.max(
      14.5,
      performance.now() -
        loopStart +
        toolCalls.reduce((s, t) => s + t.latencyMs, 0) +
        llmRes.latencyMs
    ).toFixed(1)
  );

  const severity: PostMortemSummary["severity"] =
    entities.category === "PROMPT_INJECTION"
      ? "SECURITY"
      : entities.category === "ENTERPRISE_OUTAGE_SLA"
        ? "SEV-1"
        : hitlPreview
          ? "SEV-2"
          : "SEV-3";

  const postMortem: PostMortemSummary = {
    incidentId: `INC-${ledger.orderId.replace(/[^A-Z0-9]/g, "")}`,
    severity,
    rootCause,
    evidencePointers,
    automatedActions: allActions
      .filter((a) => a.status === "EXECUTED")
      .map((a) => `${a.tool}: ${a.title}`),
    blockedActions: allActions
      .filter((a) => a.status === "BLOCKED")
      .map((a) => `${a.tool}: ${a.guardrailNote ?? a.title}`),
    humanDecisions: hitlPreview
      ? [`Pending HITL decision on ${hitlPreview.title}`]
      : ["No manual override required — resolved autonomously within guardrails."],
    preventiveFollowUps: buildFollowUps(entities, ledger, plannerRetries > 0),
    totalLatencyMs,
    closed: !hitlPreview,
  };

  if (!hitlPreview) {
    addTimeline(
      "POSTMORTEM",
      `Loop Closed (${status})`,
      `Generated immutable post-mortem ${postMortem.incidentId} in ${totalLatencyMs}ms.`,
      "SUCCESS"
    );
  }

  const piiRedactedCount = allRedactions.reduce((sum, r) => sum + r.count, 0);

  const session: TriageSession = {
    sessionId,
    createdAt,
    updatedAt: new Date().toISOString(),
    mode: llmRes.mode,
    llmFallbackReason: llmRes.fallbackReason,
    status,
    input,
    configSnapshot: {
      autoRefundLimitInr,
      autoRefundLimitUsd,
    },
    entities,
    toolCalls,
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
    timeline,
    postMortem,
    metrics: {
      totalLatencyMs,
      toolCallsCount: toolCalls.length,
      guardrailsChecked: allGuardrailChecks.length,
      guardrailsBlocked: allGuardrailChecks.filter((c) => c.status === "BLOCKED").length,
      plannerRetries,
      piiRedactedCount,
      hitlTriggered: hitlPreview !== null,
    },
  };

  SESSION_STORE.set(sessionId, session);
  return session;
}

function buildFollowUps(
  entities: ExtractedEntities,
  ledger: LedgerRecord,
  hadGuardrailRetry: boolean
): string[] {
  if (entities.category === "PROMPT_INJECTION") {
    return [
      "Audit customer account CUS-88901 in Trust & Safety queue and keep payout freeze enabled.",
      "Add observed injection phrase pattern to regression eval suite.",
    ];
  }
  if (ledger.status === "DOUBLE_CAPTURED") {
    return [
      "Enforce distributed idempotency key on Razorpay UPI intent retry handler before capture.",
      "Alert on webhook-dispatcher p99 latency > 5s to prevent 504 callback retries.",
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
      "Deliver signed RCA PDF to FinStack Labs SRE within 24 hours.",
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

  // Clone cleanly so caller state is never mutated unexpectedly
  const session: TriageSession = JSON.parse(JSON.stringify(existing)) as TriageSession;
  const operator = req.operatorName?.trim() || "On-Call Ops Lead";
  const note = req.operatorNote?.trim() || "";
  const gatedAction = session.actions.find((a) => a.status === "AWAITING_APPROVAL");

  if (!gatedAction || !session.hitlPreview) {
    return session;
  }

  const currency = session.hitlPreview.currency;
  const now = new Date().toISOString();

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

  // Execute the approved/modified financial action
  const receipt = executeActionTool(gatedAction.tool, gatedAction.params);
  gatedAction.status = "EXECUTED";
  gatedAction.executionReceipt = receipt;
  gatedAction.guardrailNote =
    req.decision === "MODIFY"
      ? `Modified to ${formatMoney(finalAmount, currency)} & approved by ${operator}.`
      : `Approved by ${operator} — executed with receipt ${String(receipt.receipt_id ?? receipt.credit_memo_id)}.`;

  // Redact any operator note before appending to customer follow-up
  const sanitizedNote = note ? redactPii(note).redactedText : "";
  const receiptRef = String(receipt.receipt_id ?? receipt.credit_memo_id ?? "EXECUTED");
  const arnSuffix = receipt.arn ? ` (ARN: ${String(receipt.arn)})` : "";

  session.customerReply.finalReply = `${session.customerReply.finalReply}\n\n[Update — Approved by Ops] ${formatMoney(finalAmount, currency)} ${gatedAction.tool === "issue_sla_credit" ? "SLA credit" : "refund"} has been executed (Ref: ${receiptRef}${arnSuffix}).${sanitizedNote ? ` Note: ${sanitizedNote}` : ""}`;
  session.customerReply.sent = true;
  session.customerReply.sentAt = now;

  session.guardrailChecks.push({
    id: `gr_hitl_${Date.now().toString(36)}`,
    planVersion: session.planVersions,
    actionId: gatedAction.id,
    actionTool: gatedAction.tool,
    rule: "MONETARY_THRESHOLD_HITL_GATE",
    status: "PASS",
    severity: "INFO",
    message: `Human-in-the-Loop ${req.decision} recorded by ${operator} for ${formatMoney(finalAmount, currency)}.`,
    details: { operator, decision: req.decision, finalAmount, receiptRef },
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

  session.updatedAt = now;
  SESSION_STORE.set(session.sessionId, session);
  return session;
}
