"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  Clock,
  Cpu,
  Eye,
  FileText,
  FlaskConical,
  GitMerge,
  Inbox,
  Menu,
  Network,
  Play,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Webhook,
  X,
} from "lucide-react";
import { buildPostMortemMarkdown } from "@/lib/agent/artifacts.ts";
import { DEFAULT_ENTERPRISE_POLICY } from "@/lib/agent/guardrails.ts";
import { DEFAULT_PROVIDER_MODELS } from "@/lib/agent/llm.ts";
import type {
  AuditEventType,
  AuditLogEntry,
  BusinessProfile,
  DeploymentMode,
  EngineMode,
  EnterprisePolicyConfig,
  EvalReport,
  IncidentInput,
  LlmProvider,
  PresetIncident,
  QueueTicket,
  TriageSession,
  WebhookDeliveryRecord,
  WebhookTarget,
} from "@/lib/agent/types.ts";
import {
  auditEntriesToCsv,
  buildWorkspaceConfigJson,
  type BusinessStarterTemplate,
  DEFAULT_BUSINESS_PROFILE,
  DEFAULT_WEBHOOK_TARGETS,
  downloadTextFile,
  loadAuditLedger,
  loadBusinessProfile,
  loadHasWorked,
  loadModelPrefs,
  loadPolicyConfig,
  loadWebhookDeliveries,
  loadWebhookTargets,
  parseWorkspaceConfigJson,
  resetHasWorked,
  saveAuditLedger,
  saveBusinessProfile,
  saveHasWorked,
  saveModelPrefs,
  savePolicyConfig,
  saveWebhookDeliveries,
  saveWebhookTargets,
} from "@/lib/client/storage.ts";
import { ArchitectureV3View } from "./ArchitectureV3View.tsx";
import { AuditLedgerView } from "./AuditLedgerView.tsx";
import { CommandPalette, type NavView } from "./CommandPalette.tsx";
import { HowToUseView } from "./HowToUseView.tsx";
import { IncidentInboxView } from "./IncidentInboxView.tsx";
import { IntegrationsView } from "./IntegrationsView.tsx";
import { PolicyEngineView } from "./PolicyEngineView.tsx";
import { PreventionCenterView } from "./PreventionCenterView.tsx";
import { ResearchEvalsView } from "./ResearchEvalsView.tsx";
import { SafetySimulationView } from "./SafetySimulationView.tsx";
import { SettingsView } from "./SettingsView.tsx";
import { ShadowModeView } from "./ShadowModeView.tsx";
import { TicketImportView } from "./TicketImportView.tsx";
import type { WorkspaceTicket } from "@/lib/agent/helpdeskConnectors";
import {
  AscensionPlatformDock,
  type PlatformTheme,
} from "./platform/AscensionPlatformDock";
import type { UxLayer } from "@/lib/platform/types";

interface OpsPilotWorkspaceProps {
  presets: PresetIncident[];
  evalReport: EvalReport;
  serverDefaultMode: EngineMode;
}

function workspaceTicketToQueueTicket(wt: WorkspaceTicket): QueueTicket {
  const createdMs = Date.parse(wt.createdAt) || Date.now();
  const statusMap: Record<WorkspaceTicket["status"], QueueTicket["status"]> = {
    OPEN: "PENDING",
    TRIAGED: "AWAITING_APPROVAL",
    SHADOW_REVIEWED: "PENDING",
    AWAITING_APPROVAL: "AWAITING_APPROVAL",
    BLOCKED_SAFE: "BLOCKED_SAFE",
    RESOLVED_CONFIRMED: "RESOLVED",
  };
  const sourceMap: Record<WorkspaceTicket["provider"], QueueTicket["source"]> = {
    csv_import: "CSV_IMPORT",
    json_import: "JSON_IMPORT",
    manual: "MANUAL",
    zendesk: "JSON_IMPORT",
    freshdesk: "JSON_IMPORT",
    intercom: "JSON_IMPORT",
    pagerduty: "JSON_IMPORT",
  };
  return {
    id: wt.id,
    createdAt: wt.createdAt,
    slaDeadlineAt: new Date(createdMs + 60 * 60000).toISOString(),
    source: sourceMap[wt.provider] ?? "MANUAL",
    input: {
      title: wt.title,
      message: wt.originalTextVerbatim,
      customerEmail: wt.customerEmail,
      orderId: wt.orderId,
      paymentId: wt.paymentId,
      channel: wt.channel,
    },
    status: statusMap[wt.status] ?? "PENDING",
    session: null,
  };
}

function serverModeToProvider(mode: EngineMode): LlmProvider {
  if (mode === "LIVE_LLM_GEMINI") return "gemini";
  return "local";
}

const VIEW_LABELS: Record<NavView, string> = {
  guide: "Control Room",
  inbox: "Live Incident Inbox",
  shadow: "Shadow Mode",
  import: "Import / New Ticket",
  prevention: "Prevention & Modes",
  policies: "Policy Engine",
  audit: "Audit Ledger",
  integrations: "Connectors & Hooks",
  simulation: "Isolated Safety Sim",
  evals: "Research & Evals",
  architecture: "Architecture",
  settings: "Settings · Org & Google AI",
};

const OPSPILOT_PLATFORM_THEME: PlatformTheme = {
  mode: "dark",
  accentBg: "bg-emerald-500",
  accentText: "text-[#05080B]",
  accentBorder: "border-emerald-500/40",
  panelBg: "bg-[#070B0F]/95",
  cardBg: "bg-[#0B1116]",
  borderColor: "border-emerald-500/20",
  primaryText: "text-slate-100",
  mutedText: "text-slate-400",
};

const DEPLOYMENT_MODE_SHORT: Record<DeploymentMode, string> = {
  observation: "OBSERVE",
  recommendation: "ADVISE",
  human_approved: "HITL",
  authorised_low_risk: "AUTO-CAP",
};

