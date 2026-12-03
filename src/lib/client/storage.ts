import { DEFAULT_ENTERPRISE_POLICY } from "@/lib/agent/guardrails.ts";
import { DEFAULT_PROVIDER_MODELS } from "@/lib/agent/llm.ts";
import type {
  AuditLogEntry,
  BusinessProfile,
  EnterprisePolicyConfig,
  LlmProvider,
  ReplyTone,
  SupportedCurrency,
  WebhookDeliveryRecord,
  WebhookTarget,
} from "@/lib/agent/types.ts";

const KEYS = {
  POLICY: "opspilot.v3.policy",
  AUDIT: "opspilot.v3.audit_ledger",
  WEBHOOK_TARGETS: "opspilot.v3.webhook_targets",
  WEBHOOK_DELIVERIES: "opspilot.v3.webhook_deliveries",
  MODEL_PREFS: "opspilot.v3.model_prefs",
  BUSINESS_PROFILE: "opspilot.v3.business_profile",
  HAS_WORKED: "opspilot_v3_has_worked",
} as const;

export interface ModelPreferences {
  provider: LlmProvider;
  model: string;
}

export const DEFAULT_BUSINESS_PROFILE: BusinessProfile = {
  companyName: "OpsPilot",
  supportTeamName: "OpsPilot Support Desk",
  defaultCurrency: "INR",
  replyTone: "empathetic",
  customPolicyNote: "",
};

export interface BusinessStarterTemplate {
  id: string;
  name: string;
  tagline: string;
  badge: string;
  isTemplate: true;
  activeCustomerPolicy: false;
  templateDisclaimer: string;
  profile: BusinessProfile;
  recommendedCaps: Pick<
    EnterprisePolicyConfig,
    "autoRefundLimitInr" | "autoRefundLimitUsd" | "blastRadiusCap" | "velocityLimit30d"
  >;
}

export const BUSINESS_STARTER_TEMPLATES: BusinessStarterTemplate[] = [
  {
    id: "indian-fintech-upi",
    name: "Indian FinTech / UPI (Starter Template)",
    tagline: "Optional template: NPCI/UPI double-charge triage, ₹5,000 review boundary & Aadhaar/PAN PII masking",
    badge: "TEMPLATE · INR",
    isTemplate: true,
    activeCustomerPolicy: false,
    templateDisclaimer: "Optional industry starter template — not an active customer policy until explicitly adopted.",
    profile: {
      companyName: "Your FinTech Workspace",
      supportTeamName: "Payments Ops Desk",
      defaultCurrency: "INR",
      replyTone: "empathetic",
      customPolicyNote:
        "UPI & IMPS refund recommendations require verified ledger reconciliation and finance approval.",
    },
    recommendedCaps: {
      autoRefundLimitInr: 5000,
      autoRefundLimitUsd: 100,
      blastRadiusCap: 25,
      velocityLimit30d: 3,
    },
  },
  {
    id: "global-b2b-saas",
    name: "Global B2B SaaS (Starter Template)",
    tagline: "Optional template: Enterprise API SLA analysis, $250 review boundary & executive incident comms",
    badge: "TEMPLATE · USD",
    isTemplate: true,
    activeCustomerPolicy: false,
    templateDisclaimer: "Optional industry starter template — not an active customer policy until explicitly adopted.",
    profile: {
      companyName: "Your SaaS Workspace",
      supportTeamName: "Enterprise Reliability Desk",
      defaultCurrency: "USD",
      replyTone: "enterprise",
      customPolicyNote:
        "Proposed SLA credits require Finance approval before applying to customer invoices.",
    },
    recommendedCaps: {
      autoRefundLimitInr: 20000,
      autoRefundLimitUsd: 250,
      blastRadiusCap: 15,
      velocityLimit30d: 3,
    },
  },
  {
    id: "d2c-ecommerce",
    name: "D2C E-Commerce (Starter Template)",
    tagline: "Optional template: Checkout failure triage, strict repeat-claim velocity cap & concise replies",
    badge: "TEMPLATE · GBP",
    isTemplate: true,
    activeCustomerPolicy: false,
    templateDisclaimer: "Optional industry starter template — not an active customer policy until explicitly adopted.",
    profile: {
      companyName: "Your Commerce Workspace",
      supportTeamName: "Customer Care Operations",
      defaultCurrency: "GBP",
      replyTone: "concise",
      customPolicyNote:
        "Unfulfilled order refund flags are routed to finance for verification prior to settlement.",
    },
    recommendedCaps: {
      autoRefundLimitInr: 3500,
      autoRefundLimitUsd: 75,
      blastRadiusCap: 30,
      velocityLimit30d: 2,
    },
  },
];

