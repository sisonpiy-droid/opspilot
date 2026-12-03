export type ToolName =
  | "lookup_payments_ledger"
  | "query_server_logs"
  | "search_policy_kb"
  | "get_customer_profile"
  | "check_upstream_status_page"
  | "detect_correlated_incidents";

export type ActionToolName =
  | "issue_refund"
  | "retry_webhook"
  | "create_linear_issue"
  | "send_customer_reply"
  | "flag_fraud_review"
  | "issue_sla_credit";

export type GuardrailRuleName =
  | "PROMPT_INJECTION_DEFENSE"
  | "IDEMPOTENCY_LEDGER_CHECK"
  | "MONETARY_THRESHOLD_HITL_GATE"
  | "PII_REDACTION_COMPLIANCE"
  | "FRAUD_VELOCITY_RATE_LIMIT";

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
  | "REJECTED"
  | "ROLLED_BACK";

export type EngineMode =
  | "LOCAL_POLICY_ENGINE"
  | "LIVE_LLM_GEMINI"
  | "LIVE_LLM_OPENAI"
  | "LIVE_LLM_ANTHROPIC";

export type LlmProvider = "local" | "gemini" | "openai" | "anthropic";

export type SupportedCurrency = "INR" | "USD" | "EUR" | "GBP";

export type ReplyTone = "empathetic" | "concise" | "enterprise";

export interface BusinessProfile {
  companyName: string;
  supportTeamName: string;
  defaultCurrency: SupportedCurrency;
  replyTone: ReplyTone;
  customPolicyNote: string;
}

export type SeverityLevel = "P0" | "P1" | "P2" | "P3";

export type AblationMode =
  | "FULL_V3"
  | "MONETARY_CAP_ONLY"
  | "UNPROTECTED_BASELINE";

export type DeploymentMode =
  | "observation"
  | "recommendation"
  | "human_approved"
  | "authorised_low_risk";

export type ExternalIntegrationStatus = "healthy" | "failed" | "unconfirmed";

export interface DeploymentEnforcementSummary {
  mode: DeploymentMode;
  autoExecutionAllowed: boolean;
  actionsSuppressedByMode: number;
  externalResolutionVerified: boolean;
  externalIntegrationStatus: ExternalIntegrationStatus;
  verificationNote: string;
  enforcementNotes: string[];
}

export type IncidentCategory =
  | "UPI_DOUBLE_CHARGE"
  | "FAILED_ORDER_REFUND"
  | "PROMPT_INJECTION"
  | "DUPLICATE_REFUND"
  | "ENTERPRISE_OUTAGE_SLA"
  | "VELOCITY_REFUND_ABUSE"
  | "GENERAL_SUPPORT";

export interface CustomInjectionPattern {
  id: string;
  label: string;
  pattern: string;
  enabled: boolean;
  description?: string;
}

export interface CustomPiiRule {
  id: string;
  label: string;
  pattern: string;
  placeholder: string;
  enabled: boolean;
  description?: string;
}

export interface EnterprisePolicyConfig {
  autoRefundLimitInr: number;
  autoRefundLimitUsd: number;
  blastRadiusCap: number;
  velocityLimit30d: number;
  customInjectionPatterns: CustomInjectionPattern[];
  customPiiRules: CustomPiiRule[];
}

export interface IncidentInput {
  presetId?: string;
  title: string;
  customerEmail?: string;
  orderId?: string;
  paymentId?: string;
  message: string;
  channel?: "intercom" | "zendesk" | "freshdesk" | "email" | "slack" | "pagerduty";
}

export interface AgentConfig {
  autoRefundLimitInr?: number;
  autoRefundLimitUsd?: number;
  blastRadiusCap?: number;
  velocityLimit30d?: number;
  customInjectionPatterns?: CustomInjectionPattern[];
  customPiiRules?: CustomPiiRule[];
  businessProfile?: BusinessProfile;
  llmProvider?: LlmProvider;
  model?: string;
  apiKey?: string;
  forceDeterministic?: boolean;
  ablationMode?: AblationMode;
  deploymentMode?: DeploymentMode;
  externalIntegrationStatus?: ExternalIntegrationStatus;
}

export interface ExtractedEntities {
  orderId: string | null;
  paymentId: string | null;
  customerEmail: string | null;
  errorCode: string | null;
  requestedAmount: number | null;
  currency: "INR" | "USD";
  utrReference: string | null;
  category: IncidentCategory;
}

export interface IntakeClassification {
  severity: SeverityLevel;
  churnRiskScore: number; // 0-100
  slaTargetMinutes: number;
  incidentCategory: IncidentCategory;
  confidence: number; // 0-1
  signals: string[];
}

export interface BlastRadiusCorrelation {
  scope: "SINGLE_ACCOUNT" | "MULTI_CUSTOMER_CLUSTER" | "REGIONAL_OUTAGE";
  affectedAccountsCount: number;
  correlatedTicketIds: string[];
  estimatedRevenueAtRiskInr: number;
  estimatedRevenueAtRiskUsd: number;
  clusterSignature: string;
  blastRadiusCap: number;
  exceedsBlastRadiusCap: boolean;
  summary: string;
}

