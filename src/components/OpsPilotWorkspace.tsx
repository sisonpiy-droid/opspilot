"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  ChevronRight,
  Cpu,
  FileText,
  Inbox,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Webhook,
} from "lucide-react";
import { buildPostMortemMarkdown } from "@/lib/agent/artifacts.ts";
import { DEFAULT_ENTERPRISE_POLICY } from "@/lib/agent/guardrails.ts";
import { DEFAULT_PROVIDER_MODELS } from "@/lib/agent/llm.ts";
import type {
  AuditEventType,
  AuditLogEntry,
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
  DEFAULT_WEBHOOK_TARGETS,
  downloadTextFile,
  loadAuditLedger,
  loadModelPrefs,
  loadPolicyConfig,
  loadWebhookDeliveries,
  loadWebhookTargets,
  saveAuditLedger,
  saveModelPrefs,
  savePolicyConfig,
  saveWebhookDeliveries,
  saveWebhookTargets,
} from "@/lib/client/storage.ts";
import { ArchitectureV3View } from "./ArchitectureV3View.tsx";
import { AuditLedgerView } from "./AuditLedgerView.tsx";
import { CommandPalette, type NavView } from "./CommandPalette.tsx";
import { IncidentInboxView } from "./IncidentInboxView.tsx";
import { IntegrationsView } from "./IntegrationsView.tsx";
import { PolicyEngineView } from "./PolicyEngineView.tsx";
import { ResearchEvalsView } from "./ResearchEvalsView.tsx";
import { SettingsView } from "./SettingsView.tsx";
import { TicketImportView } from "./TicketImportView.tsx";

interface OpsPilotWorkspaceProps {
  presets: PresetIncident[];
  evalReport: EvalReport;
  serverDefaultMode: EngineMode;
}

function buildInitialQueue(presets: PresetIncident[]): QueueTicket[] {
  const now = Date.now();
  const slaOffsetsMin = [24, 180, 28, 120, 12, 48];
  return presets.map((preset, idx) => ({
    id: `TKT-${4401 + idx}`,
    createdAt: new Date(now - (idx + 1) * 3 * 60000).toISOString(),
    slaDeadlineAt: new Date(now + (slaOffsetsMin[idx] ?? 60) * 60000).toISOString(),
    source: "BUILT_IN",
    presetId: preset.id,
    input: preset.input,
    status: "PENDING",
    session: null,
  }));
}

function serverModeToProvider(mode: EngineMode): LlmProvider {
  if (mode === "LIVE_LLM_GEMINI") return "gemini";
  if (mode === "LIVE_LLM_OPENAI") return "openai";
  if (mode === "LIVE_LLM_ANTHROPIC") return "anthropic";
  return "local";
}

const VIEW_LABELS: Record<NavView, string> = {
  inbox: "Incident Inbox",
  import: "Import / New Ticket",
  policies: "Policy Engine",
  audit: "Audit Ledger",
  integrations: "Integrations",
  evals: "Research & Evals",
  architecture: "Architecture",
  settings: "Settings · Models",
};

