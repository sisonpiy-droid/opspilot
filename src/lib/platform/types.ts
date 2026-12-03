// Project Ascension V3 — Shared Autonomous Platform Types
// Normalized relational entities, executable handler runtime, honest telemetry, strict tenant ACLs.

export type OrgRole = 'admin' | 'partner' | 'analyst' | 'viewer';

export type UxLayer = 'executive' | 'operator' | 'advanced';

export type LoopType =
  | 'A_research'
  | 'B_adversarial'
  | 'C_decision'
  | 'D_execution'
  | 'E_outcome_learning'
  | 'F_monitoring'
  | 'G_self_eval';

export type RunTrigger = 'manual' | 'event' | 'scheduled' | 'handoff' | 'assistant';

export type RunState =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'paused'
  | 'blocked'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'dead_letter';

export type MemoryLayer = 'working' | 'episodic' | 'semantic' | 'procedural';

export type EvidenceClassification =
  | 'verified_fact'
  | 'reported_claim'
  | 'founder_provided'
  | 'user_provided'
  | 'secondary_estimate'
  | 'model_inference'
  | 'illustrative_assumption'
  | 'assumption'
  | 'estimate'
  | 'forecast'
  | 'hypothesis'
  | 'unknown';

export type EvidenceFreshness = 'fresh' | 'aging' | 'stale';

export type MetricBasis = 'measured' | 'user_reported' | 'estimated' | 'hypothetical';

export type TelemetrySource = 'provider_reported' | 'deterministic_local' | 'unavailable';

export interface DatabaseStatus {
  engine: 'postgresql' | 'sqlite-local-dev' | 'unconfigured-ephemeral-preview';
  databaseConfigured: boolean;
  durableProduction: boolean;
  schemaVersion: string;
  warning?: string;
}

export interface Organisation {
  id: string;
  slug: string;
  name: string;
  appSlug: string;
  retentionDays: number;
  createdAt: string;
  updatedAt: string;
  settings: Record<string, unknown>;
}

