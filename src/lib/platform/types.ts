// Project Ascension — Shared Autonomous Platform Types
// Strictly tenant-isolated, permission-aware, evidence-grounded.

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
  | 'model_inference'
  | 'assumption'
  | 'estimate'
  | 'forecast'
  | 'unknown';

export type EvidenceFreshness = 'fresh' | 'aging' | 'stale';

export type MetricBasis = 'measured' | 'user_reported' | 'estimated' | 'hypothetical';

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
  expiresAt: string;
  createdAt: string;
}

export interface RequestPrincipal {
  authenticated: boolean;
  authMode: 'session-cookie' | 'workspace-guest';
  userId: string;
  email: string;
  displayName: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: OrgRole;
  restrictedRoomIds: string[];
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

export interface WorkflowStepRecord {
  stepId: string;
  agentId: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'awaiting_approval';
  iteration: number;
  startedAt: string;
  completedAt?: string;
  durationMs: number;
  summary: string;
  evidenceIds: string[];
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
  tokensEstimated: number;
  costEstimatedUsd: number;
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
  sourceType: 'live_web' | 'github_api' | 'hn_api' | 'uploaded_document' | 'financial_model' | 'email_update' | 'crm_record' | 'internal_eval' | 'user_input';
  sourceReliability: number; // 0-100
  sectionRef?: string;
  extractionMethod: string;
  evidenceVersion: number;
  publishedAt?: string;
  retrievedAt: string;
  citedEvidenceIds: string[];
  contradictsEvidenceIds: string[];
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
  cadenceMinutes: number;
  enabled: boolean;
  lastRunAt?: string;
  lastStatus: 'idle' | 'ok' | 'degraded' | 'blocked_no_credentials';
  lastDeltaCount: number;
  seenFingerprints: string[];
  createdAt: string;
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
  domainData: Record<string, Record<string, unknown>>; // orgId -> app-specific durable domain store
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
