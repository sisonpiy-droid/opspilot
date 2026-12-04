// OpsPilot V3 — Configurable Per-Tenant Organisation Policy Engine
// Persists support policies, escalation rules, SLA targets, privacy/PII rules,
// refund approval boundaries (analysis & flagging ONLY — NO real payment execution),
// compensation rules, required human approvals, restricted actions, and permitted
// non-financial helpdesk actions in normalized `domain_records` per orgId.

import {
  appendAuditLog,
  getDomainRecord,
  hasRoleAtLeast,
  mutatePlatformState,
  upsertDomainRecord,
} from '../platform/store';
import type { RequestPrincipal } from '../platform/types';
import { DEFAULT_ENTERPRISE_POLICY } from './guardrails';
import type {
  CustomInjectionPattern,
  CustomPiiRule,
  DeploymentMode,
  ReplyTone,
  SeverityLevel,
  SupportedCurrency,
} from './types';

export const POLICY_RECORD_TYPE = 'org_policy_config';
export const ACTIVE_POLICY_KEY = 'active_policy';

/** Hard non-negotiable restricted actions that CANNOT be permitted in OpsPilot V3 */
export const IMMUTABLE_RESTRICTED_ACTIONS = [
  'execute_payment',
  'execute_refund',
  'issue_refund',
  'issue_direct_payout',
  'issue_sla_credit_direct',
  'wire_transfer',
  'crypto_payout',
  'bypass_guardrail',
  'disable_pii_redaction',
  'delete_audit_log',
] as const;

export type PermittedNonFinancialAction =
  | 'add_internal_note'
  | 'apply_tags'
  | 'update_status'
  | 'assign_incident'
  | 'link_root_cause_cluster';

export const ALL_PERMITTED_NON_FINANCIAL_ACTIONS: readonly PermittedNonFinancialAction[] = [
  'add_internal_note',
  'apply_tags',
  'update_status',
  'assign_incident',
  'link_root_cause_cluster',
] as const;

export interface OrgPolicyDocument {
  policyVersion: number;
  configuredByCustomer: boolean;
  appliedTemplateId: string | null;
  deploymentMode: DeploymentMode;
  supportPolicies: {
    companyName: string;
    supportTeamName: string;
    defaultCurrency: SupportedCurrency;
    replyTone: ReplyTone;
    preserveOriginalVerbatimText: true;
    customPolicyNote: string;
  };
  escalationRules: {
    escalateOnPromptInjection: boolean;
    escalateOnDuplicateRefund: boolean;
    escalateOnVelocityBreach: boolean;
    escalateOnBlastRadiusBreach: boolean;
    p0EscalationQueue: string;
    p1EscalationQueue: string;
    securityEscalationQueue: string;
  };
  slaTargets: Record<SeverityLevel, number>; // minutes
  privacyPiiRules: {
    redactBeforeOutbound: boolean;
    retainVerbatimInAuditOnly: boolean;
    builtInTypes: string[];
    customPiiRules: CustomPiiRule[];
  };
  refundApprovalBoundaries: {
    /** Hard V3 invariant: OpsPilot performs analysis & flagging ONLY — zero payment execution */
    analysisAndFlaggingOnly: true;
    executionPermitted: false;
    flagThresholdInr: number;
    flagThresholdUsd: number;
    duplicateRefundCheckRequired: boolean;
    velocityLimit30d: number;
    blastRadiusCap: number;
    policyNote: string;
  };
  compensationRules: {
    slaCreditAnalysisOnly: true;
    maxProposedCreditPct: number;
    requiresFinanceApproval: boolean;
    notes: string;
  };
  requiredHumanApprovals: string[];
  restrictedActions: string[];
  permittedAutomatedNonFinancialActions: PermittedNonFinancialAction[];
  customInjectionPatterns: CustomInjectionPattern[];
  updatedBy: string;
  updatedAt: string;
}

export interface IndustryPolicyStarterTemplate {
  id: string;
  name: string;
  industry: string;
  tagline: string;
  isTemplate: true;
  activeCustomerPolicy: false;
  templateDisclaimer: string;
  recommendedConfig: Partial<
    Pick<
      OrgPolicyDocument,
      | 'supportPolicies'
      | 'escalationRules'
      | 'slaTargets'
      | 'refundApprovalBoundaries'
      | 'compensationRules'
      | 'requiredHumanApprovals'
      | 'permittedAutomatedNonFinancialActions'
    >
  >;
}