export interface PlatformUser {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface OrgMembership {
  orgId: string;
  userId: string;
  role: OrgRole;
  restrictedRoomIds: string[];
  invitedBy?: string;
  joinedAt: string;
}

export interface AuthSession {
  id: string;
  userId: string;
  orgId: string;
  tokenHash: string;
  csrfToken: string;
  expiresAt: string;
  createdAt: string;
}

export interface RequestPrincipal {
  authenticated: boolean;
  authMode: 'session-cookie' | 'anonymous-guest' | 'scheduler-token';
  userId: string;
  email: string;
  displayName: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: OrgRole;
  restrictedRoomIds: string[];
  csrfToken?: string;
  availableOrgs: Array<{ id: string; name: string; slug: string; role: OrgRole }>;
}

export interface AgentCapabilityDef {
  id: string;
  name: string;
  domain: string;
  capabilities: string[];
  allowedTools: string[];
  requiresApprovalFor: string[];
  maxIterations: number;
  timeoutMs: number;
  defaultLoop: LoopType;
  healthStatus: 'healthy' | 'degraded';
}

export interface StepTelemetry {
  source: TelemetrySource;
  modelUsed?: string;
  tokensInput: number | null;
  tokensOutput: number | null;
  costUsd: number | null;
  claimsProduced: number;
  claimsSupported: number;
  toolCallsExecuted: number;
}

export interface WorkflowStepRecord {
  stepId: string;
  handlerKey: string;
  agentId: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'blocked' | 'skipped' | 'awaiting_approval';
  iteration: number;
  dependsOn: string[];
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  startedAt?: string;
  completedAt?: string;
  durationMs: number;
  summary: string;
  evidenceIds: string[];
  telemetry: StepTelemetry;
  error?: string;
}

export interface RunBudget {
  maxIterations: number;
  maxElapsedMs: number;
  maxToolCalls: number;
}

export interface RunResourceUsage {
  iterationsUsed: number;
  toolCallsUsed: number;
  elapsedMs: number;
  telemetrySource: TelemetrySource;
  tokensInput: number | null;
  tokensOutput: number | null;
  costUsd: number | null;
  tokensEstimated: number | null;
  costEstimatedUsd: number | null;
}

export interface AgentRunRecord {
  id: string;
  orgId: string;
  workflowType: string;
  loopType: LoopType;
  trigger: RunTrigger;
  objective: string;
  entityId?: string;
  restrictedRoomId?: string;
  state: RunState;
  idempotencyKey?: string;
  workflowVersion: string;
  modelVersion: string;
  promptVersion: string;
  inputRefs: Record<string, unknown>;
  steps: WorkflowStepRecord[];
  evidenceIds: string[];
  outputs: Record<string, unknown>;
  validation: {
    passed: boolean;
    materialClaimsCount: number;
    supportedClaimsCount: number;
    unsupportedClaimsCount: number;
    evidenceCoveragePct: number;
    notes: string[];
  };
  budget: RunBudget;
  resourceUsage: RunResourceUsage;
  approvalRequired: boolean;
  approvalReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  retryCount: number;
  maxRetries: number;
  errorHistory: Array<{ timestamp: string; message: string; stepId?: string }>;
  followUpConditions: string[];
  leaseOwner?: string | null;
  leaseExpiresAt?: string | null;
  checkpointStepIndex: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EntitySnapshot {
  timestamp: string;
  sourceRef: string;
  summary: string;
  attributes: Record<string, unknown>;
}

export interface EntityNode {
  id: string;
  orgId: string;
  canonicalKey: string;
  entityType: string;
  name: string;
  aliases: string[];
  restrictedRoomId?: string;
  attributes: Record<string, unknown>;
  snapshots: EntitySnapshot[];
  createdAt: string;
  updatedAt: string;
}

export interface EntityEdge {
  id: string;
  orgId: string;
  fromEntityId: string;
  toEntityId: string;
  relation: string;
  epistemicType: 'observed_fact' | 'inferred_relationship';
  confidence: number;
  evidenceIds: string[];
  validFrom: string;
  validUntil?: string;
  createdAt: string;
}

export interface MemoryRecord {
  id: string;
  orgId: string;
  layer: MemoryLayer;
  entityId?: string;
  restrictedRoomId?: string;
  title: string;
  content: string;
  tags: string[];
  sourceRef: string;
  immutableOriginal: boolean;
  supersededBy?: string;
  createdBy: string;
  createdAt: string;
}

export interface EvidenceRecord {
  id: string;
  orgId: string;
  entityId?: string;
  restrictedRoomId?: string;
  claim: string;
  classification: EvidenceClassification;
  sourceUrl?: string;
  documentRef: string;
  excerpt: string;
  sourceType:
    | 'live_web'
    | 'github_api'
    | 'hn_api'
    | 'uploaded_document'
    | 'financial_model'
    | 'email_update'
    | 'crm_record'
    | 'internal_eval'
    | 'user_input'
    | 'reference_case';
  sourceReliability: number;
  sectionRef?: string;
  extractionMethod: string;
  evidenceVersion: number;
  publishedAt?: string;
  retrievedAt: string;
  citedEvidenceIds: string[];
  contradictsEvidenceIds: string[];
  reviewStatus?: 'unreviewed' | 'verified' | 'disputed' | 'superseded';
  contentHash: string;
}

export interface EvidenceAuditReport {
  totalClaims: number;
  verifiedCount: number;
  staleIds: string[];
  circularCitationChains: string[][];
  duplicateGroups: Array<{ contentHash: string; ids: string[] }>;
  unsupportedIds: string[];
  contradictionPairs: Array<{ a: string; b: string }>;
}

export interface OutcomeRecord {
  id: string;
  orgId: string;
  runId?: string;
  entityId?: string;
  category: string;
  metricBasis: MetricBasis;
  recommendationAccepted?: boolean;
  reworkRequired: boolean;
  baselineMinutes?: number;
  actualMinutes?: number;
  expectedOutcome: string;
  actualOutcome: string;
  userCorrection?: string;
  suggestedImprovement?: string;
  recordedBy: string;
  createdAt: string;
}

export interface MonitorSchedule {
  id: string;
  orgId: string;
  sourceKey: string;
  label: string;
  targetUrl?: string;
  sourceType: 'webpage' | 'github_repo' | 'hn_query' | 'rss_feed' | 'regulatory_page' | 'api_endpoint';
  cadenceMinutes: number;
  cronExpression: string;
  enabled: boolean;
  lastRunAt?: string;
  lastStatus: 'idle' | 'ok' | 'degraded' | 'blocked_no_credentials' | 'blocked_waf' | 'error';
  lastHttpStatus?: number;
  lastError?: string;
  lastContentHash?: string;
  lastDeltaCount: number;
  seenFingerprints: string[];
  createdAt: string;
}

export interface MonitorSnapshot {
  id: string;
  monitorId: string;
  orgId: string;
  url: string;
  contentHash: string;
  httpStatus: number;
  title: string;
  extractedText: string;
  diffSummary: string;
  materialityScore: number;
  fetchedAt: string;
}

export interface IntegrationConnection {
  id: string;
  orgId: string;
  provider: string;
  displayName: string;
  category: 'crm' | 'data_room' | 'helpdesk' | 'calendar' | 'messaging' | 'research' | 'analytics';
  status: 'unconnected' | 'connected' | 'degraded' | 'auth_error';
  authType: 'api_key' | 'oauth2' | 'webhook' | 'manual_import';
  hasCredentials: boolean;
  keyVersion: string;
  fieldMapping: Record<string, string>;
  lastVerifiedAt?: string;
  lastSyncAt?: string;
  lastError?: string;
  syncHistory: Array<{
    timestamp: string;
    status: 'ok' | 'error';
    recordsSynced: number;
    message: string;
  }>;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  orgId: string;
  actorId: string;
  actorRole: OrgRole;
  action: string;
  resourceType: string;
  resourceId?: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  orgId: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  entityId?: string;
  runId?: string;
  readAt?: string;
  createdAt: string;
}

export interface ModelGatewayMetrics {
  totalCalls: number;
  cacheHits: number;
  fallbackCount: number;
  failureCount: number;
  avgLatencyMs: number;
  routes: Record<string, number>;
}

export interface DomainRecordRow<T = Record<string, unknown>> {
  id: string;
  orgId: string;
  recordType: string;
  entityKey: string;
  restrictedRoomId?: string;
  version: number;
  payload: T;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformState {
  schemaVersion: string;
  appSlug: string;
  organisations: Organisation[];
  users: PlatformUser[];
  memberships: OrgMembership[];
  sessions: AuthSession[];
  runs: AgentRunRecord[];
  entities: EntityNode[];
  edges: EntityEdge[];
  memories: MemoryRecord[];
  evidence: EvidenceRecord[];
  outcomes: OutcomeRecord[];
  monitors: MonitorSchedule[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  domainData: Record<string, Record<string, unknown>>;
  gatewayMetrics: ModelGatewayMetrics;
}

export interface PlatformAppConfig {
  appSlug: string;
  appName: string;
  defaultOrgId: string;
  defaultOrgSlug: string;
  defaultOrgName: string;
  defaultAdminEmail: string;
  defaultAdminName: string;
  defaultPartnerEmail: string;
  defaultPartnerName: string;
  defaultAnalystEmail: string;
  defaultAnalystName: string;
  agents: AgentCapabilityDef[];
  buildSeedState: (orgId: string, adminUserId: string) => {
    entities: EntityNode[];
    edges: EntityEdge[];
    memories: MemoryRecord[];
    evidence: EvidenceRecord[];
    runs: AgentRunRecord[];
    outcomes: OutcomeRecord[];
    monitors: MonitorSchedule[];
    notifications: NotificationItem[];
    domainData: Record<string, unknown>;
  };
}