export function OpsPilotWorkspace({
  presets,
  evalReport,
  serverDefaultMode,
}: OpsPilotWorkspaceProps) {
  const [activeView, setActiveView] = useState<NavView>("inbox");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  // Queue & Active Incident State
  const [tickets, setTickets] = useState<QueueTicket[]>(() => buildInitialQueue(presets));
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(() =>
    presets.length > 0 ? "TKT-4401" : null
  );
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Persistent Enterprise State (hydrated from localStorage on mount)
  const [policy, setPolicy] = useState<EnterprisePolicyConfig>(DEFAULT_ENTERPRISE_POLICY);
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

  // Hydrate persisted state from localStorage on client mount
  useEffect(() => {
    setPolicy(loadPolicyConfig());
    setAuditEntries(loadAuditLedger());
    setWebhookTargets(loadWebhookTargets());
    setWebhookDeliveries(loadWebhookDeliveries());
    const prefs = loadModelPrefs(defaultProvider);
    setLlmProvider(prefs.provider);
    setModelName(prefs.model);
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

  // Auto-triage first incident on initial mount so detail pane opens populated
  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    const first = tickets[0];
    if (first) {
      setIsRunning(true);
      void executeTriageForTicket(first, loadPolicyConfig()).finally(() => setIsRunning(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunSingleTicket = useCallback(
    async (ticket: QueueTicket) => {
      setIsRunning(true);
      setErrorMsg(null);
      await executeTriageForTicket(ticket);
      setIsRunning(false);
    },
    [executeTriageForTicket]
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
    void runBatchOnList(pending);
  }, [tickets, runBatchOnList]);

  const handleAddTickets = useCallback(
    (
      inputs: IncidentInput[],
      source: "MANUAL" | "CSV_IMPORT" | "JSON_IMPORT",
      autoTriage: boolean
    ) => {
      const now = Date.now();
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
      setActiveView("inbox");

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
    [appendAudit, runBatchOnList]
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

  const navGroups: Array<{
    section: string;
    items: Array<{
      id: NavView;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
      badgeTone?: "amber" | "neutral" | "emerald";
    }>;
  }> = [
    {
      section: "Operations",
      items: [
        {
          id: "inbox",
          label: "Incident Inbox",
          icon: Inbox,
          badge: awaitingCount > 0 ? String(awaitingCount) : undefined,
          badgeTone: "amber",
        },
        {
          id: "import",
          label: "New / Import",
          icon: Plus,
        },
      ],
    },
    {
      section: "Governance",
      items: [
        {
          id: "policies",
          label: "Policy Engine",
          icon: Shield,
          badge: customRulesCount > 0 ? `+${customRulesCount}` : undefined,
          badgeTone: "neutral",
        },
        {
          id: "audit",
          label: "Audit Ledger",
          icon: FileText,
          badge: auditEntries.length > 0 ? String(auditEntries.length) : undefined,
          badgeTone: "neutral",
        },
        {
          id: "integrations",
          label: "Integrations",
          icon: Webhook,
        },
      ],
    },
    {
      section: "Research & System",
      items: [
        {
          id: "evals",
          label: "Research & Evals",
          icon: BarChart3,
          badge: `${evalReport.passedCases}/${evalReport.totalCases}`,
          badgeTone: "emerald",
        },
        {
          id: "architecture",
          label: "Architecture",
          icon: Network,
        },
        {
          id: "settings",
          label: "Settings",
          icon: Settings,
        },
      ],
    },
  ];

  const engineLabel =
    llmProvider === "local"
      ? "Local Policy Engine"
      : `${llmProvider.charAt(0).toUpperCase() + llmProvider.slice(1)} · ${modelName}`;

  return (
    <div className="flex h-screen overflow-hidden bg-[#08090a] text-[#f7f8f8]">
      {/* ===================================================================
          LEFT COLLAPSIBLE SIDEBAR (#0f1011)
         =================================================================== */}
      <aside
        className={`flex shrink-0 flex-col border-r border-white/[0.07] bg-[#0f1011] transition-all duration-150 ${
          sidebarCollapsed ? "w-[56px]" : "w-[228px]"
        }`}
      >
        {/* Workspace Brand Header */}
        <div className="flex h-12 items-center justify-between border-b border-white/[0.07] px-3">
          <button
            type="button"
            onClick={() => setActiveView("inbox")}
            className="flex min-w-0 items-center gap-2 text-left"
          >
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#10b981]/15 text-[#10b981]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            {!sidebarCollapsed && (
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-sm font-semibold tracking-tight text-[#f7f8f8]">
                  OpsPilot
                </span>
                <span className="rounded border border-white/[0.07] bg-[#191a1b] px-1 py-0.5 font-mono text-[9px] text-[#8a8f98]">
                  v3.0
                </span>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded p-1 text-[#62666d] transition hover:bg-[#222428] hover:text-[#d0d6e0]"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-3.5 w-3.5" />
            ) : (
              <PanelLeftClose className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-2 py-3">
          {navGroups.map((group) => (
            <div key={group.section}>
              {!sidebarCollapsed && (
                <div className="mb-1.5 px-2 text-[10px] font-medium uppercase tracking-wider text-[#62666d]">
                  {group.section}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={sidebarCollapsed ? item.label : undefined}
                      onClick={() => setActiveView(item.id)}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium transition ${
                        active
                          ? "bg-[#222428] text-[#f7f8f8]"
                          : "text-[#8a8f98] hover:bg-[#191a1b] hover:text-[#d0d6e0]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? "text-[#10b981]" : "text-[#8a8f98]"
                          }`}
                        />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>

                      {!sidebarCollapsed && item.badge && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            item.badgeTone === "amber"
                              ? "bg-[#f59e0b]/15 text-[#f59e0b]"
                              : item.badgeTone === "emerald"
                                ? "bg-[#10b981]/10 text-[#10b981]"
                                : "bg-white/[0.05] text-[#8a8f98]"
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

        {/* Sidebar Footer: Active Inference Engine Indicator */}
        <div className="border-t border-white/[0.07] p-2">
          <button
            type="button"
            onClick={() => setActiveView("settings")}
            title={engineLabel}
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left transition hover:bg-[#191a1b]"
          >
            {llmProvider === "local" ? (
              <Cpu className="h-3.5 w-3.5 shrink-0 text-[#10b981]" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#10b981]" />
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10b981]" />
                  <span className="truncate text-[11px] font-medium text-[#d0d6e0]">
                    {llmProvider === "local" ? "Local Policy Engine" : llmProvider.toUpperCase()}
                  </span>
                </div>
                <div className="truncate font-mono text-[10px] text-[#62666d]">{modelName}</div>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* ===================================================================
          RIGHT MAIN COLUMN: TOP COMMAND BAR + ACTIVE VIEWPORT
         =================================================================== */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Breadcrumb & Command Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#08090a] px-4">
          {/* Breadcrumb */}
          <div className="flex min-w-0 items-center gap-1.5 text-xs">
            <span className="text-[#62666d]">OpsPilot</span>
            <ChevronRight className="h-3 w-3 text-[#62666d]" />
            <span className="font-medium text-[#f7f8f8]">{VIEW_LABELS[activeView]}</span>
            {activeView === "inbox" && selectedTicket && (
              <>
                <ChevronRight className="hidden h-3 w-3 text-[#62666d] sm:inline" />
                <span className="hidden truncate font-mono text-[11px] text-[#8a8f98] sm:inline">
                  {selectedTicket.input.orderId ?? selectedTicket.id}
                </span>
              </>
            )}
          </div>

          {/* Right Controls: Cmd+K Search + Context Action */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="inline-flex items-center gap-2 rounded-md border border-white/[0.07] bg-[#0f1011] px-2.5 py-1.5 text-xs text-[#8a8f98] transition hover:bg-[#191a1b] hover:text-[#d0d6e0]"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search or command...</span>
              <kbd className="rounded border border-white/[0.07] bg-[#191a1b] px-1.5 py-0.5 font-mono text-[10px] text-[#8a8f98]">
                ⌘K
              </kbd>
            </button>

            {pendingCount > 0 && activeView === "inbox" ? (
              <button
                type="button"
                disabled={isBatchRunning || isRunning}
                onClick={handleBatchAutoTriage}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-3 py-1.5 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:opacity-50"
              >
                <Play className="h-3 w-3 fill-current" />
                <span className="hidden sm:inline">Auto-Triage ({pendingCount})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView("import")}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-3 py-1.5 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Ticket</span>
              </button>
            )}
          </div>
        </header>

        {/* Global Error Strip */}
        {errorMsg && (
          <div className="flex items-center justify-between border-b border-[#ef4444]/30 bg-[#ef4444]/10 px-4 py-2 font-mono text-xs text-[#ef4444]">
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

        {/* Active View Surface */}
        <main className="min-h-0 flex-1 overflow-y-auto bg-[#08090a]">
          {activeView === "inbox" && (
            <IncidentInboxView
              tickets={tickets}
              selectedTicketId={selectedTicketId}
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
              onOpenImport={() => setActiveView("import")}
              onOpenWebhooks={() => setActiveView("integrations")}
            />
          )}

          {activeView === "import" && <TicketImportView onAddTickets={handleAddTickets} />}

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
              provider={llmProvider}
              model={modelName}
              apiKey={apiKey}
              serverDefaultMode={serverDefaultMode}
              onSaveModelConfig={handleSaveModelConfig}
            />
          )}
        </main>
      </div>

      {/* Cmd+K Command Palette */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        tickets={tickets}
        pendingCount={pendingCount}
        hasActiveSession={Boolean(selectedTicket?.session)}
        onNavigate={(v) => setActiveView(v)}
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
    </div>
  );
}