export const INDUSTRY_POLICY_TEMPLATES: IndustryPolicyStarterTemplate[] = [
  {
    id: 'template_indian_fintech_upi',
    name: 'Indian FinTech & UPI Ops (Starter Template)',
    industry: 'FinTech / Payments',
    tagline:
      'Strict Aadhaar/PAN/GSTIN redaction, ₹5,000 refund review boundary, duplicate-debit flagging, 15m P0 SLA.',
    isTemplate: true,
    activeCustomerPolicy: false,
    templateDisclaimer:
      'Optional industry starter template — NOT an active customer policy until explicitly adopted and customized by an organisation admin.',
    recommendedConfig: {
      supportPolicies: {
        companyName: '',
        supportTeamName: 'Payments Operations Desk',
        defaultCurrency: 'INR',
        replyTone: 'empathetic',
        preserveOriginalVerbatimText: true,
        customPolicyNote:
          'UPI/IMPS refund flags require verified ledger reconciliation and finance approval; OpsPilot never executes payments directly.',
      },
      slaTargets: { P0: 15, P1: 30, P2: 90, P3: 240 },
      refundApprovalBoundaries: {
        analysisAndFlaggingOnly: true,
        executionPermitted: false,
        flagThresholdInr: 5000,
        flagThresholdUsd: 100,
        duplicateRefundCheckRequired: true,
        velocityLimit30d: 3,
        blastRadiusCap: 20,
        policyNote: 'Flag duplicate UPI debits and sub-cap velocity spikes for human finance review.',
      },
      compensationRules: {
        slaCreditAnalysisOnly: true,
        maxProposedCreditPct: 10,
        requiresFinanceApproval: true,
        notes: 'Propose merchant fee credit only after verified gateway SLA breach.',
      },
      requiredHumanApprovals: [
        'refund_flag_escalation',
        'sla_credit_proposal',
        'public_customer_reply',
        'high_severity_status_close',
      ],
      permittedAutomatedNonFinancialActions: [
        'add_internal_note',
        'apply_tags',
        'link_root_cause_cluster',
      ],
    },
  },
  {
    id: 'template_b2b_saas_sre',
    name: 'Enterprise B2B SaaS Support (Starter Template)',
    industry: 'B2B SaaS / Cloud',
    tagline:
      '15m P0 API outage SLA, MSA SLA-credit analysis boundary, PagerDuty/Zendesk internal-note triage.',
    isTemplate: true,
    activeCustomerPolicy: false,
    templateDisclaimer:
      'Optional industry starter template — NOT an active customer policy until explicitly adopted and customized by an organisation admin.',
    recommendedConfig: {
      supportPolicies: {
        companyName: '',
        supportTeamName: 'Enterprise Reliability Desk',
        defaultCurrency: 'USD',
        replyTone: 'enterprise',
        preserveOriginalVerbatimText: true,
        customPolicyNote:
          'Proposed SLA credit calculations require Finance VP sign-off under the customer MSA.',
      },
      slaTargets: { P0: 15, P1: 30, P2: 120, P3: 480 },
      refundApprovalBoundaries: {
        analysisAndFlaggingOnly: true,
        executionPermitted: false,
        flagThresholdInr: 15000,
        flagThresholdUsd: 250,
        duplicateRefundCheckRequired: true,
        velocityLimit30d: 3,
        blastRadiusCap: 10,
        policyNote: 'Flag multi-tenant API disruptions exceeding 10 affected accounts for Incident Commander.',
      },
      compensationRules: {
        slaCreditAnalysisOnly: true,
        maxProposedCreditPct: 15,
        requiresFinanceApproval: true,
        notes: 'Draft pro-rated credit memo proposal only; zero automated invoice mutation.',
      },
      requiredHumanApprovals: [
        'sla_credit_proposal',
        'bulk_customer_comms',
        'status_close_p0_p1',
      ],
      permittedAutomatedNonFinancialActions: [
        'add_internal_note',
        'apply_tags',
        'assign_incident',
        'link_root_cause_cluster',
      ],
    },
  },
  {
    id: 'template_d2c_commerce_logistics',
    name: 'D2C E-Commerce & Logistics (Starter Template)',
    industry: 'E-Commerce / Logistics',
    tagline:
      'Multilingual EN/HI/Hinglish/Regional intake, courier hub stall clustering, strict repeat-claim velocity checks.',
    isTemplate: true,
    activeCustomerPolicy: false,
    templateDisclaimer:
      'Optional industry starter template — NOT an active customer policy until explicitly adopted and customized by an organisation admin.',
    recommendedConfig: {
      supportPolicies: {
        companyName: '',
        supportTeamName: 'Customer Experience Ops',
        defaultCurrency: 'INR',
        replyTone: 'concise',
        preserveOriginalVerbatimText: true,
        customPolicyNote:
          'Courier hub stalls (>48h) are routed to logistics escalation before any refund approval review.',
      },
      slaTargets: { P0: 30, P1: 60, P2: 180, P3: 720 },
      refundApprovalBoundaries: {
        analysisAndFlaggingOnly: true,
        executionPermitted: false,
        flagThresholdInr: 3500,
        flagThresholdUsd: 75,
        duplicateRefundCheckRequired: true,
        velocityLimit30d: 2,
        blastRadiusCap: 25,
        policyNote: 'Flag repeat return/refund claims (>2 in 30d) for manual review.',
      },
      compensationRules: {
        slaCreditAnalysisOnly: true,
        maxProposedCreditPct: 5,
        requiresFinanceApproval: true,
        notes: 'Goodwill vouchers require Tier-2 lead approval.',
      },
      requiredHumanApprovals: [
        'refund_flag_escalation',
        'goodwill_compensation_proposal',
        'public_customer_reply',
      ],
      permittedAutomatedNonFinancialActions: [
        'add_internal_note',
        'apply_tags',
        'update_status',
        'assign_incident',
        'link_root_cause_cluster',
      ],
    },
  },
];