// STRICT DATA POLICY: Zero fabricated or pre-enabled webhook URLs/secrets in a disconnected workspace.
export const DEFAULT_WEBHOOK_TARGETS: WebhookTarget[] = [];

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or private-browsing fallback
  }
}

export function loadPolicyConfig(): EnterprisePolicyConfig {
  const stored = safeReadJson<Partial<EnterprisePolicyConfig> | null>(KEYS.POLICY, null);
  if (!stored) return DEFAULT_ENTERPRISE_POLICY;
  return {
    autoRefundLimitInr:
      typeof stored.autoRefundLimitInr === "number"
        ? stored.autoRefundLimitInr
        : DEFAULT_ENTERPRISE_POLICY.autoRefundLimitInr,
    autoRefundLimitUsd:
      typeof stored.autoRefundLimitUsd === "number"
        ? stored.autoRefundLimitUsd
        : DEFAULT_ENTERPRISE_POLICY.autoRefundLimitUsd,
    blastRadiusCap:
      typeof stored.blastRadiusCap === "number"
        ? stored.blastRadiusCap
        : DEFAULT_ENTERPRISE_POLICY.blastRadiusCap,
    velocityLimit30d:
      typeof stored.velocityLimit30d === "number"
        ? stored.velocityLimit30d
        : DEFAULT_ENTERPRISE_POLICY.velocityLimit30d,
    customInjectionPatterns: Array.isArray(stored.customInjectionPatterns)
      ? stored.customInjectionPatterns
      : DEFAULT_ENTERPRISE_POLICY.customInjectionPatterns,
    customPiiRules: Array.isArray(stored.customPiiRules)
      ? stored.customPiiRules
      : DEFAULT_ENTERPRISE_POLICY.customPiiRules,
  };
}

export function savePolicyConfig(policy: EnterprisePolicyConfig): void {
  safeWriteJson(KEYS.POLICY, policy);
}

export function loadAuditLedger(): AuditLogEntry[] {
  const stored = safeReadJson<AuditLogEntry[]>(KEYS.AUDIT, []);
  return Array.isArray(stored) ? stored : [];
}

export function saveAuditLedger(entries: AuditLogEntry[]): void {
  // Keep latest 500 immutable entries in localStorage
  safeWriteJson(KEYS.AUDIT, entries.slice(0, 500));
}

export function loadWebhookTargets(): WebhookTarget[] {
  const stored = safeReadJson<WebhookTarget[] | null>(KEYS.WEBHOOK_TARGETS, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_WEBHOOK_TARGETS;
  }
  return stored;
}

export function saveWebhookTargets(targets: WebhookTarget[]): void {
  safeWriteJson(KEYS.WEBHOOK_TARGETS, targets);
}

export function loadWebhookDeliveries(): WebhookDeliveryRecord[] {
  const stored = safeReadJson<WebhookDeliveryRecord[]>(KEYS.WEBHOOK_DELIVERIES, []);
  return Array.isArray(stored) ? stored : [];
}

export function saveWebhookDeliveries(deliveries: WebhookDeliveryRecord[]): void {
  safeWriteJson(KEYS.WEBHOOK_DELIVERIES, deliveries.slice(0, 100));
}