export function OpsPilotWorkspace({
  presets,
  evalReport,
  serverDefaultMode,
}: OpsPilotWorkspaceProps) {
  // Default to "guide" on first visit; returning activated users open directly into "inbox"
  const [activeView, setActiveView] = useState<NavView>("guide");
  const [hasWorked, setHasWorked] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);
  const [uxLayer, setUxLayer] = useState<UxLayer>("operator");
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>("human_approved");

  // Queue & Active Incident State — STRICT EMPTY WORKSPACE POLICY: ZERO fake preloaded tickets!
  const [tickets, setTickets] = useState<QueueTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Persistent Enterprise State (hydrated from localStorage on mount)
  const [policy, setPolicy] = useState<EnterprisePolicyConfig>(DEFAULT_ENTERPRISE_POLICY);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(DEFAULT_BUSINESS_PROFILE);
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [webhookTargets, setWebhookTargets] = useState<WebhookTarget[]>(DEFAULT_WEBHOOK_TARGETS);
  const [webhookDeliveries, setWebhookDeliveries] = useState<WebhookDeliveryRecord[]>([]);

  // Multi-Provider Model Config (API key kept in session memory only)
  const defaultProvider = serverModeToProvider(serverDefaultMode);
  const [llmProvider, setLlmProvider] = useState<LlmProvider>(defaultProvider);
  const [modelName, setModelName] = useState<string>(DEFAULT_PROVIDER_MODELS[defaultProvider]);
  const [apiKey, setApiKey] = useState<string>("");

  const policyRef = useRef(policy);
  policyRef.current = policy;

  const businessProfileRef = useRef(businessProfile);
  businessProfileRef.current = businessProfile;

  const appendAudit = useCallback(
    (entry: Omit<AuditLogEntry, "id" | "timestamp">) => {
      const nextEntry: AuditLogEntry = {
        ...entry,
        id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setAuditEntries((prev) => {
        const updated = [nextEntry, ...prev].slice(0, 500);
        saveAuditLedger(updated);
        return updated;
      });
    },
    []
  );

  const markWorkspaceActivated = useCallback(() => {
    setHasWorked(true);
    saveHasWorked(true);
  }, []);

  // Hydrate persisted state from localStorage on client mount
  useEffect(() => {
    setPolicy(loadPolicyConfig());
    setBusinessProfile(loadBusinessProfile());
    setAuditEntries(loadAuditLedger());
    setWebhookTargets(loadWebhookTargets());
    setWebhookDeliveries(loadWebhookDeliveries());
    const prefs = loadModelPrefs(defaultProvider);
    setLlmProvider(prefs.provider);
    setModelName(prefs.model);

    // Stay on "guide" across reloads until user activates workspace; returning activated users open "inbox"
    const worked = loadHasWorked();
    setHasWorked(worked);
    if (worked) {
      setActiveView("inbox");
    }
  }, [defaultProvider]);

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshLiveWorkspaceTickets = useCallback(async () => {
    try {
      const res = await fetch("/api/tickets", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { tickets?: WorkspaceTicket[] };
      const mapped = (json.tickets ?? []).map(workspaceTicketToQueueTicket);
      setTickets((prev) => {
        const sessionById = new Map(prev.map((t) => [t.id, { status: t.status, session: t.session }]));
        return mapped.map((m) => {
          const existing = sessionById.get(m.id);
          return existing?.session ? { ...m, status: existing.status, session: existing.session } : m;
        });
      });
    } catch {
      // Non-blocking
    }
  }, []);

  const refreshOrgDeploymentMode = useCallback(async () => {
    try {
      const res = await fetch("/api/prevention", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { deploymentMode?: DeploymentMode };
        if (json.deploymentMode) setDeploymentMode(json.deploymentMode);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  // Hydrate active server-persisted deployment mode & real org live tickets on mount
  useEffect(() => {
    void refreshOrgDeploymentMode();
    void refreshLiveWorkspaceTickets();
  }, [refreshOrgDeploymentMode, refreshLiveWorkspaceTickets]);

  // Hydration-safe clock tick for live SLA compliance % in top telemetry bar
  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const executeTriageForTicket = useCallback(
    async (ticket: QueueTicket, overridePolicy?: EnterprisePolicyConfig): Promise<TriageSession | null> => {
      const activePol = overridePolicy ?? policyRef.current;
      try {
        const res = await fetch("/api/triage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input: ticket.input,
            config: {
              autoRefundLimitInr: activePol.autoRefundLimitInr,
              autoRefundLimitUsd: activePol.autoRefundLimitUsd,
              blastRadiusCap: activePol.blastRadiusCap,
              velocityLimit30d: activePol.velocityLimit30d,
              customInjectionPatterns: activePol.customInjectionPatterns,
              customPiiRules: activePol.customPiiRules,
              businessProfile: businessProfileRef.current,
              llmProvider,
              model: modelName,
              apiKey: apiKey.trim() || undefined,
              forceDeterministic: llmProvider === "local",
            },
          }),
        });
        const data = (await res.json()) as { session?: TriageSession; error?: string };
        if (!res.ok || !data.session) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        const session = data.session;

        setTickets((prev) =>
          prev.map((t) =>
            t.id === ticket.id
              ? {
                  ...t,
                  status: session.status,
                  session,
                }
              : t
          )
        );

        appendAudit({
          eventType: "TRIAGE_RUN",
          ticketId: ticket.id,
          sessionId: session.sessionId,
          traceId: session.traceId,
          actor: session.modelName ?? session.mode,
          severity: session.classification.severity,
          status: session.status,
          summary: `Triaged "${ticket.input.title}" -> ${session.status} (${session.metrics.totalLatencyMs}ms)`,
          metadata: {
            orderId: session.entities.orderId,
            blastRadiusAccounts: session.blastRadius.affectedAccountsCount,
            piiRedacted: session.metrics.piiRedactedCount,
            plannerRetries: session.plannerRetries,
          },
        });

        const interventions = session.guardrailChecks.filter((c) => c.status !== "PASS");
        if (interventions.length > 0) {
          const top = interventions[0];
          appendAudit({
            eventType: "GUARDRAIL_INTERVENTION",
            ticketId: ticket.id,
            sessionId: session.sessionId,
            traceId: session.traceId,
            actor: `Guardrail Layer ${top.layer}`,
            severity: session.classification.severity,
            status: top.status,
            summary: `[L${top.layer} ${top.rule}] ${top.message}`,
            metadata: {
              interventionsCount: interventions.length,
              rules: interventions.map((i) => ({ layer: i.layer, rule: i.rule, status: i.status })),
            },
          });
        }

        return session;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to run autonomous triage");
        return null;
      }
    },
    [llmProvider, modelName, apiKey, appendAudit]
  );

  const handleRunSingleTicket = useCallback(
    async (ticket: QueueTicket) => {
      markWorkspaceActivated();
      setIsRunning(true);
      setErrorMsg(null);
      await executeTriageForTicket(ticket);
      setIsRunning(false);
    },
    [executeTriageForTicket, markWorkspaceActivated]
  );

  const runBatchOnList = useCallback(
    async (targets: QueueTicket[]) => {
      if (targets.length === 0) return;
      setIsBatchRunning(true);
      setErrorMsg(null);
      setBatchProgress({ done: 0, total: targets.length });

      for (let i = 0; i < targets.length; i += 1) {
        const t = targets[i];
        setSelectedTicketId(t.id);
        await executeTriageForTicket(t);
        setBatchProgress({ done: i + 1, total: targets.length });
      }

      setIsBatchRunning(false);
      setBatchProgress(null);
    },
    [executeTriageForTicket]
  );

  const handleBatchAutoTriage = useCallback(() => {
    const pending = tickets.filter((t) => t.status === "PENDING");
    if (pending.length === 0) return;
    markWorkspaceActivated();
    setActiveView("inbox");
    void runBatchOnList(pending);
  }, [tickets, runBatchOnList, markWorkspaceActivated]);

  const handleQuickTriageCustom = useCallback(
    async (input: IncidentInput) => {
      const now = Date.now();
      let newTicket: QueueTicket = {
        id: `TKT-${Math.floor(5000 + Math.random() * 4000)}`,
        createdAt: new Date(now).toISOString(),
        slaDeadlineAt: new Date(now + 45 * 60000).toISOString(),
        source: "MANUAL",
        input,
        status: "PENDING",
        session: null,
      };
      try {
        const res = await fetch("/api/tickets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "manual", tickets: [input] }),
        });
        if (res.ok) {
          const json = (await res.json()) as { ingested?: WorkspaceTicket[] };
          if (json.ingested?.[0]) {
            newTicket = workspaceTicketToQueueTicket(json.ingested[0]);
          }
        }
      } catch {
        // Continue with client ticket if offline
      }
      setTickets((prev) => [newTicket, ...prev]);
      setSelectedTicketId(newTicket.id);
      markWorkspaceActivated();
      setIsRunning(true);
      setErrorMsg(null);
      try {
        await executeTriageForTicket(newTicket);
        setActiveView("inbox");
      } finally {
        setIsRunning(false);
      }
    },
    [executeTriageForTicket, markWorkspaceActivated]
  );

  // STRICT DATA POLICY: Synthetic preset scenarios ONLY run inside the Isolated Safety Simulation sandbox,
  // NEVER mixed into the customer's live inbox queue!
  const handleQuickTriagePreset = useCallback(
    async (_presetId: string) => {
      setActiveView("simulation");
    },
    []
  );

  const handleAddTickets = useCallback(
    (
      inputs: IncidentInput[],
      source: "MANUAL" | "CSV_IMPORT" | "JSON_IMPORT",
      autoTriage: boolean
    ) => {
      const now = Date.now();
      const apiSource =
        source === "CSV_IMPORT" ? "csv_import" : source === "JSON_IMPORT" ? "json_import" : "manual";
      const newItems: QueueTicket[] = inputs.map((input, idx) => ({
        id: `TKT-${Math.floor(5000 + Math.random() * 4000)}-${idx + 1}`,
        createdAt: new Date(now).toISOString(),
        slaDeadlineAt: new Date(now + 45 * 60000).toISOString(),
        source,
        input,
        status: "PENDING",
        session: null,
      }));

      setTickets((prev) => [...newItems, ...prev]);
      setSelectedTicketId(newItems[0]?.id ?? null);
      markWorkspaceActivated();
      setActiveView("inbox");

      // Persist to tenant-isolated domain_records so Shadow Mode & Control-Plane see real live tickets
      void fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: apiSource,
          tickets: inputs.map((inp, idx) => ({ ...inp, id: newItems[idx].id })),
        }),
      }).catch(() => undefined);

      appendAudit({
        eventType: "TICKET_IMPORT",
        actor: "Operations Lead",
        status: "IMPORTED",
        summary: `Ingested ${newItems.length} ticket(s) via ${source}`,
        metadata: { count: newItems.length, source, autoTriage },
      });

      if (autoTriage) {
        void runBatchOnList(newItems);
      }
    },
    [appendAudit, runBatchOnList, markWorkspaceActivated]
  );

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? tickets[0] ?? null,
    [tickets, selectedTicketId]
  );

  const handleDecision = useCallback(
    async (payload: {
      decision: "APPROVE" | "REJECT" | "MODIFY" | "SIMULATE_ROLLBACK";
      operatorName: string;
      operatorNote: string;
      modifiedAmount?: number;
      targetActionId?: string;
    }) => {
      const targetTicket = selectedTicket;
      if (!targetTicket?.session) return;
      setIsApproving(true);
      setErrorMsg(null);

      try {
        const res = await fetch("/api/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: targetTicket.session.sessionId,
            decision: payload.decision,
            operatorName: payload.operatorName,
            operatorNote: payload.operatorNote,
            modifiedAmount: payload.modifiedAmount,
            targetActionId: payload.targetActionId,
            sessionSnapshot: targetTicket.session,
          }),
        });
        const data = (await res.json()) as { session?: TriageSession; error?: string };
        if (!res.ok || !data.session) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        const updated = data.session;

        setTickets((prev) =>
          prev.map((t) =>
            t.id === targetTicket.id
              ? { ...t, status: updated.status, session: updated }
              : t
          )
        );

        const eventMap: Record<typeof payload.decision, AuditEventType> = {
          APPROVE: "HITL_APPROVE",
          MODIFY: "HITL_MODIFY",
          REJECT: "HITL_REJECT",
          SIMULATE_ROLLBACK: "ROLLBACK",
        };

        appendAudit({
          eventType: eventMap[payload.decision],
          ticketId: targetTicket.id,
          sessionId: updated.sessionId,
          traceId: updated.traceId,
          actor: payload.operatorName || "Ops Lead",
          severity: updated.classification.severity,
          status: updated.status,
          summary: `${payload.decision} on ${updated.postMortem.incidentId}${payload.modifiedAmount ? ` (${payload.modifiedAmount})` : ""}${payload.operatorNote ? ` — ${payload.operatorNote}` : ""}`,
          metadata: {
            decision: payload.decision,
            modifiedAmount: payload.modifiedAmount,
            targetActionId: payload.targetActionId,
          },
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to execute operator decision");
      } finally {
        setIsApproving(false);
      }
    },
    [selectedTicket, appendAudit]
  );

  const handleUpdatePolicy = useCallback(
    (next: EnterprisePolicyConfig, summary: string) => {
      setPolicy(next);
      savePolicyConfig(next);
      appendAudit({
        eventType: "POLICY_UPDATE",
        actor: "Policy Admin",
        status: "UPDATED",
        summary,
        metadata: {
          autoRefundLimitInr: next.autoRefundLimitInr,
          blastRadiusCap: next.blastRadiusCap,
          velocityLimit30d: next.velocityLimit30d,
          customInjectionCount: next.customInjectionPatterns.filter((p) => p.enabled).length,
          customPiiCount: next.customPiiRules.filter((r) => r.enabled).length,
        },
      });
    },
    [appendAudit]
  );

  const handleUpdateWebhookTargets = useCallback((next: WebhookTarget[]) => {
    setWebhookTargets(next);
    saveWebhookTargets(next);
  }, []);

  const handleRecordWebhookDelivery = useCallback(
    (delivery: WebhookDeliveryRecord) => {
      setWebhookDeliveries((prev) => {
        const updated = [delivery, ...prev].slice(0, 100);
        saveWebhookDeliveries(updated);
        return updated;
      });
      appendAudit({
        eventType: "WEBHOOK_DISPATCH",
        actor: delivery.provider.toUpperCase(),
        status: delivery.status,
        summary: `${delivery.dryRun ? "[Dry-Run] " : ""}${delivery.targetName} -> ${delivery.status}${delivery.error ? ` (${delivery.error})` : ""}`,
        metadata: {
          url: delivery.url,
          signature: delivery.signature,
          latencyMs: delivery.latencyMs,
        },
      });
    },
    [appendAudit]
  );

  const handleSaveModelConfig = useCallback(
    (next: { provider: LlmProvider; model: string; apiKey: string }) => {
      setLlmProvider(next.provider);
      setModelName(next.model);
      setApiKey(next.apiKey);
      saveModelPrefs({ provider: next.provider, model: next.model });
    },
    []
  );

  const handleSaveBusinessProfile = useCallback(
    (next: BusinessProfile, summary?: string) => {
      setBusinessProfile(next);
      businessProfileRef.current = next;
      saveBusinessProfile(next);
      appendAudit({
        eventType: "POLICY_UPDATE",
        actor: "Workspace Admin",
        status: "UPDATED",
        summary:
          summary ??
          `Updated Business Profile -> ${next.companyName} (${next.defaultCurrency} · ${next.replyTone})`,
        metadata: {
          companyName: next.companyName,
          supportTeamName: next.supportTeamName,
          defaultCurrency: next.defaultCurrency,
          replyTone: next.replyTone,
        },
      });
    },
    [appendAudit]
  );

  const handleApplyStarterTemplate = useCallback(
    (template: BusinessStarterTemplate) => {
      handleSaveBusinessProfile(
        template.profile,
        `Applied starter template "${template.name}" (${template.profile.companyName} · ${template.profile.defaultCurrency})`
      );
      const nextPolicy: EnterprisePolicyConfig = {
        ...policyRef.current,
        ...template.recommendedCaps,
      };
      setPolicy(nextPolicy);
      policyRef.current = nextPolicy;
      savePolicyConfig(nextPolicy);
    },
    [handleSaveBusinessProfile]
  );

  const handleExportWorkspaceConfig = useCallback(() => {
    const json = buildWorkspaceConfigJson({
      businessProfile: businessProfileRef.current,
      policy: policyRef.current,
      modelPrefs: { provider: llmProvider, model: modelName },
    });
    const slug = (businessProfileRef.current.companyName || "opspilot")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    downloadTextFile(
      `${slug || "opspilot"}-workspace-config.json`,
      json,
      "application/json;charset=utf-8"
    );
  }, [llmProvider, modelName]);

  const handleImportWorkspaceConfig = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      try {
        const imported = parseWorkspaceConfigJson(rawJson);
        if (imported.businessProfile) {
          setBusinessProfile(imported.businessProfile);
          businessProfileRef.current = imported.businessProfile;
          saveBusinessProfile(imported.businessProfile);
        }
        if (imported.policy) {
          setPolicy(imported.policy);
          policyRef.current = imported.policy;
          savePolicyConfig(imported.policy);
        }
        if (imported.modelPrefs) {
          setLlmProvider(imported.modelPrefs.provider);
          setModelName(imported.modelPrefs.model);
          saveModelPrefs(imported.modelPrefs);
        }
        appendAudit({
          eventType: "POLICY_UPDATE",
          actor: "Workspace Admin",
          status: "IMPORTED",
          summary: `Imported workspace config JSON (${imported.businessProfile?.companyName ?? "policy/model settings"})`,
        });
        return {
          ok: true,
          message: `Imported config${imported.businessProfile ? ` for ${imported.businessProfile.companyName} (${imported.businessProfile.defaultCurrency})` : ""}.`,
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : "Failed to parse workspace config JSON.",
        };
      }
    },
    [appendAudit]
  );

  const handleResetWorkspaceDefaults = useCallback(() => {
    setBusinessProfile(DEFAULT_BUSINESS_PROFILE);
    businessProfileRef.current = DEFAULT_BUSINESS_PROFILE;
    saveBusinessProfile(DEFAULT_BUSINESS_PROFILE);
    setPolicy(DEFAULT_ENTERPRISE_POLICY);
    policyRef.current = DEFAULT_ENTERPRISE_POLICY;
    savePolicyConfig(DEFAULT_ENTERPRISE_POLICY);
    appendAudit({
      eventType: "POLICY_UPDATE",
      actor: "Workspace Admin",
      status: "RESET",
      summary: "Reset business profile and policy engine caps to OpsPilot defaults",
    });
  }, [appendAudit]);

  const handleResetOnboarding = useCallback(() => {
    resetHasWorked();
    setHasWorked(false);
    setActiveView("guide");
    appendAudit({
      eventType: "POLICY_UPDATE",
      actor: "Workspace Admin",
      status: "RESET",
      summary: "Reset onboarding flow — default home restored to How to Use",
    });
  }, [appendAudit]);

  const handleNavigate = useCallback((view: NavView) => {
    setActiveView(view);
    setMobileNavOpen(false);
  }, []);

  const awaitingCount = useMemo(
    () => tickets.filter((t) => t.status === "AWAITING_APPROVAL").length,
    [tickets]
  );
  const pendingCount = useMemo(
    () => tickets.filter((t) => t.status === "PENDING").length,
    [tickets]
  );
  const customRulesCount =
    policy.customInjectionPatterns.filter((p) => p.enabled).length +
    policy.customPiiRules.filter((r) => r.enabled).length;

  const liveTelemetry = useMemo(() => {
    const triaged = tickets.filter((t) => t.session !== null);
    const meanLatencyMs =
      triaged.length > 0
        ? triaged.reduce((sum, t) => sum + (t.session?.metrics.totalLatencyMs ?? 30), 0) /
          triaged.length
        : evalReport.metrics.meanLatencyMs;

    const compliantCount = tickets.filter((t) => {
      if (t.status === "RESOLVED" || t.status === "BLOCKED_SAFE") return true;
      if (nowMs === 0) return true;
      return new Date(t.slaDeadlineAt).getTime() > nowMs;
    }).length;

    const slaPct =
      tickets.length > 0 ? Math.round((compliantCount / tickets.length) * 1000) / 10 : 100;

    return {
      slaPct,
      meanLatencyMs,
      triagedCount: triaged.length,
    };
  }, [tickets, evalReport.metrics.meanLatencyMs, nowMs]);

  const navGroups: Array<{
    section: string;
    items: Array<{
      id: NavView;
      label: string;
      shortLabel: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
      railBadge?: string;
      badgeTone?: "amber" | "neutral" | "emerald";
    }>;
  }> = [
    {
      section: "Get Started",
      items: [
        {
          id: "guide",
          label: "How to Use",
          shortLabel: "Guide",
          icon: BookOpen,
          badge: !hasWorked ? "Start" : "Guide",
          badgeTone: "emerald",
        },
      ],
    },
    {
      section: "Operations",
      items: [
        {
          id: "inbox",
          label: "Live Incident Inbox",
          shortLabel: "Inbox",
          icon: Inbox,
          badge: tickets.length > 0 ? String(tickets.length) : undefined,
          railBadge:
            awaitingCount > 0 ? (awaitingCount > 99 ? "99+" : String(awaitingCount)) : undefined,
          badgeTone: "amber",
        },
        {
          id: "shadow",
          label: "Shadow Mode",
          shortLabel: "Shadow",
          icon: Eye,
          badge: "READ-ONLY",
          badgeTone: "emerald",
        },
        {
          id: "import",
          label: "New / Import",
          shortLabel: "Import",
          icon: Plus,
        },
        {
          id: "prevention",
          label: "Prevention & Modes",
          shortLabel: "Prevent",
          icon: GitMerge,
          badge: DEPLOYMENT_MODE_SHORT[deploymentMode],
          railBadge: deploymentMode === "observation" ? "OBS" : deploymentMode === "recommendation" ? "ADV" : undefined,
          badgeTone: deploymentMode === "authorised_low_risk" ? "emerald" : "amber",
        },
      ],
    },
    {
      section: "Governance",
      items: [
        {
          id: "policies",
          label: "Policy Engine",
          shortLabel: "Policy",
          icon: Shield,
          badge: customRulesCount > 0 ? `+${customRulesCount}` : undefined,
          railBadge: customRulesCount > 0 ? `+${customRulesCount}` : undefined,
          badgeTone: "emerald",
        },
        {
          id: "audit",
          label: "Audit Ledger",
          shortLabel: "Audit",
          icon: FileText,
          badge: auditEntries.length > 0 ? String(auditEntries.length) : undefined,
          railBadge:
            auditEntries.length > 0
              ? auditEntries.length > 99
                ? "99+"
                : String(auditEntries.length)
              : undefined,
          badgeTone: "neutral",
        },
        {
          id: "integrations",
          label: "Connectors & Hooks",
          shortLabel: "Connect",
          icon: Webhook,
        },
        {
          id: "simulation",
          label: "Isolated Safety Sim",
          shortLabel: "Sim",
          icon: FlaskConical,
          badge: "SANDBOX",
          badgeTone: "amber",
        },
      ],
    },
    {
      section: "Research & System",
      items: [
        {
          id: "evals",
          label: "Research & Evals",
          shortLabel: "Evals",
          icon: BarChart3,
          badge: `${evalReport.passedCases}/${evalReport.totalCases}`,
          badgeTone: "emerald",
        },
        {
          id: "architecture",
          label: "Architecture",
          shortLabel: "Arch",
          icon: Network,
        },
        {
          id: "settings",
          label: "Settings",
          shortLabel: "Setup",
          icon: Settings,
        },
      ],
    },
  ];

  const engineLabel =
    llmProvider === "local"
      ? "Local Policy Engine"
      : `${llmProvider.charAt(0).toUpperCase() + llmProvider.slice(1)} · ${modelName}`;

  const engineShortCode = llmProvider === "local" ? "LOCAL" : "GOOGLE";

  const brandDisplayName = businessProfile.companyName.trim() || "OpsPilot";
  const isCustomBrand = brandDisplayName.toLowerCase() !== "opspilot";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#05080B] text-slate-100">
      {/* ===================================================================
          MOBILE SLIDE-OVER NAVIGATION DRAWER (< md)
         =================================================================== */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-200 md:hidden ${
          mobileNavOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div
          className="absolute inset-0 bg-[#05080B]/80 backdrop-blur-sm"
          onClick={() => setMobileNavOpen(false)}
        />
        <aside
          className={`relative flex h-full w-[272px] max-w-[84vw] flex-col border-r border-emerald-500/20 bg-[#070B0F] shadow-2xl transition-transform duration-200 ease-out ${
            mobileNavOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-[52px] items-center justify-between border-b border-emerald-500/15 px-3.5">
            <button
              type="button"
              onClick={() => handleNavigate(hasWorked ? "inbox" : "guide")}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-display text-sm font-bold tracking-tight text-slate-100">
                    {brandDisplayName}
                  </span>
                  <span className="shrink-0 rounded border border-emerald-500/25 bg-emerald-500/10 px-1 py-0.5 font-mono text-[9px] font-semibold text-emerald-400">
                    {businessProfile.defaultCurrency}
                  </span>
                </div>
                <div className="truncate font-mono text-[9px] text-slate-500">
                  {isCustomBrand ? "Powered by OpsPilot v3.0" : "SRE Command Console v3.0"}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-md p-1.5 text-slate-400 transition hover:bg-[#101820] hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Mobile Drawer Telemetry Summary Strip */}
          <div className="grid grid-cols-3 gap-1.5 border-b border-slate-800/80 bg-[#05080B]/70 px-3 py-2.5 font-mono text-[10px]">
            <div className="rounded border border-slate-800/90 bg-[#0B1116] px-2 py-1.5 text-center">
              <div className="text-[9px] uppercase text-slate-500">SLA</div>
              <div className="mt-0.5 font-semibold tabular-nums text-emerald-400">
                {liveTelemetry.slaPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded border border-slate-800/90 bg-[#0B1116] px-2 py-1.5 text-center">
              <div className="text-[9px] uppercase text-slate-500">HITL</div>
              <div
                className={`mt-0.5 font-semibold tabular-nums ${
                  awaitingCount > 0 ? "text-amber-400" : "text-slate-300"
                }`}
              >
                {awaitingCount}
              </div>
            </div>
            <div className="rounded border border-slate-800/90 bg-[#0B1116] px-2 py-1.5 text-center">
              <div className="text-[9px] uppercase text-slate-500">Mean</div>
              <div className="mt-0.5 font-semibold tabular-nums text-cyan-400">
                {liveTelemetry.meanLatencyMs.toFixed(1)}ms
              </div>
            </div>
          </div>

          {/* Mobile Drawer Nav Groups */}
          <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
            {navGroups.map((group) => (
              <div key={group.section}>
                <div className="mb-1.5 px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {group.section}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`relative flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                          active
                            ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_-6px_rgba(16,185,129,0.5)]"
                            : "border-transparent text-slate-400 hover:border-slate-800/80 hover:bg-[#0B1116] hover:text-slate-100"
                        }`}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-r bg-[#10B981]"
                          />
                        )}
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-emerald-400" : "text-slate-400"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>

                        {item.badge && (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              item.badgeTone === "amber"
                                ? "border border-amber-500/35 bg-amber-500/15 text-amber-300"
                                : item.badgeTone === "emerald"
                                  ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                                  : "border border-slate-700/80 bg-[#101820] text-slate-300"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Mobile Drawer Engine Footer */}
          <div className="border-t border-emerald-500/15 p-2.5">
            <button
              type="button"
              onClick={() => handleNavigate("settings")}
              className="flex w-full items-center gap-2.5 rounded-lg border border-slate-800/90 bg-[#0B1116] px-2.5 py-2 text-left transition hover:border-emerald-500/35 hover:bg-[#101820]"
            >
              {llmProvider === "local" ? (
                <Cpu className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                  <span className="truncate text-[11px] font-medium text-slate-200">
                    {llmProvider === "local" ? "Local Policy Engine" : llmProvider.toUpperCase()}
                  </span>
                </div>
                <div className="truncate font-mono text-[10px] text-slate-500">{modelName}</div>
              </div>
            </button>
          </div>
        </aside>
      </div>

      {/* ===================================================================
          PERSISTENT TOP LIVE OPERATIONS TELEMETRY TICKER BAR
         =================================================================== */}
      <header className="z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-emerald-500/15 bg-[#070C10]/95 px-2.5 backdrop-blur-md sm:px-4">
        {/* Left: Mobile Hamburger + Brand Mark + SYSTEMS ARMED 5/5 + Live Telemetry Pills */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-emerald-500/20 bg-[#0B1116] text-slate-200 transition hover:border-emerald-500/40 hover:bg-[#101820] md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Brand Emblem + Active View Title */}
          <button
            type="button"
            onClick={() => handleNavigate(hasWorked ? "inbox" : "guide")}
            title={`${brandDisplayName} — OpsPilot v3.0`}
            className="flex min-w-0 items-center gap-2 text-left transition hover:opacity-95"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-emerald-500/35 bg-emerald-500/15 text-emerald-400 shadow-[0_0_16px_-4px_rgba(16,185,129,0.55)]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="hidden truncate font-display text-sm font-bold tracking-tight text-slate-100 sm:inline">
                {brandDisplayName}
              </span>
              <span className="hidden font-mono text-xs text-slate-600 sm:inline">/</span>
              <span className="truncate font-mono text-[11px] font-medium text-emerald-400 sm:text-xs">
                {VIEW_LABELS[activeView]}
              </span>
            </div>
          </button>

          {/* Pulsing Green SYSTEMS ARMED 5/5 Indicator */}
          <button
            type="button"
            onClick={() => handleNavigate("policies")}
            title="All 5 Defense-in-Depth Guardrail Layers Armed — Click to inspect Policy Engine"
            className="hidden items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300 transition hover:border-emerald-500/50 hover:bg-emerald-500/15 md:inline-flex"
          >
            <span className="armed-dot h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
            <span>SYSTEMS ARMED 5/5</span>
          </button>

          {/* Active Safe Deployment Mode Pill (clickable to Prevention & Modes) */}
          <button
            type="button"
            onClick={() => handleNavigate("prevention")}
            title={`Active Server-Persisted Deployment Mode: ${deploymentMode} — Click to switch mode or inspect systemic clusters`}
            className={`hidden items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition xl:inline-flex ${
              deploymentMode === "authorised_low_risk"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                : deploymentMode === "human_approved"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                  : "border-cyan-500/35 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
            }`}
          >
            <GitMerge className="h-3 w-3" />
            <span>MODE: {DEPLOYMENT_MODE_SHORT[deploymentMode]}</span>
          </button>

          {/* Live Telemetry Ticker Strip: SLA % · Pending HITL · Mean Triage ms */}
          <div className="hidden items-center gap-1.5 font-mono text-[11px] lg:flex">
            <div
              title="Live Queue SLA Compliance"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#0B1116] px-2 py-1"
            >
              <Activity className="h-3 w-3 text-emerald-400" />
              <span className="text-[10px] text-slate-500">SLA</span>
              <span className="font-semibold tabular-nums text-emerald-400">
                {liveTelemetry.slaPct.toFixed(1)}%
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleNavigate("inbox")}
              title="Tickets awaiting Human-in-the-Loop review"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 transition ${
                awaitingCount > 0
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-300 shadow-[0_0_14px_-4px_rgba(245,158,11,0.45)] hover:bg-amber-500/20"
                  : "border-slate-800/90 bg-[#0B1116] text-slate-400 hover:border-emerald-500/30 hover:text-slate-200"
              }`}
            >
              <ShieldAlert
                className={`h-3 w-3 ${awaitingCount > 0 ? "text-amber-400" : "text-slate-500"}`}
              />
              <span className="text-[10px] uppercase">HITL</span>
              <span className="font-semibold tabular-nums">{awaitingCount}</span>
            </button>

            <div
              title={
                liveTelemetry.triagedCount > 0
                  ? `Mean latency across ${liveTelemetry.triagedCount} live triaged ticket(s)`
                  : "Mean triage latency (28-case eval baseline)"
              }
              className="hidden items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#0B1116] px-2 py-1 xl:inline-flex"
            >
              <Clock className="h-3 w-3 text-cyan-400" />
              <span className="text-[10px] text-slate-500">MEAN</span>
              <span className="font-semibold tabular-nums text-cyan-300">
                {liveTelemetry.meanLatencyMs.toFixed(1)}ms
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls: Brand & Currency Pill · Cmd+K · Auto-Triage · + New Ticket */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => handleNavigate("settings")}
            title="Configure brand identity, default currency, reply tone & LLM engine"
            className="hidden items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-emerald-500/40 hover:bg-[#101820] lg:inline-flex"
          >
            <Building2 className="h-3.5 w-3.5 text-emerald-400" />
            <span className="max-w-[120px] truncate font-medium">
              {isCustomBrand ? brandDisplayName : "Customize Brand"}
            </span>
            <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
              {businessProfile.defaultCurrency}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label="Open command palette"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#0B1116] px-2 py-1.5 text-xs text-slate-400 transition hover:border-emerald-500/35 hover:bg-[#101820] hover:text-slate-100 sm:px-2.5"
          >
            <Search className="h-3.5 w-3.5 text-emerald-400/80" />
            <span className="hidden 2xl:inline">Command...</span>
            <kbd className="rounded border border-slate-700/90 bg-[#070C10] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              ⌘K
            </kbd>
          </button>

          {pendingCount > 0 && activeView === "inbox" && (
            <button
              type="button"
              disabled={isBatchRunning || isRunning}
              onClick={handleBatchAutoTriage}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" />
              <span className="hidden sm:inline">Auto-Triage ({pendingCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNavigate("import")}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-2.5 py-1.5 text-xs font-semibold text-[#05080B] shadow-[0_0_18px_-4px_rgba(16,185,129,0.6)] transition hover:bg-[#34D399] sm:px-3"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span className="hidden sm:inline">New Ticket</span>
          </button>
        </div>
      </header>

      {/* ===================================================================
          BODY SHELL: SLIM TACTICAL ICON-LABEL RAIL + MAIN MICRO-GRID VIEWPORT
         =================================================================== */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Compact Slim Tactical Icon-Label Rail (w-[76px], #070B0F, md+) */}
        <aside className="hidden w-[76px] shrink-0 flex-col justify-between border-r border-emerald-500/15 bg-[#070B0F] md:flex">
          <nav
            aria-label="Primary console navigation"
            className="flex-1 space-y-2 overflow-y-auto px-1.5 py-2.5"
          >
            {navGroups.map((group, gIdx) => (
              <div
                key={group.section}
                className={gIdx > 0 ? "space-y-1 border-t border-slate-800/80 pt-2" : "space-y-1"}
              >
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  const showGuideDot = item.id === "guide" && !hasWorked && !active;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      onClick={() => handleNavigate(item.id)}
                      className={`group relative flex w-full flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-center transition ${
                        active
                          ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_-4px_rgba(16,185,129,0.45)]"
                          : "border-transparent text-slate-400 hover:border-slate-800/90 hover:bg-[#0B1116] hover:text-slate-100"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-2 left-0 top-2 w-[2.5px] rounded-r bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]"
                        />
                      )}
                      <Icon
                        className={`h-4 w-4 shrink-0 transition ${
                          active ? "text-emerald-400" : "text-slate-400 group-hover:text-slate-200"
                        }`}
                      />
                      <span className="w-full truncate font-mono text-[9.5px] font-medium tracking-tight">
                        {item.shortLabel}
                      </span>

                      {item.railBadge && (
                        <span
                          className={`absolute right-0.5 top-0.5 min-w-[14px] rounded-full px-1 font-mono text-[8px] font-bold leading-[12px] tabular-nums ${
                            item.badgeTone === "amber"
                              ? "border border-amber-400/50 bg-[#F59E0B] text-[#05080B] shadow-[0_0_10px_rgba(245,158,11,0.5)]"
                              : item.badgeTone === "emerald"
                                ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                                : "border border-slate-700 bg-[#101820] text-slate-200"
                          }`}
                        >
                          {item.railBadge}
                        </span>
                      )}

                      {showGuideDot && (
                        <span
                          aria-hidden="true"
                          className="armed-dot absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#10B981]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Rail Footer: Active Inference Engine Status */}
          <div className="border-t border-emerald-500/15 p-1.5">
            <button
              type="button"
              onClick={() => handleNavigate("settings")}
              title={`Active Inference Engine: ${engineLabel}`}
              className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 transition ${
                activeView === "settings"
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-800/80 bg-[#0B1116] text-slate-400 hover:border-emerald-500/35 hover:text-slate-100"
              }`}
            >
              <div className="relative">
                {llmProvider === "local" ? (
                  <Cpu className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                )}
                <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              </div>
              <span className="font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-400/90">
                {engineShortCode}
              </span>
            </button>
          </div>
        </aside>

        {/* Right Main Viewport Column */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Global Error Strip */}
          {errorMsg && (
            <div className="flex items-center justify-between border-b border-rose-500/35 bg-rose-500/15 px-4 py-2 font-mono text-xs text-rose-300">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-[11px] underline hover:opacity-80"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Active Tactical Carbon Micro-Grid Surface */}
          <main className="tactical-grid-bg min-h-0 flex-1 overflow-y-auto pb-24">
            {activeView === "guide" && (
              <HowToUseView
                businessProfile={businessProfile}
                llmProvider={llmProvider}
                modelName={modelName}
                pendingCount={pendingCount}
                awaitingCount={awaitingCount}
                presets={presets}
                tickets={tickets}
                auditEntries={auditEntries}
                evalReport={evalReport}
                isRunning={isRunning}
                hasWorked={hasWorked}
                onNavigate={handleNavigate}
                onOpenCommandPalette={() => setCmdOpen(true)}
                onQuickTriageCustom={handleQuickTriageCustom}
                onQuickTriagePreset={handleQuickTriagePreset}
              />
            )}

            {activeView === "inbox" && (
              <IncidentInboxView
                tickets={tickets}
                auditEntries={auditEntries}
                evalReport={evalReport}
                selectedTicketId={selectedTicketId}
                businessProfile={businessProfile}
                isRunning={isRunning}
                isBatchRunning={isBatchRunning}
                batchProgress={batchProgress}
                isApproving={isApproving}
                showTelemetry={showTelemetry}
                onSelectTicket={(id) => setSelectedTicketId(id)}
                onRunTicket={(t) => void handleRunSingleTicket(t)}
                onBatchTriage={handleBatchAutoTriage}
                onToggleTelemetry={() => setShowTelemetry((s) => !s)}
                onDecision={(p) => void handleDecision(p)}
                onOpenImport={() => handleNavigate("import")}
                onOpenWebhooks={() => handleNavigate("integrations")}
                onOpenBusinessSetup={() => handleNavigate("settings")}
                onOpenShadowMode={() => handleNavigate("shadow")}
                onOpenSimulation={() => handleNavigate("simulation")}
              />
            )}

            {activeView === "shadow" && (
              <ShadowModeView
                liveTicketCount={tickets.length}
                onNavigateImport={() => handleNavigate("import")}
                onNavigateConnectors={() => handleNavigate("integrations")}
              />
            )}

            {activeView === "simulation" && (
              <SafetySimulationView
                policy={policy}
                businessProfile={businessProfile}
                onOpenWebhooks={() => handleNavigate("integrations")}
              />
            )}

            {activeView === "import" && <TicketImportView onAddTickets={handleAddTickets} />}

            {activeView === "prevention" && (
              <PreventionCenterView
                tickets={tickets}
                uxLayer={uxLayer}
                onDeploymentModeChange={setDeploymentMode}
              />
            )}

            {activeView === "policies" && (
              <PolicyEngineView policy={policy} onUpdatePolicy={handleUpdatePolicy} />
            )}

            {activeView === "audit" && <AuditLedgerView entries={auditEntries} />}

            {activeView === "integrations" && (
              <IntegrationsView
                targets={webhookTargets}
                deliveries={webhookDeliveries}
                tickets={tickets}
                activeSession={selectedTicket?.session ?? null}
                onUpdateTargets={handleUpdateWebhookTargets}
                onRecordDelivery={handleRecordWebhookDelivery}
              />
            )}

            {activeView === "evals" && <ResearchEvalsView report={evalReport} />}

            {activeView === "architecture" && <ArchitectureV3View />}

            {activeView === "settings" && (
              <SettingsView
                businessProfile={businessProfile}
                policy={policy}
                onSaveBusinessProfile={handleSaveBusinessProfile}
                onApplyStarterTemplate={handleApplyStarterTemplate}
                onExportWorkspaceConfig={handleExportWorkspaceConfig}
                onImportWorkspaceConfig={handleImportWorkspaceConfig}
                onResetDefaults={handleResetWorkspaceDefaults}
                onResetOnboarding={handleResetOnboarding}
                provider={llmProvider}
                model={modelName}
                apiKey={apiKey}
                serverDefaultMode={serverDefaultMode}
                onSaveModelConfig={handleSaveModelConfig}
              />
            )}
          </main>
        </div>
      </div>

      {/* Cmd+K Command Palette */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        tickets={tickets}
        pendingCount={pendingCount}
        hasActiveSession={Boolean(selectedTicket?.session)}
        onNavigate={handleNavigate}
        onSelectTicket={(id) => setSelectedTicketId(id)}
        onBatchTriage={handleBatchAutoTriage}
        onExportPostMortem={() => {
          if (!selectedTicket?.session) return;
          downloadTextFile(
            `${selectedTicket.session.postMortem.incidentId.toLowerCase()}-postmortem.md`,
            buildPostMortemMarkdown(selectedTicket.session),
            "text/markdown"
          );
        }}
        onExportAuditCsv={() => {
          downloadTextFile(
            `opspilot-audit-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
            auditEntriesToCsv(auditEntries),
            "text/csv;charset=utf-8"
          );
        }}
        onToggleTelemetry={() => setShowTelemetry((s) => !s)}
      />

      {/* Project Ascension — Autonomous Platform Dock (AI Workspace, Evidence, Control Plane, Memory & Multi-Org RBAC) */}
      <AscensionPlatformDock
        appName="OpsPilot"
        theme={OPSPILOT_PLATFORM_THEME}
        activeEntityId={selectedTicket?.session?.postMortem.incidentId ?? selectedTicket?.id}
        activeEntityName={selectedTicket?.input.title}
        activeView={VIEW_LABELS[activeView]}
        contextSummary={
          selectedTicket
            ? `Ticket ${selectedTicket.id} (${selectedTicket.status}) · Mode: ${deploymentMode} · ${
                selectedTicket.session
                  ? `${selectedTicket.session.classification.severity} · ${selectedTicket.session.blastRadius.affectedAccountsCount} acct(s) · ${selectedTicket.session.rootCause.slice(0, 140)}`
                  : selectedTicket.input.title
              }`
            : `Active Deployment Mode: ${deploymentMode} · Queue size: ${tickets.length}`
        }
        uxLayer={uxLayer}
        onUxLayerChange={setUxLayer}
        onPrincipalChange={() => {
          void refreshOrgDeploymentMode();
          void refreshLiveWorkspaceTickets();
        }}
      />
    </div>
  );
}