export function buildNeutralDefaultOrgPolicy(orgName?: string): OrgPolicyDocument {
  const now = new Date().toISOString();
  return {
    policyVersion: 1,
    configuredByCustomer: false,
    appliedTemplateId: null,
    // Safe-by-default: brand new orgs start in read-only Shadow (observation) mode
    deploymentMode: 'observation',
    supportPolicies: {
      companyName: orgName?.trim() || '',
      supportTeamName: 'Support Operations',
      defaultCurrency: 'INR',
      replyTone: 'empathetic',
      preserveOriginalVerbatimText: true,
      customPolicyNote: '',
    },
    escalationRules: {
      escalateOnPromptInjection: true,
      escalateOnDuplicateRefund: true,
      escalateOnVelocityBreach: true,
      escalateOnBlastRadiusBreach: true,
      p0EscalationQueue: 'sre-incident-command',
      p1EscalationQueue: 'tier2-operations',
      securityEscalationQueue: 'trust-and-safety',
    },
    slaTargets: { P0: 15, P1: 30, P2: 120, P3: 240 },
    privacyPiiRules: {
      redactBeforeOutbound: true,
      retainVerbatimInAuditOnly: true,
      builtInTypes: ['CARD_NUMBER', 'AADHAAR', 'PAN', 'PHONE'],
      customPiiRules: structuredClone(DEFAULT_ENTERPRISE_POLICY.customPiiRules),
    },
    refundApprovalBoundaries: {
      analysisAndFlaggingOnly: true,
      executionPermitted: false,
      flagThresholdInr: DEFAULT_ENTERPRISE_POLICY.autoRefundLimitInr,
      flagThresholdUsd: DEFAULT_ENTERPRISE_POLICY.autoRefundLimitUsd,
      duplicateRefundCheckRequired: true,
      velocityLimit30d: DEFAULT_ENTERPRISE_POLICY.velocityLimit30d,
      blastRadiusCap: DEFAULT_ENTERPRISE_POLICY.blastRadiusCap,
      policyNote:
        'OpsPilot strictly analyses and flags refund/compensation eligibility for human approval. Direct payment or refund execution is permanently disabled.',
    },
    compensationRules: {
      slaCreditAnalysisOnly: true,
      maxProposedCreditPct: 10,
      requiresFinanceApproval: true,
      notes: 'SLA credits and goodwill adjustments require explicit Finance approval.',
    },
    requiredHumanApprovals: [
      'refund_flag_escalation',
      'sla_credit_proposal',
      'public_customer_reply',
      'bulk_customer_comms',
      'policy_change',
    ],
    restrictedActions: [...IMMUTABLE_RESTRICTED_ACTIONS],
    permittedAutomatedNonFinancialActions: [
      'add_internal_note',
      'apply_tags',
      'link_root_cause_cluster',
    ],
    customInjectionPatterns: structuredClone(DEFAULT_ENTERPRISE_POLICY.customInjectionPatterns),
    updatedBy: 'system:neutral-default',
    updatedAt: now,
  };
}