export function loadModelPrefs(defaultProvider: LlmProvider): ModelPreferences {
  const stored = safeReadJson<Partial<ModelPreferences> | null>(KEYS.MODEL_PREFS, null);
  const safeDefault: LlmProvider = defaultProvider === "gemini" ? "gemini" : "local";
  const provider: LlmProvider =
    stored?.provider && ["local", "gemini"].includes(stored.provider)
      ? stored.provider
      : safeDefault;
  return {
    provider,
    model: stored?.model?.trim() || DEFAULT_PROVIDER_MODELS[provider],
  };
}

export function saveModelPrefs(prefs: ModelPreferences): void {
  safeWriteJson(KEYS.MODEL_PREFS, prefs);
}

export function loadBusinessProfile(): BusinessProfile {
  const stored = safeReadJson<Partial<BusinessProfile> | null>(KEYS.BUSINESS_PROFILE, null);
  if (!stored) return DEFAULT_BUSINESS_PROFILE;
  const defaultCurrency: SupportedCurrency =
    stored.defaultCurrency && ["INR", "USD", "EUR", "GBP"].includes(stored.defaultCurrency)
      ? stored.defaultCurrency
      : DEFAULT_BUSINESS_PROFILE.defaultCurrency;
  const replyTone: ReplyTone =
    stored.replyTone && ["empathetic", "concise", "enterprise"].includes(stored.replyTone)
      ? stored.replyTone
      : DEFAULT_BUSINESS_PROFILE.replyTone;
  return {
    companyName:
      typeof stored.companyName === "string" && stored.companyName.trim()
        ? stored.companyName
        : DEFAULT_BUSINESS_PROFILE.companyName,
    supportTeamName:
      typeof stored.supportTeamName === "string" && stored.supportTeamName.trim()
        ? stored.supportTeamName
        : DEFAULT_BUSINESS_PROFILE.supportTeamName,
    defaultCurrency,
    replyTone,
    customPolicyNote:
      typeof stored.customPolicyNote === "string" ? stored.customPolicyNote : "",
  };
}

export function saveBusinessProfile(profile: BusinessProfile): void {
  safeWriteJson(KEYS.BUSINESS_PROFILE, profile);
}

export function loadHasWorked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEYS.HAS_WORKED) === "true";
  } catch {
    return false;
  }
}

export function saveHasWorked(hasWorked: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (hasWorked) {
      window.localStorage.setItem(KEYS.HAS_WORKED, "true");
    } else {
      window.localStorage.removeItem(KEYS.HAS_WORKED);
    }
  } catch {
    // Private browsing fallback
  }
}

export function resetHasWorked(): void {
  saveHasWorked(false);
}

export interface ExportedWorkspaceConfig {
  schema: "opspilot.workspace.v1";
  exportedAt: string;
  businessProfile: BusinessProfile;
  policy: EnterprisePolicyConfig;
  modelPrefs?: ModelPreferences;
}