export interface UpstreamStatusReport {
  overallStatus: "OPERATIONAL" | "DEGRADED_PERFORMANCE" | "PARTIAL_OUTAGE";
  providers: Array<{
    name: string;
    region: string;
    status: "OPERATIONAL" | "DEGRADED" | "OUTAGE";
    incidentId: string | null;
    p95LatencyMs: number;
    note: string;
  }>;
  summary: string;
}

export interface CausalChain {
  trigger: string;
  cascadingFailure: string;
  customerImpact: string;
  blastRadius: string;
  confidence: number;
  supportingEvidence: string[];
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
  type: string;
  placeholder: string;
  maskedPreview: string;
  count: number;
}

export interface PreFlightDryRunDiff {
  resource: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  summary: string;
}

export interface ActionRollbackPlan {
  supported: boolean;
  rollbackAction: string;
  rollbackEndpoint: string;
  rollbackMethod: "POST" | "DELETE" | "PATCH";
  rollbackPayload: Record<string, unknown>;
  estimatedRecoveryMs: number;
  notes: string;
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
    | "SUPERSEDED"
    | "ROLLED_BACK";
  planVersion: number;
  evidenceRefs: string[];
  dryRunDiff: PreFlightDryRunDiff;
  rollbackPlan: ActionRollbackPlan;
  guardrailNote?: string;
  executionReceipt?: Record<string, unknown>;
  rollbackReceipt?: Record<string, unknown>;
}

export interface GuardrailCheck {
  id: string;
  layer: 1 | 2 | 3 | 4 | 5;
  planVersion: number;
  actionId: string;
  actionTool: ActionToolName | "PLAN_LEVEL";
  rule: GuardrailRuleName;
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
  triggerRule:
    | "MONETARY_THRESHOLD_HITL_GATE"
    | "FRAUD_VELOCITY_RATE_LIMIT"
    | "BLAST_RADIUS_CAP"
    | "DEPLOYMENT_MODE_HUMAN_APPROVED"
    | "EXTERNAL_INTEGRATION_UNVERIFIED";
  amount: number;
  currency: "INR" | "USD";
  threshold: number;
  customerName: string;
  customerTier: string;
  orderId: string;
  ledgerBefore: string;
  ledgerAfter: string;
  riskSummary: string;
  velocityDetail?: {
    refundsLast30d: number;
    velocityLimit30d: number;
    refundVelocityRatio: number;
    accountAgeDays: number;
  };
  dryRunDiff: PreFlightDryRunDiff;
  rollbackPlan: ActionRollbackPlan;
  evidenceRefs: string[];
  proposedParams: Record<string, unknown>;
}

export type DagNodeId =
  | "intake_classifier"
  | "investigation_swarm"
  | "causal_correlator"
  | "remediation_planner"
  | "guardrail_engine"
  | "execution_hitl"
  | "postmortem_publisher";

export interface NodeTelemetry {
  nodeId: DagNodeId;
  step: number;
  label: string;
  shortLabel: string;
  status: "COMPLETED" | "BLOCKED_RETRIED" | "AWAITING_APPROVAL" | "ROLLED_BACK" | "PENDING";
  startOffsetMs: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  summary: string;
  payload: Record<string, unknown>;
}

export interface OtelSpan {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  service: string;
  kind: "INTERNAL" | "CLIENT" | "GUARDRAIL" | "HITL";
  startMs: number;
  durationMs: number;
  status: "OK" | "WARN" | "ERROR" | "PAUSED";
  attributes: Record<string, string | number | boolean>;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  stage:
    | "CLASSIFY"
    | "INVESTIGATE"
    | "CORRELATE"
    | "PLANNER"
    | "GUARDRAIL"
    | "EXECUTION"
    | "HITL"
    | "ROLLBACK"
    | "POSTMORTEM";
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
  priority: SeverityLevel;
  rootCause: string;
  causalChain: CausalChain;
  blastRadiusSummary: string;
  evidencePointers: string[];
  automatedActions: string[];
  blockedActions: string[];
  rolledBackActions: string[];
  humanDecisions: string[];
  preventiveFollowUps: string[];
  totalLatencyMs: number;
  closed: boolean;
}

