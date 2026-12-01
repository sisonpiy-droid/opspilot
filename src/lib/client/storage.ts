import { DEFAULT_ENTERPRISE_POLICY } from "@/lib/agent/guardrails.ts";
import { DEFAULT_PROVIDER_MODELS } from "@/lib/agent/llm.ts";
import type {
  AuditLogEntry,
  EnterprisePolicyConfig,
  LlmProvider,
  WebhookDeliveryRecord,
  WebhookTarget,
} from "@/lib/agent/types.ts";

const KEYS = {
  POLICY: "opspilot.v3.policy",
  AUDIT: "opspilot.v3.audit_ledger",
  WEBHOOK_TARGETS: "opspilot.v3.webhook_targets",
  WEBHOOK_DELIVERIES: "opspilot.v3.webhook_deliveries",
  MODEL_PREFS: "opspilot.v3.model_prefs",
} as const;

export interface ModelPreferences {
  provider: LlmProvider;
  model: string;
}

export const DEFAULT_WEBHOOK_TARGETS: WebhookTarget[] = [
  {
    id: "wh_slack_sev",
    name: "Slack #sev-incidents",
    provider: "slack",
    url: "https://hooks.slack.com/services/T00000000/B00000000/OpsPilotEnterpriseDemo",
    secret: "whsec_opspilot_slack_v3",
    enabled: true,
    triggerOn: ["P0_P1", "HITL_GATE", "SECURITY_BLOCK"],
  },
  {
    id: "wh_pagerduty_oncall",
    name: "PagerDuty Payments On-Call",
    provider: "pagerduty",
    url: "https://events.pagerduty.com/v2/enqueue",
    secret: "whsec_opspilot_pd_v3",
    enabled: true,
    triggerOn: ["P0_P1"],
  },
  {
    id: "wh_linear_ops",
    name: "Linear OPS Team Triage",
    provider: "linear",
    url: "https://api.linear.app/graphql",
    secret: "whsec_opspilot_linear_v3",
    enabled: false,
    triggerOn: ["POSTMORTEM"],
  },
];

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
  const provider =
    stored?.provider && ["local", "gemini", "openai", "anthropic"].includes(stored.provider)
      ? stored.provider
      : defaultProvider;
  return {
    provider,
    model: stored?.model?.trim() || DEFAULT_PROVIDER_MODELS[provider],
  };
}

export function saveModelPrefs(prefs: ModelPreferences): void {
  safeWriteJson(KEYS.MODEL_PREFS, prefs);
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