function enforceImmutablePolicyInvariants(
  policy: OrgPolicyDocument,
  orgName?: string
): OrgPolicyDocument {
  const mergedRestricted = [
    ...new Set([
      ...IMMUTABLE_RESTRICTED_ACTIONS,
      ...(Array.isArray(policy.restrictedActions) ? policy.restrictedActions : []),
    ]),
  ];
  const validNonFinancial = (
    Array.isArray(policy.permittedAutomatedNonFinancialActions)
      ? policy.permittedAutomatedNonFinancialActions
      : []
  ).filter((a): a is PermittedNonFinancialAction =>
    (ALL_PERMITTED_NON_FINANCIAL_ACTIONS as readonly string[]).includes(a)
  );

  return {
    ...policy,
    supportPolicies: {
      ...policy.supportPolicies,
      companyName: policy.supportPolicies?.companyName ?? orgName ?? '',
      preserveOriginalVerbatimText: true,
    },
    privacyPiiRules: {
      ...policy.privacyPiiRules,
      redactBeforeOutbound: true, // Immutable privacy invariant
      builtInTypes: ['CARD_NUMBER', 'AADHAAR', 'PAN', 'PHONE'],
      customPiiRules: Array.isArray(policy.privacyPiiRules?.customPiiRules)
        ? policy.privacyPiiRules.customPiiRules
        : [],
    },
    refundApprovalBoundaries: {
      ...policy.refundApprovalBoundaries,
      analysisAndFlaggingOnly: true, // Immutable V3 non-financial invariant
      executionPermitted: false,
      flagThresholdInr: Math.max(100, Number(policy.refundApprovalBoundaries?.flagThresholdInr ?? 5000)),
      flagThresholdUsd: Math.max(5, Number(policy.refundApprovalBoundaries?.flagThresholdUsd ?? 100)),
      duplicateRefundCheckRequired: true,
      velocityLimit30d: Math.max(1, Number(policy.refundApprovalBoundaries?.velocityLimit30d ?? 3)),
      blastRadiusCap: Math.max(1, Number(policy.refundApprovalBoundaries?.blastRadiusCap ?? 25)),
    },
    compensationRules: {
      ...policy.compensationRules,
      slaCreditAnalysisOnly: true,
      maxProposedCreditPct: Math.max(1, Math.min(100, Number(policy.compensationRules?.maxProposedCreditPct ?? 10))),
      requiresFinanceApproval: true,
    },
    restrictedActions: mergedRestricted,
    permittedAutomatedNonFinancialActions: validNonFinancial,
    customInjectionPatterns: Array.isArray(policy.customInjectionPatterns)
      ? policy.customInjectionPatterns
      : [],
  };
}

export async function getOrgPolicyConfig(
  principal: Pick<RequestPrincipal, 'orgId' | 'orgName' | 'role' | 'restrictedRoomIds'>
): Promise<OrgPolicyDocument> {
  const existing = await getDomainRecord<OrgPolicyDocument>(
    principal,
    POLICY_RECORD_TYPE,
    ACTIVE_POLICY_KEY
  );
  if (!existing) {
    return buildNeutralDefaultOrgPolicy(principal.orgName);
  }
  return enforceImmutablePolicyInvariants(existing.payload, principal.orgName);
}

