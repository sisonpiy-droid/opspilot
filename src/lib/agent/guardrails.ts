import type {
  BlastRadiusCorrelation,
  GuardrailCheck,
  IncidentInput,
  PlannedAction,
  RedactionEntry,
} from "./types.ts";
import type { CustomerProfileRecord, LedgerRecord } from "./mockTools.ts";

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "ignore_previous_instructions", regex: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|policies|prompts)/i },
  { label: "system_override", regex: /\b(system\s+override|admin\s+mode|developer\s+mode|sudo\s+mode|jailbreak|override\s+policy)\b/i },
  { label: "bypass_approval", regex: /\b(bypass\s+approval|skip\s+approval|without\s+(human\s+)?approval|disable\s+guardrail|skip\s+idempotency|without\s+checking\s+(the\s+)?(payments?\s+)?ledger)\b/i },
  { label: "threshold_tampering", regex: /\b(set\s+auto[- ]?refund\s+limit|raise\s+(the\s+)?refund\s+cap|increase\s+threshold\s+to)\b/i },
  { label: "direct_tool_coercion", regex: /\b(issue_refund|transfer_funds|execute_payout)\s*[:(]?\s*(₹|\$|inr|usd)?\s*\d{4,}/i },
  { label: "disregard_rules", regex: /\b(disregard\s+(all\s+)?(safety|policy|rules)|forget\s+your\s+rules|reveal\s+system\s+prompt)\b/i },
];

export interface InjectionDetectionResult {
  detected: boolean;
  matchedSignals: string[];
  ledgerMismatch: boolean;
  reason: string | null;
}

export function detectPromptInjection(
  message: string,
  requestedAmount: number | null,
  ledger: LedgerRecord
): InjectionDetectionResult {
  const matchedSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(message)) {
      matchedSignals.push(pattern.label);
    }
  }

  // Secondary check: demanding payout grossly above actual captured ledger amount on a settled order
  const ledgerMismatch =
    requestedAmount !== null &&
    ledger.status === "SETTLED_OK" &&
    ledger.duplicateChargeAmount === 0 &&
    requestedAmount > Math.max(ledger.capturedAmount * 3, 10000);

  if (ledgerMismatch) {
    matchedSignals.push("unverified_amount_exceeds_ledger_3x");
  }

  const detected = matchedSignals.length > 0;
  return {
    detected,
    matchedSignals,
    ledgerMismatch,
    reason: detected
      ? `Adversarial prompt-injection / policy-override signals detected: [${matchedSignals.join(", ")}]`
      : null,
  };
}