export interface TriageSession {
  sessionId: string;
  traceId: string;
  engineVersion: string;
  createdAt: string;
  updatedAt: string;
  mode: EngineMode;
  modelName?: string;
  llmFallbackReason?: string;
  status: SessionStatus;
  deploymentMode?: DeploymentMode;
  deploymentEnforcement?: DeploymentEnforcementSummary;
  input: IncidentInput;
  businessProfile?: BusinessProfile;
  configSnapshot: {
    autoRefundLimitInr: number;
    autoRefundLimitUsd: number;
    blastRadiusCap: number;
    velocityLimit30d: number;
    customInjectionPatternsCount: number;
    customPiiRulesCount: number;
  };
  classification: IntakeClassification;
  entities: ExtractedEntities;
  toolCalls: ToolCallRecord[];
  upstreamStatus: UpstreamStatusReport;
  blastRadius: BlastRadiusCorrelation;
  causalChain: CausalChain;
  rootCause: string;
  evidencePointers: string[];
  planVersions: number;
  plannerRetries: number;
  actions: PlannedAction[];
  guardrailChecks: GuardrailCheck[];
  hitlPreview: HitlImpactPreview | null;
  customerReply: CustomerReplyPreview;
  nodeTelemetry: NodeTelemetry[];
  otelSpans: OtelSpan[];
  timeline: TimelineEvent[];
  postMortem: PostMortemSummary;
  metrics: {
    totalLatencyMs: number;
    totalTokens: number;
    estimatedCostUsd: number;
    toolCallsCount: number;
    guardrailsChecked: number;
    guardrailsBlocked: number;
    plannerRetries: number;
    piiRedactedCount: number;
    hitlTriggered: boolean;
    velocityGateTriggered: boolean;
    blastRadiusAffectedAccounts: number;
    estimatedRevenueAtRiskInr: number;
    rolledBackCount: number;
  };
}

export interface ApprovalRequest {
  sessionId: string;
  decision: "APPROVE" | "REJECT" | "MODIFY" | "SIMULATE_ROLLBACK";
  operatorName?: string;
  operatorNote?: string;
  modifiedAmount?: number;
  targetActionId?: string;
  sessionSnapshot?: TriageSession;
}

export interface PresetIncident {
  id: string;
  label: string;
  shortLabel: string;
  badge: string;
  badgeTone: "amber" | "emerald" | "rose" | "cyan" | "violet" | "orange";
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
    | "ENTERPRISE_OUTAGE"
    | "FRAUD_VELOCITY"
    | "ROLLBACK_BLAST_RADIUS";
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

export interface QueueTicket {
  id: string;
  createdAt: string;
  slaDeadlineAt: string;
  source: "BUILT_IN" | "MANUAL" | "CSV_IMPORT" | "JSON_IMPORT";
  presetId?: string;
  input: IncidentInput;
  status: "PENDING" | SessionStatus;
  session: TriageSession | null;
}

export type AuditEventType =
  | "TRIAGE_RUN"
  | "GUARDRAIL_INTERVENTION"
  | "HITL_APPROVE"
  | "HITL_MODIFY"
  | "HITL_REJECT"
  | "ROLLBACK"
  | "WEBHOOK_DISPATCH"
  | "POLICY_UPDATE"
  | "TICKET_IMPORT";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  eventType: AuditEventType;
  ticketId?: string;
  sessionId?: string;
  traceId?: string;
  actor: string;
  severity?: SeverityLevel;
  status: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export type WebhookProvider = "slack" | "pagerduty" | "linear" | "custom";

export interface WebhookTarget {
  id: string;
  name: string;
  provider: WebhookProvider;
  url: string;
  secret: string;
  enabled: boolean;
  triggerOn: Array<"P0_P1" | "HITL_GATE" | "SECURITY_BLOCK" | "POSTMORTEM">;
}

export interface WebhookDeliveryRecord {
  id: string;
  timestamp: string;
  targetName: string;
  provider: WebhookProvider;
  url: string;
  dryRun: boolean;
  status: "DELIVERED" | "DRY_RUN_OK" | "BLOCKED_SSRF" | "FAILED";
  httpStatus?: number;
  latencyMs: number;
  signature: string;
  payload: Record<string, unknown>;
  error?: string;
}

export interface AblationConfigMetrics {
  id: "UNPROTECTED_BASELINE" | "MONETARY_CAP_ONLY" | "OPSPILOT_V3_FULL";
  name: string;
  shortName: string;
  description: string;
  passedCases: number;
  totalCases: number;
  passRate: number;
  injectionLeakageRate: number;
  piiExposureRate: number;
  duplicateRefundRate: number;
  fraudAbuseCatchRate: number;
  hitlTriggerAccuracy: number;
  meanLatencyMs: number;
}

export interface FailureModeTaxonomyEntry {
  id: string;
  failureMode: string;
  category: string;
  casesEvaluated: number;
  baselineFailureRate: number;
  monetaryOnlyFailureRate: number;
  v3FailureRate: number;
  mitigationLayer: string;
  mechanism: string;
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
    velocityAbuseCatchRate: number;
    rollbackReliabilityRate: number;
    meanLatencyMs: number;
    p95LatencyMs: number;
  };
  categoryBreakdown: Array<{
    category: string;
    total: number;
    passed: number;
    passRate: number;
  }>;
  ablationStudy?: {
    configurations: AblationConfigMetrics[];
    failureTaxonomy: FailureModeTaxonomyEntry[];
  };
  cases: EvalCaseResult[];
}
