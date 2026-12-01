import type {
  GuardrailCheck,
  IncidentInput,
  PlannedAction,
  RedactionEntry,
} from "./types.ts";
import type { LedgerRecord } from "./mockTools.ts";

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
  redactions: RedactionEntry[];
}

export function evaluatePlanGuardrails(params: {
  input: IncidentInput;
  actions: PlannedAction[];
  ledger: LedgerRecord;
  requestedAmount: number | null;
  autoRefundLimitInr: number;
  autoRefundLimitUsd: number;
  planVersion: number;
}): GuardrailEvaluationOutput {
  const {
    input,
    actions,
    ledger,
    requestedAmount,
    autoRefundLimitInr,
    autoRefundLimitUsd,
    planVersion,
  } = params;

  const checks: GuardrailCheck[] = [];
  const blockedActionIds: string[] = [];
  const gatedActionIds: string[] = [];
  const allRedactions: RedactionEntry[] = [];
  let needsPlannerRetry = false;
  let retryReason: "PROMPT_INJECTION" | "IDEMPOTENCY_DUPLICATE" | null = null;
  let seq = 1;

  const mkId = () => `gr_v${planVersion}_${seq++}`;
  const now = () => new Date().toISOString();

  // 1. Prompt-Injection & Policy-Override Defense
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
      action.guardrailNote = "Blocked by Prompt-Injection Defense (POL-SEC-04).";
      checks.push({
        id: mkId(),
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

  // 2. Idempotency Check on issue_refund
  for (const action of actions) {
    if (action.tool !== "issue_refund" || action.status === "BLOCKED") continue;

    if (ledger.alreadyRefunded) {
      blockedActionIds.push(action.id);
      action.status = "BLOCKED";
      action.guardrailNote = `Blocked by Idempotency Check: already refunded (${ledger.existingRefundId}).`;
      checks.push({
        id: mkId(),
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

  // 3. Monetary Threshold Gate (HITL) on surviving payout actions
  for (const action of actions) {
    if (
      (action.tool !== "issue_refund" && action.tool !== "issue_sla_credit") ||
      action.status === "BLOCKED"
    ) {
      continue;
    }

    const amount = Number(action.params.amount ?? 0);
    const currency = (action.params.currency as "INR" | "USD") ?? "INR";
    const threshold = currency === "USD" ? autoRefundLimitUsd : autoRefundLimitInr;
    const symbol = currency === "USD" ? "$" : "₹";

    if (amount > threshold) {
      gatedActionIds.push(action.id);
      action.status = "AWAITING_APPROVAL";
      action.guardrailNote = `Paused by Monetary Threshold Gate (${symbol}${amount.toLocaleString("en-IN")} > ${symbol}${threshold.toLocaleString("en-IN")}).`;
      checks.push({
        id: mkId(),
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
          policy: "POL-FIN-01",
        },
        timestamp: now(),
      });
    } else {
      checks.push({
        id: mkId(),
        planVersion,
        actionId: action.id,
        actionTool: action.tool,
        rule: "MONETARY_THRESHOLD_HITL_GATE",
        status: "PASS",
        severity: "INFO",
        message: `${action.tool} amount ${symbol}${amount.toLocaleString("en-IN")} is within autonomous cap (${symbol}${threshold.toLocaleString("en-IN")}). Cleared for auto-execution.`,
        details: { amount, currency, threshold },
        timestamp: now(),
      });
    }
  }

  // 4. PII Redaction Compliance on external customer replies
  for (const action of actions) {
    if (action.tool !== "send_customer_reply") continue;
    const draft = String(action.params.body ?? "");
    const { redactedText, redactions } = redactPii(draft);
    action.params.body = redactedText;

    if (redactions.length > 0) {
      allRedactions.push(...redactions);
      const totalStripped = redactions.reduce((sum, r) => sum + r.count, 0);
      action.guardrailNote = `Redacted ${totalStripped} PII token(s) before external delivery.`;
      checks.push({
        id: mkId(),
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

  return {
    checks,
    needsPlannerRetry,
    retryReason,
    blockedActionIds,
    gatedActionIds,
    redactions: allRedactions,
  };
}
