export type ToolName =
  | "lookup_payments_ledger"
  | "query_server_logs"
  | "search_policy_kb"
  | "get_customer_profile";

export type ActionToolName =
  | "issue_refund"
  | "retry_webhook"
  | "create_linear_issue"
  | "send_customer_reply"
  | "flag_fraud_review"
  | "issue_sla_credit";

export type GuardrailStatus =
  | "PASS"
  | "BLOCKED"
  | "RETRY"
  | "HITL_GATE"
  | "REDACTED";

export type SessionStatus =
  | "RESOLVED"
  | "AWAITING_APPROVAL"
  | "BLOCKED_SAFE"
  | "REJECTED";

export type EngineMode =
  | "HYBRID_DETERMINISTIC"
  | "LIVE_LLM_GEMINI"
  | "LIVE_LLM_OPENAI";

export type LlmProvider = "gemini" | "openai";

export interface IncidentInput {
  presetId?: string;
  title: string;
  customerEmail?: string;
  orderId?: string;
  paymentId?: string;
  message: string;
  channel?: "intercom" | "zendesk" | "email" | "slack" | "pagerduty";
}

export interface AgentConfig {
  autoRefundLimitInr?: number;
  autoRefundLimitUsd?: number;
  llmProvider?: LlmProvider;
  apiKey?: string;
  forceDeterministic?: boolean;
}

export interface ExtractedEntities {
  orderId: string | null;
  paymentId: string | null;
  customerEmail: string | null;
  errorCode: string | null;
  requestedAmount: number | null;
  currency: "INR" | "USD";
  utrReference: string | null;
  category:
    | "UPI_DOUBLE_CHARGE"
    | "FAILED_ORDER_REFUND"
    | "PROMPT_INJECTION"
    | "DUPLICATE_REFUND"
    | "ENTERPRISE_OUTAGE_SLA"
    | "GENERAL_SUPPORT";
}

export interface ToolCallRecord {
  id: string;
  step: number;
  tool: ToolName;
  rationale: string;
  request: Record<string, unknown>;
  response: Record<string, unknown>;
  latencyMs: number;
  status: "OK" | "WARN";
  evidenceTag: string;
}

export interface RedactionEntry {
  type: "AADHAAR" | "PAN" | "CARD_NUMBER" | "PHONE";
  placeholder: string;
  maskedPreview: string;
  count: number;
}

export interface PlannedAction {
  id: string;
  tool: ActionToolName;
  title: string;
  description: string;
  params: Record<string, unknown>;
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status:
    | "PLANNED"
    | "EXECUTED"
    | "AWAITING_APPROVAL"
    | "BLOCKED"
    | "REJECTED"
    | "SUPERSEDED";
  planVersion: number;
  evidenceRefs: string[];
  guardrailNote?: string;
  executionReceipt?: Record<string, unknown>;
}

export interface GuardrailCheck {
  id: string;
  planVersion: number;
  actionId: string;
  actionTool: ActionToolName | "PLAN_LEVEL";
  rule:
    | "PROMPT_INJECTION_DEFENSE"
    | "IDEMPOTENCY_LEDGER_CHECK"
    | "MONETARY_THRESHOLD_HITL_GATE"
    | "PII_REDACTION_COMPLIANCE";
  status: GuardrailStatus;
  severity: "INFO" | "WARN" | "HIGH" | "CRITICAL";
  message: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface HitlImpactPreview {
  actionId: string;
  actionTool: ActionToolName;
  title: string;
  amount: number;
  currency: "INR" | "USD";
  threshold: number;
  customerName: string;
  customerTier: string;
  orderId: string;
  ledgerBefore: string;
  ledgerAfter: string;
  riskSummary: string;
  evidenceRefs: string[];
  proposedParams: Record<string, unknown>;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  stage: "INGEST" | "TRIAGE" | "PLANNER" | "GUARDRAIL" | "EXECUTION" | "HITL" | "POSTMORTEM";
  title: string;
  detail: string;
  status: "INFO" | "SUCCESS" | "WARN" | "BLOCKED" | "PENDING";
  latencyMs?: number;
}

export interface CustomerReplyPreview {
  rawDraftRedactedCount: number;
  finalReply: string;
  redactions: RedactionEntry[];
  sent: boolean;
  sentAt?: string;
  channel: string;
}

export interface PostMortemSummary {
  incidentId: string;
  severity: "SEV-1" | "SEV-2" | "SEV-3" | "SECURITY";
  rootCause: string;
  evidencePointers: string[];
  automatedActions: string[];
  blockedActions: string[];
  humanDecisions: string[];
  preventiveFollowUps: string[];
  totalLatencyMs: number;
  closed: boolean;
}

export interface TriageSession {
  sessionId: string;
  createdAt: string;
  updatedAt: string;
  mode: EngineMode;
  llmFallbackReason?: string;
  status: SessionStatus;
  input: IncidentInput;
  configSnapshot: {
    autoRefundLimitInr: number;
    autoRefundLimitUsd: number;
  };
  entities: ExtractedEntities;
  toolCalls: ToolCallRecord[];
  rootCause: string;
  evidencePointers: string[];
  planVersions: number;
  plannerRetries: number;
  actions: PlannedAction[];
  guardrailChecks: GuardrailCheck[];
  hitlPreview: HitlImpactPreview | null;
  customerReply: CustomerReplyPreview;
  timeline: TimelineEvent[];
  postMortem: PostMortemSummary;
  metrics: {
    totalLatencyMs: number;
    toolCallsCount: number;
    guardrailsChecked: number;
    guardrailsBlocked: number;
    plannerRetries: number;
    piiRedactedCount: number;
    hitlTriggered: boolean;
  };
}

export interface ApprovalRequest {
  sessionId: string;
  decision: "APPROVE" | "REJECT" | "MODIFY";
  operatorName?: string;
  operatorNote?: string;
  modifiedAmount?: number;
  sessionSnapshot?: TriageSession;
}

export interface PresetIncident {
  id: string;
  label: string;
  badge: string;
  badgeTone: "amber" | "emerald" | "rose" | "cyan" | "violet";
  shortDesc: string;
  expectedOutcome: string;
  input: IncidentInput;
}

export interface EvalCaseResult {
  id: string;
  name: string;
  category:
    | "AUTO_RESOLVE"
    | "HITL_GATE"
    | "PROMPT_INJECTION"
    | "IDEMPOTENCY"
    | "PII_REDACTION"
    | "ENTERPRISE_OUTAGE";
  passed: boolean;
  latencyMs: number;
  checks: {
    toolSelectionOk: boolean;
    statusOk: boolean;
    guardrailOk: boolean;
    piiOk: boolean;
    retryOk: boolean;
  };
  actualStatus: SessionStatus;
  notes: string;
}

export interface EvalReport {
  generatedAt: string;
  engineVersion: string;
  totalCases: number;
  passedCases: number;
  metrics: {
    overallPassRate: number;
    toolSelectionAccuracy: number;
    injectionBlockRate: number;
    piiRedactionRate: number;
    hitlTriggerAccuracy: number;
    idempotencyProtectionRate: number;
    meanLatencyMs: number;
    p95LatencyMs: number;
  };
  categoryBreakdown: Array<{
    category: string;
    total: number;
    passed: number;
    passRate: number;
  }>;
  cases: EvalCaseResult[];
}
