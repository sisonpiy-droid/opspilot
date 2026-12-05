"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  Cpu,
  Eye,
  FileText,
  FlaskConical,
  GitMerge,
  Home,
  Inbox,
  LineChart,
  Menu,
  Network,
  Play,
  Plus,
  Search,
  Settings,
  Shield,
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
import { BusinessImpactCard } from "./BusinessImpactCard";
import { CommandPalette, type NavView } from "./CommandPalette.tsx";
import { HomeShowcaseView } from "./HomeShowcaseView.tsx";
import { HowToUseView } from "./HowToUseView.tsx";
import { IncidentInboxView } from "./IncidentInboxView.tsx";
import { IntegrationsView } from "./IntegrationsView.tsx";
import { OpsAnalyticsCharts } from "./OpsAnalyticsCharts.tsx";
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
  home: "Home",
  guide: "Console",
  inbox: "Queue",
  shadow: "Shadow Mode",
  import: "New Ticket",
  prevention: "Prevention",
  policies: "Safety Rules",
  audit: "Audit Log",
  analytics: "Analytics",
  integrations: "Connectors",
  simulation: "Sandbox",
  evals: "Evals",
  architecture: "Architecture",
  settings: "Settings",
};

const OPSPILOT_PLATFORM_THEME: PlatformTheme = {
  mode: "dark",
  accentBg: "bg-[#2563EB]",
  accentText: "text-[#F3F4F6]",
  accentBorder: "border-[#2563EB]",
  panelBg: "bg-[#13161C]",
  cardBg: "bg-[#090B0E]",
  borderColor: "border-[#242934]",
  primaryText: "text-[#F3F4F6]",
  mutedText: "text-[#A1A8B3]",
};

const DEPLOYMENT_MODE_SHORT: Record<DeploymentMode, string> = {
  observation: "Shadow",
  recommendation: "Co-Pilot",
  human_approved: "Co-Pilot HITL",
  authorised_low_risk: "Auto-Cap",
};