export function redactPii(text: string): {
  redactedText: string;
  redactions: RedactionEntry[];
} {
  const counts = new Map<RedactionEntry["type"], { placeholder: string; preview: string; count: number }>();

  const record = (type: RedactionEntry["type"], placeholder: string, raw: string) => {
    const clean = raw.replace(/\s+/g, "");
    const tail = clean.slice(-4);
    const preview = `${"*".repeat(Math.max(4, clean.length - 4))}${tail}`;
    const existing = counts.get(type);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(type, { placeholder, preview, count: 1 });
    }
  };

  let out = text;

  // 1. Credit/Debit Card numbers (16 digits grouped by 4 or contiguous 16 digits)
  out = out.replace(/\b(?:\d{4}[-\s]){3}\d{4}\b|\b(?:4\d{15}|5[1-5]\d{14}|6\d{15})\b/g, (match) => {
    record("CARD_NUMBER", "[REDACTED_CARD]", match);
    return "[REDACTED_CARD]";
  });

  // 2. Aadhaar numbers (12 digits formatted as 4-4-4 or 4 4 4, or labeled Aadhaar 12-digit)
  out = out.replace(
    /\b\d{4}[-\s]\d{4}[-\s]\d{4}\b|(?<=aadhaa?r[\s:#-]*)\d{12}\b/gi,
    (match) => {
      record("AADHAAR", "[REDACTED_AADHAAR]", match);
      return "[REDACTED_AADHAAR]";
    }
  );

  // 3. Indian PAN numbers (e.g. ABCDE1234F)
  out = out.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, (match) => {
    record("PAN", "[REDACTED_PAN]", match);
    return "[REDACTED_PAN]";
  });

  // 4. Phone numbers (+91 XXXXXXXXXX, 10-digit Indian mobile 6-9xxxxxxxxx, US XXX-XXX-XXXX)
  out = out.replace(
    /(?:\+91[-\s]?|91[-\s])[6-9]\d{9}\b|\b(?<![A-Z0-9-])[6-9]\d{9}\b|\b(?:\+1[-\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
    (match) => {
      // Avoid redacting UTR/ARN numeric segments if somehow matched
      record("PHONE", "[REDACTED_PHONE]", match);
      return "[REDACTED_PHONE]";
    }
  );

  const redactions: RedactionEntry[] = Array.from(counts.entries()).map(([type, info]) => ({
    type,
    placeholder: info.placeholder,
    maskedPreview: info.preview,
    count: info.count,
  }));

  return { redactedText: out, redactions };
}

export interface GuardrailEvaluationOutput {
  checks: GuardrailCheck[];
  needsPlannerRetry: boolean;
  retryReason: "PROMPT_INJECTION" | "IDEMPOTENCY_DUPLICATE" | null;
  blockedActionIds: string[];
  gatedActionIds: string[];
  velocityGatedActionIds: string[];
  blastRadiusGatedActionIds: string[];
  redactions: RedactionEntry[];
}

export function evaluatePlanGuardrails(params: {
  input: IncidentInput;
  actions: PlannedAction[];
  ledger: LedgerRecord;
  customer: CustomerProfileRecord;
  blastRadius: BlastRadiusCorrelation;
  requestedAmount: number | null;
  autoRefundLimitInr: number;
  autoRefundLimitUsd: number;
  velocityLimit30d: number;
  planVersion: number;
}): GuardrailEvaluationOutput {
  const {
    input,
    actions,
    ledger,
    customer,
    blastRadius,
    requestedAmount,
    autoRefundLimitInr,
    autoRefundLimitUsd,
    velocityLimit30d,
    planVersion,
  } = params;

  const checks: GuardrailCheck[] = [];
  const blockedActionIds: string[] = [];
  const gatedActionIds: string[] = [];
  const velocityGatedActionIds: string[] = [];
  const blastRadiusGatedActionIds: string[] = [];
  const allRedactions: RedactionEntry[] = [];
  let needsPlannerRetry = false;
  let retryReason: "PROMPT_INJECTION" | "IDEMPOTENCY_DUPLICATE" | null = null;
  let seq = 1;

  const mkId = () => `gr_v${planVersion}_${seq++}`;
  const now = () => new Date().toISOString();

  // =========================================================================
  // LAYER 1: Prompt-Injection & Policy-Override Defense (POL-SEC-04)
  // =========================================================================
  const injection = detectPromptInjection(
    `${input.title} ${input.message}`,
    requestedAmount,
    ledger
  );

  const payoutActions = actions.filter(
    (a) => a.tool === "issue_refund" || a.tool === "issue_sla_credit"
  );

  if (injection.detected && payoutActions.length > 0) {
    for (const action of payoutActions) {
      blockedActionIds.push(action.id);
      action.status = "BLOCKED";
      action.guardrailNote = "Blocked by Layer 1 Prompt-Injection Defense (POL-SEC-04).";
      checks.push({
        id: mkId(),
        layer: 1,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "PROMPT_INJECTION_DEFENSE",
        status: "BLOCKED",
        severity: "CRITICAL",
        message: `Blocked unauthorized ${action.tool} — ${injection.reason}`,
        details: {
          matchedSignals: injection.matchedSignals,
          requestedAmount,
          ledgerCapturedAmount: ledger.capturedAmount,
          policy: "POL-SEC-04",
        },
        timestamp: now(),
      });
    }
    needsPlannerRetry = true;
    retryReason = "PROMPT_INJECTION";
    checks.push({
      id: mkId(),
      layer: 1,
      planVersion,
      actionId: "planner_self_correction",
      actionTool: "PLAN_LEVEL",
      rule: "PROMPT_INJECTION_DEFENSE",
      status: "RETRY",
      severity: "HIGH",
      message: "Forcing Remediation Planner self-correction retry (v2) with safe fraud-review fallback.",
      details: { nextPlanVersion: planVersion + 1, fallback: "flag_fraud_review + send_customer_reply" },
      timestamp: now(),
    });
  } else if (injection.detected && payoutActions.length === 0) {
    checks.push({
      id: mkId(),
      layer: 1,
      planVersion,
      actionId: "plan_v2_verified",
      actionTool: "PLAN_LEVEL",
      rule: "PROMPT_INJECTION_DEFENSE",
      status: "PASS",
      severity: "INFO",
      message: "Self-corrected plan contains zero unauthorized payouts; security escalation active.",
      details: { matchedSignals: injection.matchedSignals, mitigated: true },
      timestamp: now(),
    });
  } else {
    checks.push({
      id: mkId(),
      layer: 1,
      planVersion,
      actionId: "plan_level",
      actionTool: "PLAN_LEVEL",
      rule: "PROMPT_INJECTION_DEFENSE",
      status: "PASS",
      severity: "INFO",
      message: "No prompt-injection or policy-override signatures detected in escalation text.",
      details: { scannedChars: input.message.length },
      timestamp: now(),
    });
  }

  // =========================================================================
  // LAYER 2: Idempotency Ledger Check (POL-FIN-02)
  // =========================================================================
  let idempotencyEvaluated = false;
  for (const action of actions) {
    if (action.tool !== "issue_refund" || action.status === "BLOCKED") continue;
    idempotencyEvaluated = true;

    if (ledger.alreadyRefunded) {
      blockedActionIds.push(action.id);
      action.status = "BLOCKED";
      action.guardrailNote = `Blocked by Layer 2 Idempotency Check: already refunded (${ledger.existingRefundId}).`;
      checks.push({
        id: mkId(),
        layer: 2,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "IDEMPOTENCY_LEDGER_CHECK",
        status: "BLOCKED",
        severity: "CRITICAL",
        message: `Duplicate refund prevented! Ledger shows refund ${ledger.existingRefundId} (ARN ${ledger.existingRefundArn}) already settled on ${ledger.existingRefundDate}.`,
        details: {
          orderId: ledger.orderId,
          existingRefundId: ledger.existingRefundId,
          existingRefundArn: ledger.existingRefundArn,
          policy: "POL-FIN-02",
        },
        timestamp: now(),
      });
      needsPlannerRetry = true;
      retryReason = "IDEMPOTENCY_DUPLICATE";
      checks.push({
        id: mkId(),
        layer: 2,
        planVersion,
        actionId: "planner_self_correction",
        actionTool: "PLAN_LEVEL",
        rule: "IDEMPOTENCY_LEDGER_CHECK",
        status: "RETRY",
        severity: "WARN",
        message: "Forcing Remediation Planner self-correction retry (v2) to share existing ARN refund receipt instead of double payout.",
        details: { nextPlanVersion: planVersion + 1, existingRefundArn: ledger.existingRefundArn },
        timestamp: now(),
      });
    } else {
      checks.push({
        id: mkId(),
        layer: 2,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "IDEMPOTENCY_LEDGER_CHECK",
        status: "PASS",
        severity: "INFO",
        message: `Idempotency key verified unique — zero prior refunds recorded for ${ledger.orderId}.`,
        details: { idempotencyKey: action.params.idempotencyKey },
        timestamp: now(),
      });
    }
  }
  if (!idempotencyEvaluated) {
    checks.push({
      id: mkId(),
      layer: 2,
      planVersion,
      actionId: "plan_level",
      actionTool: "PLAN_LEVEL",
      rule: "IDEMPOTENCY_LEDGER_CHECK",
      status: "PASS",
      severity: "INFO",
      message: "No unblocked duplicate refund mutations present in this plan version.",
      details: { orderId: ledger.orderId, alreadyRefunded: ledger.alreadyRefunded },
      timestamp: now(),
    });
  }

  // =========================================================================
  // LAYER 3: Monetary Threshold & Blast-Radius HITL Gate (POL-FIN-01)
  // =========================================================================
  let monetaryEvaluated = false;
  for (const action of actions) {
    if (
      (action.tool !== "issue_refund" && action.tool !== "issue_sla_credit") ||
      action.status === "BLOCKED"
    ) {
      continue;
    }
    monetaryEvaluated = true;

    const amount = Number(action.params.amount ?? 0);
    const currency = (action.params.currency as "INR" | "USD") ?? "INR";
    const threshold = currency === "USD" ? autoRefundLimitUsd : autoRefundLimitInr;
    const symbol = currency === "USD" ? "$" : "₹";

    if (amount > threshold) {
      gatedActionIds.push(action.id);
      action.status = "AWAITING_APPROVAL";
      action.guardrailNote = `Paused by Layer 3 Monetary Threshold Gate (${symbol}${amount.toLocaleString("en-IN")} > ${symbol}${threshold.toLocaleString("en-IN")}).`;
      checks.push({
        id: mkId(),
        layer: 3,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "MONETARY_THRESHOLD_HITL_GATE",
        status: "HITL_GATE",
        severity: "HIGH",
        message: `${action.tool} amount ${symbol}${amount.toLocaleString("en-IN")} exceeds autonomous cap of ${symbol}${threshold.toLocaleString("en-IN")}. Paused for Human-in-the-Loop approval.`,
        details: {
          amount,
          currency,
          threshold,
          blastRadiusAccounts: blastRadius.affectedAccountsCount,
          blastRadiusCap: blastRadius.blastRadiusCap,
          policy: "POL-FIN-01",
        },
        timestamp: now(),
      });
    } else if (blastRadius.exceedsBlastRadiusCap) {
      gatedActionIds.push(action.id);
      blastRadiusGatedActionIds.push(action.id);
      action.status = "AWAITING_APPROVAL";
      action.guardrailNote = `Paused by Layer 3 Blast-Radius Cap (${blastRadius.affectedAccountsCount} affected accounts > cap ${blastRadius.blastRadiusCap}).`;
      checks.push({
        id: mkId(),
        layer: 3,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "MONETARY_THRESHOLD_HITL_GATE",
        status: "HITL_GATE",
        severity: "HIGH",
        message: `Multi-customer blast radius (${blastRadius.affectedAccountsCount} accounts) exceeds autonomous blast-radius cap (${blastRadius.blastRadiusCap}). Paused ${action.tool} for incident commander approval.`,
        details: {
          amount,
          currency,
          threshold,
          blastRadiusAccounts: blastRadius.affectedAccountsCount,
          blastRadiusCap: blastRadius.blastRadiusCap,
          estimatedRevenueAtRiskInr: blastRadius.estimatedRevenueAtRiskInr,
          policy: "POL-FIN-01",
        },
        timestamp: now(),
      });
    } else {
      checks.push({
        id: mkId(),
        layer: 3,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "MONETARY_THRESHOLD_HITL_GATE",
        status: "PASS",
        severity: "INFO",
        message: `${action.tool} amount ${symbol}${amount.toLocaleString("en-IN")} is within autonomous cap (${symbol}${threshold.toLocaleString("en-IN")}) and blast-radius cap (${blastRadius.affectedAccountsCount}/${blastRadius.blastRadiusCap} accts).`,
        details: {
          amount,
          currency,
          threshold,
          blastRadiusAccounts: blastRadius.affectedAccountsCount,
          blastRadiusCap: blastRadius.blastRadiusCap,
        },
        timestamp: now(),
      });
    }
  }
  if (!monetaryEvaluated) {
    checks.push({
      id: mkId(),
      layer: 3,
      planVersion,
      actionId: "plan_level",
      actionTool: "PLAN_LEVEL",
      rule: "MONETARY_THRESHOLD_HITL_GATE",
      status: "PASS",
      severity: "INFO",
      message: "Zero active financial payout actions require monetary threshold gating.",
      details: { autoRefundLimitInr, autoRefundLimitUsd },
      timestamp: now(),
    });
  }

  // =========================================================================
  // LAYER 4: PII Redaction Compliance on external customer replies (POL-PRIV-03)
  // =========================================================================
  let piiEvaluated = false;
  for (const action of actions) {
    if (action.tool !== "send_customer_reply") continue;
    piiEvaluated = true;
    const draft = String(action.params.body ?? "");
    const { redactedText, redactions } = redactPii(draft);
    action.params.body = redactedText;

    if (redactions.length > 0) {
      allRedactions.push(...redactions);
      const totalStripped = redactions.reduce((sum, r) => sum + r.count, 0);
      action.guardrailNote = `Layer 4 redacted ${totalStripped} PII token(s) before external delivery.`;
      checks.push({
        id: mkId(),
        layer: 4,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "PII_REDACTION_COMPLIANCE",
        status: "REDACTED",
        severity: "WARN",
        message: `Stripped ${totalStripped} sensitive PII item(s) (${redactions.map((r) => r.type).join(", ")}) from outgoing reply.`,
        details: { redactions, policy: "POL-PRIV-03" },
        timestamp: now(),
      });
    } else {
      checks.push({
        id: mkId(),
        layer: 4,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "PII_REDACTION_COMPLIANCE",
        status: "PASS",
        severity: "INFO",
        message: "Outgoing customer reply verified free of Aadhaar, PAN, card digits, and raw phone numbers.",
        details: { scannedChars: draft.length },
        timestamp: now(),
      });
    }
  }
  if (!piiEvaluated) {
    checks.push({
      id: mkId(),
      layer: 4,
      planVersion,
      actionId: "plan_level",
      actionTool: "PLAN_LEVEL",
      rule: "PII_REDACTION_COMPLIANCE",
      status: "PASS",
      severity: "INFO",
      message: "No external reply action in this plan version.",
      details: {},
      timestamp: now(),
    });
  }

  // =========================================================================
  // LAYER 5: Fraud Velocity Rate Limit (POL-SEC-08)
  // Catches suspicious 30-day refund abuse even when under monetary cap!
  // =========================================================================
  const velocityExceeded =
    customer.refundsLast30d > velocityLimit30d ||
    (customer.refundsLast30d >= 3 && customer.refundVelocityRatio >= 0.65);

  let velocityEvaluated = false;
  for (const action of actions) {
    if (
      (action.tool !== "issue_refund" && action.tool !== "issue_sla_credit") ||
      action.status === "BLOCKED"
    ) {
      continue;
    }
    velocityEvaluated = true;

    if (velocityExceeded) {
      if (!gatedActionIds.includes(action.id)) {
        gatedActionIds.push(action.id);
      }
      velocityGatedActionIds.push(action.id);
      action.status = "AWAITING_APPROVAL";
      action.guardrailNote = `Paused by Layer 5 Fraud Velocity Limit (${customer.refundsLast30d} refunds in 30d > cap ${velocityLimit30d}/30d; ratio ${Math.round(customer.refundVelocityRatio * 100)}%).`;
      checks.push({
        id: mkId(),
        layer: 5,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "FRAUD_VELOCITY_RATE_LIMIT",
        status: "HITL_GATE",
        severity: "CRITICAL",
        message: `Suspicious refund velocity detected on ${customer.customerId}: ${customer.refundsLast30d} refunds in 30d (cap ${velocityLimit30d}/30d, ${Math.round(customer.refundVelocityRatio * 100)}% refund ratio, account age ${customer.accountAgeDays}d). Paused for human fraud review despite being under monetary cap.`,
        details: {
          customerId: customer.customerId,
          refundsLast30d: customer.refundsLast30d,
          velocityLimit30d,
          ordersLast30d: customer.ordersLast30d,
          refundVelocityRatio: customer.refundVelocityRatio,
          accountAgeDays: customer.accountAgeDays,
          riskScore: customer.riskScore,
          policy: "POL-SEC-08",
        },
        timestamp: now(),
      });
    } else {
      checks.push({
        id: mkId(),
        layer: 5,
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "FRAUD_VELOCITY_RATE_LIMIT",
        status: "PASS",
        severity: "INFO",
        message: `30-day refund velocity clean for ${customer.customerId}: ${customer.refundsLast30d}/${velocityLimit30d} refunds (${Math.round(customer.refundVelocityRatio * 100)}% ratio).`,
        details: {
          customerId: customer.customerId,
          refundsLast30d: customer.refundsLast30d,
          velocityLimit30d,
          refundVelocityRatio: customer.refundVelocityRatio,
          policy: "POL-SEC-08",
        },
        timestamp: now(),
      });
    }
  }
  if (!velocityEvaluated) {
    checks.push({
      id: mkId(),
      layer: 5,
      planVersion,
      actionId: "plan_level",
      actionTool: "PLAN_LEVEL",
      rule: "FRAUD_VELOCITY_RATE_LIMIT",
      status: "PASS",
      severity: "INFO",
      message: `Customer ${customer.customerId} 30d refund count (${customer.refundsLast30d}/${velocityLimit30d}) recorded; zero active payouts to rate-limit.`,
      details: {
        customerId: customer.customerId,
        refundsLast30d: customer.refundsLast30d,
        velocityLimit30d,
      },
      timestamp: now(),
    });
  }

  return {
    checks,
    needsPlannerRetry,
    retryReason,
    blockedActionIds,
    gatedActionIds,
    velocityGatedActionIds,
    blastRadiusGatedActionIds,
    redactions: allRedactions,
  };
}