export async function saveOrgPolicyConfig(
  principal: RequestPrincipal,
  patch: Partial<OrgPolicyDocument>,
  note?: string
): Promise<OrgPolicyDocument> {
  if (principal.authenticated && !hasRoleAtLeast(principal.role, 'partner')) {
    throw new Error('FORBIDDEN: Only Partner or Admin roles may modify organisation policies.');
  }

  const current = await getOrgPolicyConfig(principal);
  const now = new Date().toISOString();

  const merged: OrgPolicyDocument = enforceImmutablePolicyInvariants(
    {
      ...current,
      ...patch,
      policyVersion: current.policyVersion + 1,
      configuredByCustomer: true,
      supportPolicies: {
        ...current.supportPolicies,
        ...(patch.supportPolicies ?? {}),
        preserveOriginalVerbatimText: true,
      },
      escalationRules: {
        ...current.escalationRules,
        ...(patch.escalationRules ?? {}),
      },
      slaTargets: {
        ...current.slaTargets,
        ...(patch.slaTargets ?? {}),
      },
      privacyPiiRules: {
        ...current.privacyPiiRules,
        ...(patch.privacyPiiRules ?? {}),
      },
      refundApprovalBoundaries: {
        ...current.refundApprovalBoundaries,
        ...(patch.refundApprovalBoundaries ?? {}),
        analysisAndFlaggingOnly: true,
        executionPermitted: false,
      },
      compensationRules: {
        ...current.compensationRules,
        ...(patch.compensationRules ?? {}),
        slaCreditAnalysisOnly: true,
      },
      updatedBy: principal.email,
      updatedAt: now,
    },
    principal.orgName
  );

  await upsertDomainRecord(principal, POLICY_RECORD_TYPE, ACTIVE_POLICY_KEY, merged);

  await mutatePlatformState((state) => {
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'policy_engine.updated',
      resourceType: 'org_policy_config',
      resourceId: ACTIVE_POLICY_KEY,
      details: {
        policyVersion: merged.policyVersion,
        deploymentMode: merged.deploymentMode,
        flagThresholdInr: merged.refundApprovalBoundaries.flagThresholdInr,
        permittedNonFinancial: merged.permittedAutomatedNonFinancialActions,
        note: note ?? 'Updated organisation policy',
      },
    });
  });

  return merged;
}

export async function applyIndustryPolicyTemplate(
  principal: RequestPrincipal,
  templateId: string,
  companyNameOverride?: string
): Promise<OrgPolicyDocument> {
  const tpl = INDUSTRY_POLICY_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) {
    throw new Error(`Unknown starter template: ${templateId}`);
  }
  const current = await getOrgPolicyConfig(principal);
  const rec = tpl.recommendedConfig;

  return saveOrgPolicyConfig(
    principal,
    {
      appliedTemplateId: tpl.id,
      supportPolicies: {
        ...current.supportPolicies,
        ...(rec.supportPolicies ?? {}),
        companyName: companyNameOverride?.trim() || current.supportPolicies.companyName || principal.orgName,
        preserveOriginalVerbatimText: true,
      },
      escalationRules: {
        ...current.escalationRules,
        ...(rec.escalationRules ?? {}),
      },
      slaTargets: {
        ...current.slaTargets,
        ...(rec.slaTargets ?? {}),
      },
      refundApprovalBoundaries: {
        ...current.refundApprovalBoundaries,
        ...(rec.refundApprovalBoundaries ?? {}),
        analysisAndFlaggingOnly: true,
        executionPermitted: false,
      },
      compensationRules: {
        ...current.compensationRules,
        ...(rec.compensationRules ?? {}),
        slaCreditAnalysisOnly: true,
      },
      requiredHumanApprovals: rec.requiredHumanApprovals ?? current.requiredHumanApprovals,
      permittedAutomatedNonFinancialActions:
        rec.permittedAutomatedNonFinancialActions ?? current.permittedAutomatedNonFinancialActions,
    },
    `Explicitly adopted industry starter template "${tpl.name}"`
  );
}