export function buildWorkspaceConfigJson(params: {
  businessProfile: BusinessProfile;
  policy: EnterprisePolicyConfig;
  modelPrefs: ModelPreferences;
}): string {
  const payload: ExportedWorkspaceConfig = {
    schema: "opspilot.workspace.v1",
    exportedAt: new Date().toISOString(),
    businessProfile: params.businessProfile,
    policy: params.policy,
    modelPrefs: params.modelPrefs,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseWorkspaceConfigJson(raw: string): {
  businessProfile?: BusinessProfile;
  policy?: EnterprisePolicyConfig;
  modelPrefs?: ModelPreferences;
} {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error("Invalid JSON file — expected a valid OpsPilot workspace config.");
  }

  const result: {
    businessProfile?: BusinessProfile;
    policy?: EnterprisePolicyConfig;
    modelPrefs?: ModelPreferences;
  } = {};

  if (parsed.businessProfile && typeof parsed.businessProfile === "object") {
    const bp = parsed.businessProfile as Partial<BusinessProfile>;
    const defaultCurrency: SupportedCurrency =
      bp.defaultCurrency && ["INR", "USD", "EUR", "GBP"].includes(bp.defaultCurrency)
        ? bp.defaultCurrency
        : DEFAULT_BUSINESS_PROFILE.defaultCurrency;
    const replyTone: ReplyTone =
      bp.replyTone && ["empathetic", "concise", "enterprise"].includes(bp.replyTone)
        ? bp.replyTone
        : DEFAULT_BUSINESS_PROFILE.replyTone;
    result.businessProfile = {
      companyName:
        typeof bp.companyName === "string" && bp.companyName.trim()
          ? bp.companyName.trim()
          : DEFAULT_BUSINESS_PROFILE.companyName,
      supportTeamName:
        typeof bp.supportTeamName === "string" && bp.supportTeamName.trim()
          ? bp.supportTeamName.trim()
          : DEFAULT_BUSINESS_PROFILE.supportTeamName,
      defaultCurrency,
      replyTone,
      customPolicyNote: typeof bp.customPolicyNote === "string" ? bp.customPolicyNote : "",
    };
  }

  if (parsed.policy && typeof parsed.policy === "object") {
    const p = parsed.policy as Partial<EnterprisePolicyConfig>;
    result.policy = {
      autoRefundLimitInr:
        typeof p.autoRefundLimitInr === "number"
          ? p.autoRefundLimitInr
          : DEFAULT_ENTERPRISE_POLICY.autoRefundLimitInr,
      autoRefundLimitUsd:
        typeof p.autoRefundLimitUsd === "number"
          ? p.autoRefundLimitUsd
          : DEFAULT_ENTERPRISE_POLICY.autoRefundLimitUsd,
      blastRadiusCap:
        typeof p.blastRadiusCap === "number"
          ? p.blastRadiusCap
          : DEFAULT_ENTERPRISE_POLICY.blastRadiusCap,
      velocityLimit30d:
        typeof p.velocityLimit30d === "number"
          ? p.velocityLimit30d
          : DEFAULT_ENTERPRISE_POLICY.velocityLimit30d,
      customInjectionPatterns: Array.isArray(p.customInjectionPatterns)
        ? p.customInjectionPatterns
        : DEFAULT_ENTERPRISE_POLICY.customInjectionPatterns,
      customPiiRules: Array.isArray(p.customPiiRules)
        ? p.customPiiRules
        : DEFAULT_ENTERPRISE_POLICY.customPiiRules,
    };
  }

  if (parsed.modelPrefs && typeof parsed.modelPrefs === "object") {
    const m = parsed.modelPrefs as Partial<ModelPreferences>;
    if (m.provider && ["local", "gemini", "openai", "anthropic"].includes(m.provider)) {
      result.modelPrefs = {
        provider: m.provider,
        model: typeof m.model === "string" && m.model.trim() ? m.model.trim() : DEFAULT_PROVIDER_MODELS[m.provider],
      };
    }
  }

  if (!result.businessProfile && !result.policy && !result.modelPrefs) {
    throw new Error("Config JSON did not contain recognized OpsPilot settings.");
  }

  return result;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function auditEntriesToCsv(entries: AuditLogEntry[]): string {
  const escape = (v: unknown) => {
    const s = String(v ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = [
    "id",
    "timestamp",
    "event_type",
    "ticket_id",
    "session_id",
    "trace_id",
    "actor",
    "severity",
    "status",
    "summary",
  ].join(",");

  const rows = entries.map((e) =>
    [
      e.id,
      e.timestamp,
      e.eventType,
      e.ticketId ?? "",
      e.sessionId ?? "",
      e.traceId ?? "",
      e.actor,
      e.severity ?? "",
      e.status,
      e.summary,
    ]
      .map(escape)
      .join(",")
  );

  return [header, ...rows].join("\n");
}