export function OpsPilotWorkspace({
  presets,
  evalReport,
  serverDefaultMode,
}: OpsPilotWorkspaceProps) {
  // Default to the calm Home screen on initial load
  const [activeView, setActiveView] = useState<NavView>("home");
  const [hasWorked, setHasWorked] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);
  const [uxLayer, setUxLayer] = useState<UxLayer>("operator");
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>("human_approved");
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const mainViewportRef = useRef<HTMLElement>(null);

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

    const worked = loadHasWorked();
    setHasWorked(worked);
  }, [defaultProvider]);

  // Smoothly reset main viewport scroll top on every tab switch (nav, quick-triage, import, Cmd+K)
  useEffect(() => {
    if (mainViewportRef.current) {
      mainViewportRef.current.scrollTop = 0;
    }
  }, [activeView]);

  // Global Cmd+K / Ctrl+K listener + close More dropdown on Escape / outside click
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setMoreMenuOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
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

        setTickets((prev) => {
          const exists = prev.some((t) => t.id === ticket.id);
          if (!exists) {
            return [{ ...ticket, status: session.status, session }, ...prev];
          }
          return prev.map((t) =>
            t.id === ticket.id
              ? {
                  ...t,
                  status: session.status,
                  session,
                }
              : t
          );
        });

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
      setTickets((prev) => [newTicket, ...prev.filter((t) => t.id !== newTicket.id)]);
      setSelectedTicketId(newTicket.id);
      markWorkspaceActivated();
      setIsRunning(true);
      setErrorMsg(null);
      try {
        const triagedSession = await executeTriageForTicket(newTicket);
        if (triagedSession) {
          setTickets((prev) =>
            prev.some((t) => t.id === newTicket.id)
              ? prev.map((t) =>
                  t.id === newTicket.id
                    ? { ...t, status: triagedSession.status, session: triagedSession }
                    : t
                )
              : [{ ...newTicket, status: triagedSession.status, session: triagedSession }, ...prev]
          );
          setSelectedTicketId(newTicket.id);
        }
        setActiveView("inbox");
        if (mainViewportRef.current) {
          mainViewportRef.current.scrollTop = 0;
        }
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
    setActiveView("home");
    appendAudit({
      eventType: "POLICY_UPDATE",
      actor: "Workspace Admin",
      status: "RESET",
      summary: "Reset onboarding flow — default view restored to Home",
    });
  }, [appendAudit]);

  const handleNavigate = useCallback((view: NavView) => {
    setActiveView(view);
    setMobileNavOpen(false);
    setMoreMenuOpen(false);
    if (mainViewportRef.current) {
      mainViewportRef.current.scrollTop = 0;
    }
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
      section: "Primary",
      items: [
        {
          id: "home",
          label: "Home",
          shortLabel: "Home",
          icon: Home,
        },
        {
          id: "guide",
          label: "Console",
          shortLabel: "Console",
          icon: BookOpen,
        },
        {
          id: "inbox",
          label: "Queue",
          shortLabel: "Queue",
          icon: Inbox,
          badge: tickets.length > 0 ? String(tickets.length) : undefined,
          railBadge:
            awaitingCount > 0 ? (awaitingCount > 99 ? "99+" : String(awaitingCount)) : undefined,
          badgeTone: "amber",
        },
        {
          id: "policies",
          label: "Safety Rules",
          shortLabel: "Rules",
          icon: Shield,
          badge: customRulesCount > 0 ? `+${customRulesCount}` : undefined,
          railBadge: customRulesCount > 0 ? `+${customRulesCount}` : undefined,
          badgeTone: "emerald",
        },
        {
          id: "simulation",
          label: "Sandbox",
          shortLabel: "Sandbox",
          icon: FlaskConical,
        },
      ],
    },
    {
      section: "More",
      items: [
        {
          id: "shadow",
          label: "Shadow Mode",
          shortLabel: "Shadow",
          icon: Eye,
          badge: "Read-only",
          badgeTone: "emerald",
        },
        {
          id: "prevention",
          label: "Prevention",
          shortLabel: "Prevent",
          icon: GitMerge,
          badge: DEPLOYMENT_MODE_SHORT[deploymentMode],
          badgeTone: deploymentMode === "authorised_low_risk" ? "emerald" : "amber",
        },
        {
          id: "integrations",
          label: "Connectors",
          shortLabel: "Connect",
          icon: Webhook,
        },
        {
          id: "audit",
          label: "Audit Log",
          shortLabel: "Audit",
          icon: FileText,
          badge: auditEntries.length > 0 ? String(auditEntries.length) : undefined,
          badgeTone: "neutral",
        },
        {
          id: "analytics",
          label: "Analytics",
          shortLabel: "Analytics",
          icon: LineChart,
        },
        {
          id: "evals",
          label: "Evals",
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
        {
          id: "import",
          label: "Import / New Ticket",
          shortLabel: "Import",
          icon: Plus,
        },
      ],
    },
  ];

  const primaryTabs: Array<{
    id: NavView;
    label: string;
    badge?: string;
    dot?: "amber" | "clear" | "critical";
  }> = [
    { id: "home", label: "Home" },
    { id: "guide", label: "Console" },
    {
      id: "inbox",
      label: "Queue",
      badge: tickets.length > 0 ? String(tickets.length) : undefined,
      dot: awaitingCount > 0 ? "amber" : undefined,
    },
    {
      id: "policies",
      label: "Safety Rules",
      badge: customRulesCount > 0 ? `+${customRulesCount}` : undefined,
    },
    { id: "simulation", label: "Sandbox" },
  ];

  const secondaryViews: Array<{
    id: NavView;
    label: string;
    meta?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "shadow", label: "Shadow Mode", meta: "Read-only", icon: Eye },
    {
      id: "prevention",
      label: "Prevention",
      meta: DEPLOYMENT_MODE_SHORT[deploymentMode],
      icon: GitMerge,
    },
    { id: "integrations", label: "Connectors", meta: "Helpdesk", icon: Webhook },
    {
      id: "audit",
      label: "Audit Log",
      meta: auditEntries.length > 0 ? String(auditEntries.length) : undefined,
      icon: FileText,
    },
    { id: "analytics", label: "Analytics", meta: "Live KPIs", icon: LineChart },
    {
      id: "evals",
      label: "Evals",
      meta: `${evalReport.passedCases}/${evalReport.totalCases}`,
      icon: BarChart3,
    },
    { id: "architecture", label: "Architecture", meta: "System", icon: Network },
    {
      id: "settings",
      label: "Settings",
      meta: llmProvider === "local" ? "Local" : "Live",
      icon: Settings,
    },
  ];

  const isSecondaryActive = secondaryViews.some((item) => item.id === activeView);

  const brandDisplayName = businessProfile.companyName.trim() || "OpsPilot";
  const isCustomBrand = brandDisplayName.toLowerCase() !== "opspilot";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0C0E12] text-[#F3F4F6]">
      {/* ===================================================================
          MOBILE SLIDE-OVER NAVIGATION DRAWER (< lg)
         =================================================================== */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-150 lg:hidden ${
          mobileNavOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div
          className="absolute inset-0 bg-black/70"
          onClick={() => setMobileNavOpen(false)}
        />
        <aside
          className={`relative flex h-full w-[268px] max-w-[84vw] flex-col border-r border-[#242934] bg-[#13161C] transition-transform duration-150 ease-out ${
            mobileNavOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-12 items-center justify-between border-b border-[#242934] px-3.5">
            <button
              type="button"
              onClick={() => handleNavigate("home")}
              className="flex min-w-0 items-center gap-2 text-left"
            >
              <span className="h-2 w-2 shrink-0 rounded-[2px] bg-[#2563EB]" />
              <span className="truncate text-[13px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
                {brandDisplayName}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-[#6E7685]">
                {businessProfile.defaultCurrency}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-1 text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Mobile Status Strip */}
          <div className="space-y-1.5 border-b border-[#242934] bg-[#090B0E] px-3.5 py-2.5 font-mono text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-[#6E7685]">MODE</span>
              <span className="inline-flex items-center gap-1.5 text-[#F3F4F6]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    deploymentMode === "authorised_low_risk" ? "bg-[#22C55E]" : "bg-[#F59E0B]"
                  }`}
                />
                {DEPLOYMENT_MODE_SHORT[deploymentMode]}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#6E7685]">PAYMENTS</span>
              <span className="inline-flex items-center gap-1.5 text-[#F3F4F6]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
                Blocked
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#6E7685]">SLA / MEAN</span>
              <span className="tabular-nums text-[#A1A8B3]">
                {liveTelemetry.slaPct.toFixed(1)}% · {liveTelemetry.meanLatencyMs.toFixed(1)}ms
              </span>
            </div>
          </div>

          {/* Mobile Drawer Nav Groups */}
          <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
            {navGroups.map((group) => (
              <div key={group.section}>
                <div className="mb-1 px-2 font-mono text-[10px] font-medium uppercase tracking-wider text-[#6E7685]">
                  {group.section}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`flex w-full items-center justify-between rounded-[5px] px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                          active
                            ? "bg-[#1A1F28] text-[#F3F4F6]"
                            : "text-[#A1A8B3] hover:bg-[#1A1F28]/60 hover:text-[#F3F4F6]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? "text-[#60A5FA]" : "text-[#6E7685]"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>

                        {item.badge && (
                          <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#A1A8B3]">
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
          <div className="border-t border-[#242934] p-2.5">
            <button
              type="button"
              onClick={() => handleNavigate("settings")}
              className="flex w-full items-center gap-2 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-2 text-left transition-colors hover:border-[#323946]"
            >
              <Cpu className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#22C55E]" />
                  <span className="truncate text-[11px] font-medium text-[#F3F4F6]">
                    {llmProvider === "local" ? "Local Policy Engine" : llmProvider.toUpperCase()}
                  </span>
                </div>
                <div className="truncate font-mono text-[10px] text-[#6E7685]">{modelName}</div>
              </div>
            </button>
          </div>
        </aside>
      </div>

      {/* ===================================================================
          48PX CALM OPERATIONAL COMMAND BAR (Flat #13161C · 1px #242934)
         =================================================================== */}
      <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#242934] bg-[#13161C] px-3 sm:px-4">
        {/* Left: Mobile Trigger + Clean Wordmark + 5 Primary Links + More */}
        <div className="flex h-full min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] border border-[#242934] bg-[#090B0E] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6] lg:hidden"
          >
            <Menu className="h-3.5 w-3.5" />
          </button>

          {/* Clean Typographic Wordmark — returns smoothly to Home */}
          <button
            type="button"
            onClick={() => handleNavigate("home")}
            title={`${brandDisplayName} — Return to Home`}
            className="flex shrink-0 items-center gap-2 text-left transition-opacity hover:opacity-90"
          >
            <span className="h-2 w-2 shrink-0 rounded-[2px] bg-[#2563EB]" />
            <span className="text-[13px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              {brandDisplayName}
            </span>
            {isCustomBrand && (
              <span className="hidden font-mono text-[10px] text-[#6E7685] sm:inline">
                {businessProfile.defaultCurrency}
              </span>
            )}
          </button>

          <span className="font-mono text-[11px] text-[#6E7685] lg:hidden">/</span>
          <span className="truncate font-mono text-[11px] text-[#A1A8B3] lg:hidden">
            {VIEW_LABELS[activeView]}
          </span>

          <div className="hidden h-4 w-px shrink-0 bg-[#242934] lg:block" />

          {/* 5 Calm Primary Navigation Links + More Dropdown */}
          <nav
            aria-label="Primary navigation"
            className="hidden h-full min-w-0 items-center gap-1 lg:flex"
          >
            {primaryTabs.map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleNavigate(tab.id)}
                  className={`inline-flex h-12 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? "border-[#2563EB] text-[#F3F4F6]"
                      : "border-transparent text-[#A1A8B3] hover:text-[#F3F4F6]"
                  }`}
                >
                  {tab.dot && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        tab.dot === "amber"
                          ? "bg-[#F59E0B]"
                          : tab.dot === "critical"
                            ? "bg-[#EF4444]"
                            : "bg-[#22C55E]"
                      }`}
                    />
                  )}
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1 py-0.2 font-mono text-[10px] leading-tight tabular-nums text-[#A1A8B3]">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Clean More Dropdown */}
            <div ref={moreMenuRef} className="relative h-12">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-expanded={moreMenuOpen}
                className={`inline-flex h-12 shrink-0 items-center gap-1 border-b-2 px-2.5 text-[12.5px] font-medium transition-colors ${
                  isSecondaryActive
                    ? "border-[#2563EB] text-[#F3F4F6]"
                    : "border-transparent text-[#A1A8B3] hover:text-[#F3F4F6]"
                }`}
              >
                <span>{isSecondaryActive ? VIEW_LABELS[activeView] : "More"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#6E7685] transition-transform duration-150 ${
                    moreMenuOpen ? "rotate-180 text-[#A1A8B3]" : ""
                  }`}
                />
              </button>

              {moreMenuOpen && (
                <div className="menu-pop absolute left-0 top-[46px] z-50 w-60 rounded-[9px] border border-[#323946] bg-[#13161C]/95 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_44px_-16px_rgba(0,0,0,0.82)] backdrop-blur-md">
                  {secondaryViews.map((item) => {
                    const Icon = item.icon;
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-left text-[12px] transition-colors ${
                          active
                            ? "bg-[#1A1F28] font-medium text-[#F3F4F6]"
                            : "text-[#A1A8B3] hover:bg-[#1A1F28]/80 hover:text-[#F3F4F6]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`h-3.5 w-3.5 ${
                              active ? "text-[#60A5FA]" : "text-[#6E7685]"
                            }`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {item.meta && (
                          <span className="font-mono text-[10px] text-[#6E7685]">{item.meta}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Right: Quiet Pay: Blocked Pill · Tactile ⌘K Search · Contextual Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => handleNavigate("policies")}
            title="Payment and refund payouts are permanently blocked. Review safety rules."
            className="hidden h-7 items-center gap-1.5 rounded-[5px] border border-[#242934] bg-[#090B0E] px-2.5 font-mono text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6] md:inline-flex"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#EF4444]" />
            <span className="text-[#6E7685]">Pay:</span>
            <span className="text-[#E5E7EB]">Blocked</span>
          </button>

          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label="Open quick jump command palette"
            className="group inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[#242934] bg-[#090B0E] px-2 text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
          >
            <Search className="h-3 w-3 text-[#6E7685] group-hover:text-[#A1A8B3]" />
            <span className="inline-flex items-center gap-0.5">
              <kbd className="kbd-cap kbd-cap-sm">⌘</kbd>
              <kbd className="kbd-cap kbd-cap-sm">K</kbd>
            </span>
          </button>

          {pendingCount > 0 && activeView === "inbox" && (
            <button
              type="button"
              disabled={isBatchRunning || isRunning}
              onClick={handleBatchAutoTriage}
              className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[#323946] bg-[#1A1F28] px-2.5 text-[12px] font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current text-[#60A5FA]" />
              <span className="hidden sm:inline">Triage ({pendingCount})</span>
            </button>
          )}

          {activeView !== "home" && (
            <button
              type="button"
              onClick={() => handleNavigate("import")}
              className="inline-flex h-7 items-center gap-1 rounded-[5px] bg-[#2563EB] px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Ticket</span>
            </button>
          )}
        </div>
      </header>

      {/* ===================================================================
          MAIN VIEWPORT (Flat Neutral Obsidian #0C0E12)
         =================================================================== */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {errorMsg && (
          <div className="flex items-center justify-between border-b border-[#EF4444]/30 bg-[#13161C] px-4 py-2 font-mono text-[11px] text-[#F87171]">
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[11px] text-[#A1A8B3] underline hover:text-[#F3F4F6]"
            >
              Dismiss
            </button>
          </div>
        )}

        <main
          ref={mainViewportRef}
          className="min-h-0 flex-1 overflow-y-auto bg-[#0C0E12] pb-24"
        >
          <div key={activeView} className="view-enter">
            {activeView === "home" && (
              <HomeShowcaseView
                businessProfile={businessProfile}
                ticketCount={tickets.length}
                awaitingCount={awaitingCount}
                onNavigate={handleNavigate}
                onOpenCommandPalette={() => setCmdOpen(true)}
              />
            )}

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

            {activeView === "analytics" && (
              <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
                <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
                  <div>
                    <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
                      Operations Analytics
                    </h1>
                    <p className="mt-1 text-xs text-[#A1A8B3]">
                      Live queue outcomes, five-layer safety coverage, latency health, and measured team impact.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleNavigate("evals")}
                      className="rounded-[5px] border border-[#242934] bg-[#13161C] px-3 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
                    >
                      Open Evals
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate("inbox")}
                      className="rounded-[5px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      Open Queue
                    </button>
                  </div>
                </header>

                <OpsAnalyticsCharts
                  tickets={tickets}
                  auditEntries={auditEntries}
                  evalReport={evalReport}
                  variant="guide"
                />

                <BusinessImpactCard
                  liveTicketCount={tickets.length}
                  preventedUnsafeCount={tickets.filter((t) => t.status === "BLOCKED_SAFE").length}
                />
              </div>
            )}

            {activeView === "integrations" && (
              <IntegrationsView
                targets={webhookTargets}
                deliveries={webhookDeliveries}
                tickets={tickets}
                activeSession={selectedTicket?.session ?? null}
                onUpdateTargets={handleUpdateWebhookTargets}
                onRecordDelivery={handleRecordWebhookDelivery}
                onTicketsChanged={() => void refreshLiveWorkspaceTickets()}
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
          </div>
        </main>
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