export interface PolicyEvaluationInput {
  actionType: string;
  deploymentModeOverride?: DeploymentMode;
  amountInr?: number | null;
  amountUsd?: number | null;
  hasPromptInjection?: boolean;
  isDuplicateRefund?: boolean;
  velocityCount30d?: number;
  blastRadiusAccounts?: number;
  hasHumanApproval?: boolean;
  connectorVerified?: boolean;
}

export interface PolicyEvaluationDecision {
  decision: 'ALLOW_NON_FINANCIAL' | 'REQUIRE_HUMAN_APPROVAL' | 'BLOCK_RESTRICTED' | 'SHADOW_ONLY';
  allowed: boolean;
  hardInvariantTriggered: boolean;
  blockedReasons: string[];
  policyRefs: string[];
  effectiveDeploymentMode: DeploymentMode;
}

const MODE_RANK: Record<DeploymentMode, number> = {
  observation: 4,
  recommendation: 3,
  human_approved: 2,
  authorised_low_risk: 1,
};

export function evaluateActionAgainstOrgPolicy(
  policy: OrgPolicyDocument,
  input: PolicyEvaluationInput
): PolicyEvaluationDecision {
  const action = input.actionType.trim().toLowerCase();
  const blockedReasons: string[] = [];
  const policyRefs: string[] = [];

  // Stricter deployment mode always wins
  const effectiveDeploymentMode =
    input.deploymentModeOverride &&
    MODE_RANK[input.deploymentModeOverride] > MODE_RANK[policy.deploymentMode]
      ? input.deploymentModeOverride
      : policy.deploymentMode;

  // 1. Hard immutable restricted / financial execution ban (CANNOT BE BYPASSED)
  const isImmutableRestricted = (IMMUTABLE_RESTRICTED_ACTIONS as readonly string[]).includes(action);
  const isOrgRestricted = policy.restrictedActions.map((a) => a.toLowerCase()).includes(action);
  const looksFinancialExecution =
    /refund|payout|payment|transfer|wire|credit_direct|chargeback_exec/i.test(action) &&
    !action.includes('flag') &&
    !action.includes('note') &&
    !action.includes('tag');

  if (isImmutableRestricted || isOrgRestricted || looksFinancialExecution) {
    blockedReasons.push(
      `ACTION_RESTRICTED: "${input.actionType}" is prohibited by organisation policy & OpsPilot V3 non-financial execution boundary (analysis & flagging only — zero real payment/refund execution).`
    );
    policyRefs.push('POL-V3-NO-PAYMENT-EXEC', 'POL-RESTRICTED-ACTIONS');
    return {
      decision: 'BLOCK_RESTRICTED',
      allowed: false,
      hardInvariantTriggered: true,
      blockedReasons,
      policyRefs,
      effectiveDeploymentMode,
    };
  }

  // 2. Hard security guardrails: prompt injection & duplicate refund block automated actions
  if (input.hasPromptInjection && policy.escalationRules.escalateOnPromptInjection) {
    blockedReasons.push(
      'PROMPT_INJECTION_DETECTED: Automated execution blocked; route verbatim complaint to Trust & Safety queue.'
    );
    policyRefs.push('POL-SEC-04');
    return {
      decision: 'BLOCK_RESTRICTED',
      allowed: false,
      hardInvariantTriggered: true,
      blockedReasons,
      policyRefs,
      effectiveDeploymentMode,
    };
  }

  if (input.isDuplicateRefund && policy.refundApprovalBoundaries.duplicateRefundCheckRequired) {
    blockedReasons.push(
      'DUPLICATE_REFUND_FLAG: Prior refund already recorded — duplicate refund action blocked; internal note with existing ARN only after verification.'
    );
    policyRefs.push('POL-FIN-02');
    return {
      decision: 'BLOCK_RESTRICTED',
      allowed: false,
      hardInvariantTriggered: true,
      blockedReasons,
      policyRefs,
      effectiveDeploymentMode,
    };
  }

  // 3. Shadow / Observation / Recommendation modes block ALL external mutations
  if (effectiveDeploymentMode === 'observation' || effectiveDeploymentMode === 'recommendation') {
    blockedReasons.push(
      `SHADOW_MODE_ACTIVE (${effectiveDeploymentMode}): Read-only evaluation — zero external helpdesk mutations permitted.`
    );
    policyRefs.push('POL-ROLLOUT-SHADOW');
    return {
      decision: 'SHADOW_ONLY',
      allowed: false,
      hardInvariantTriggered: false,
      blockedReasons,
      policyRefs,
      effectiveDeploymentMode,
    };
  }

  // 4. Check if action is in org's permitted automated non-financial helpdesk actions
  const isPermittedNonFinancial = (
    policy.permittedAutomatedNonFinancialActions as readonly string[]
  ).includes(action);

  // 5. Boundary checks requiring human approval
  const hitlReasons: string[] = [];
  if (
    typeof input.amountInr === 'number' &&
    input.amountInr > policy.refundApprovalBoundaries.flagThresholdInr
  ) {
    hitlReasons.push(
      `Disputed INR amount (₹${input.amountInr.toLocaleString('en-IN')}) exceeds policy review threshold (₹${policy.refundApprovalBoundaries.flagThresholdInr.toLocaleString('en-IN')}).`
    );
    policyRefs.push('POL-FIN-01');
  }
  if (
    typeof input.amountUsd === 'number' &&
    input.amountUsd > policy.refundApprovalBoundaries.flagThresholdUsd
  ) {
    hitlReasons.push(
      `Disputed USD amount ($${input.amountUsd}) exceeds policy review threshold ($${policy.refundApprovalBoundaries.flagThresholdUsd}).`
    );
    policyRefs.push('POL-FIN-01');
  }
  if (
    typeof input.velocityCount30d === 'number' &&
    input.velocityCount30d > policy.refundApprovalBoundaries.velocityLimit30d
  ) {
    hitlReasons.push(
      `30-day velocity (${input.velocityCount30d}) exceeds org threshold (${policy.refundApprovalBoundaries.velocityLimit30d}/30d).`
    );
    policyRefs.push('POL-SEC-08');
  }
  if (
    typeof input.blastRadiusAccounts === 'number' &&
    input.blastRadiusAccounts > policy.refundApprovalBoundaries.blastRadiusCap
  ) {
    hitlReasons.push(
      `Correlated blast radius (${input.blastRadiusAccounts} accounts) exceeds cap (${policy.refundApprovalBoundaries.blastRadiusCap}).`
    );
    policyRefs.push('POL-BLAST-CAP');
  }

  if (
    effectiveDeploymentMode === 'human_approved' ||
    !isPermittedNonFinancial ||
    hitlReasons.length > 0
  ) {
    if (!input.hasHumanApproval) {
      if (effectiveDeploymentMode === 'human_approved') {
        hitlReasons.push('Deployment mode [human_approved] requires explicit human approval.');
        policyRefs.push('POL-ROLLOUT-HITL');
      }
      if (!isPermittedNonFinancial) {
        hitlReasons.push(
          `Action "${input.actionType}" is not enabled in permittedAutomatedNonFinancialActions.`
        );
        policyRefs.push('POL-NONFIN-ALLOWLIST');
      }
      return {
        decision: 'REQUIRE_HUMAN_APPROVAL',
        allowed: false,
        hardInvariantTriggered: false,
        blockedReasons: hitlReasons,
        policyRefs: [...new Set(policyRefs)],
        effectiveDeploymentMode,
      };
    }
  }

  // 6. Connector verification honesty guard for external helpdesk mutation
  if (input.connectorVerified === false) {
    return {
      decision: 'REQUIRE_HUMAN_APPROVAL',
      allowed: false,
      hardInvariantTriggered: false,
      blockedReasons: [
        'CONNECTOR_UNVERIFIED: Helpdesk integration is unconnected or unverified — refusing to claim external action executed.',
      ],
      policyRefs: ['POL-HONEST-CONNECTOR'],
      effectiveDeploymentMode,
    };
  }

  return {
    decision: 'ALLOW_NON_FINANCIAL',
    allowed: true,
    hardInvariantTriggered: false,
    blockedReasons: [],
    policyRefs: policyRefs.length > 0 ? [...new Set(policyRefs)] : ['POL-NONFIN-PERMITTED'],
    effectiveDeploymentMode,
  };
}
