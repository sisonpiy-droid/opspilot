"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Plus,
  Search,
} from "lucide-react";
import type {
  AuditLogEntry,
  BusinessProfile,
  EvalReport,
  QueueTicket,
  SessionStatus,
} from "@/lib/agent/types.ts";
import { gsap, prefersReducedMotion } from "@/lib/gsap.ts";
import { IncidentDetailView } from "./IncidentDetailView.tsx";
import { OpsAnalyticsCharts } from "./OpsAnalyticsCharts.tsx";

type QueueFilter = "ALL" | "PENDING" | SessionStatus;

interface IncidentInboxViewProps {
  tickets: QueueTicket[];
  auditEntries: AuditLogEntry[];
  evalReport: EvalReport;
  selectedTicketId: string | null;
  businessProfile: BusinessProfile;
  isRunning: boolean;
  isBatchRunning: boolean;
  batchProgress: { done: number; total: number } | null;
  isApproving: boolean;
  showTelemetry: boolean;
  onSelectTicket: (id: string) => void;
  onRunTicket: (ticket: QueueTicket) => void;
  onBatchTriage: () => void;
  onToggleTelemetry: () => void;
  onDecision: (payload: {
    decision: "APPROVE" | "REJECT" | "MODIFY" | "SIMULATE_ROLLBACK";
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
    targetActionId?: string;
  }) => void;
  onOpenImport: () => void;
  onOpenWebhooks: () => void;
  onOpenBusinessSetup: () => void;
  onOpenShadowMode?: () => void;
  onOpenSimulation?: () => void;
}

const FILTER_TABS: Array<{ id: QueueFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "AWAITING_APPROVAL", label: "Awaiting" },
  { id: "RESOLVED", label: "Resolved" },
  { id: "BLOCKED_SAFE", label: "Blocked" },
  { id: "ROLLED_BACK", label: "Rolled Back" },
];

function ticketDotColor(status: QueueTicket["status"]): string {
  switch (status) {
    case "AWAITING_APPROVAL":
      return "bg-[#F59E0B]";
    case "RESOLVED":
      return "bg-[#10B981]";
    case "BLOCKED_SAFE":
    case "REJECTED":
      return "bg-[#F43F5E]";
    case "ROLLED_BACK":
      return "bg-[#06B6D4]";
    default:
      return "bg-slate-500";
  }
}

function formatSlaCountdown(ticket: QueueTicket, nowMs: number): { label: string; urgent: boolean } {
  if (ticket.status === "RESOLVED" || ticket.status === "BLOCKED_SAFE") {
    return { label: "SLA Met", urgent: false };
  }
  const deadline = new Date(ticket.slaDeadlineAt).getTime();
  const diffMin = Math.max(1, Math.round((deadline - nowMs) / 60000));
  if (diffMin >= 60) {
    const hrs = Math.floor(diffMin / 60);
    const rem = diffMin % 60;
    return { label: `${hrs}h ${rem}m`, urgent: false };
  }
  return { label: `${diffMin}m left`, urgent: diffMin <= 20 };
}

export function IncidentInboxView({
  tickets,
  auditEntries,
  evalReport,
  selectedTicketId,
  businessProfile,
  isRunning,
  isBatchRunning,
  batchProgress,
  isApproving,
  showTelemetry,
  onSelectTicket,
  onRunTicket,
  onBatchTriage,
  onToggleTelemetry,
  onDecision,
  onOpenImport,
  onOpenWebhooks,
  onOpenBusinessSetup,
  onOpenShadowMode,
  onOpenSimulation,
}: IncidentInboxViewProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<QueueFilter>("ALL");
  const [showAnalytics, setShowAnalytics] = useState(true);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const queueRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Subtle non-opacity entrance for inbox queue items (never hides rows at opacity: 0)
  useEffect(() => {
    const el = queueRef.current;
    if (!el || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".inbox-ticket-row",
        { x: -4 },
        {
          x: 0,
          duration: 0.22,
          stagger: 0.025,
          ease: "power2.out",
          clearProps: "transform",
        }
      );
    }, queueRef);
    return () => ctx.revert();
  }, [statusFilter]);

  const pendingCount = useMemo(
    () => tickets.filter((t) => t.status === "PENDING").length,
    [tickets]
  );

  const triagedCount = useMemo(
    () => tickets.filter((t) => t.session !== null).length,
    [tickets]
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: tickets.length };
    for (const t of tickets) {
      map[t.status] = (map[t.status] ?? 0) + 1;
    }
    return map;
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.input.title.toLowerCase().includes(q) ||
        (t.input.orderId && t.input.orderId.toLowerCase().includes(q)) ||
        (t.input.customerEmail && t.input.customerEmail.toLowerCase().includes(q)) ||
        t.input.message.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? filteredTickets[0] ?? null,
    [tickets, filteredTickets, selectedTicketId]
  );

  return (
    <div className="flex min-h-full flex-col">
      {/* COLLAPSIBLE LIVE OPS ANALYTICS HEADER STRIP */}
      <div className="shrink-0 border-b border-emerald-500/15 bg-[#070C10]/95">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <button
            type="button"
            onClick={() => setShowAnalytics((v) => !v)}
            className="inline-flex items-center gap-2 text-left transition hover:opacity-90"
          >
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
              Live Operations Telemetry
            </span>
            <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-400">
              {triagedCount > 0 ? `${triagedCount} LIVE` : `${tickets.length} LIVE TICKETS`}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
              {showAnalytics ? (
                <>
                  Hide Charts <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Expand Charts <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </span>
          </button>

          <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
            <span className="hidden sm:inline">
              AUTO-RESOLVED: <strong className="text-emerald-400">{counts.RESOLVED ?? 0}</strong>
            </span>
            <span className="hidden sm:inline text-slate-700">|</span>
            <span>
              HITL QUEUE: <strong className="text-amber-400">{counts.AWAITING_APPROVAL ?? 0}</strong>
            </span>
            <span className="text-slate-700">|</span>
            <span>
              BLOCKED: <strong className="text-rose-400">{counts.BLOCKED_SAFE ?? 0}</strong>
            </span>
          </div>
        </div>

        {showAnalytics && (
          <div className="border-t border-slate-800/80 px-4 py-3">
            <OpsAnalyticsCharts
              tickets={tickets}
              auditEntries={auditEntries}
              evalReport={evalReport}
              variant="inbox"
            />
          </div>
        )}
      </div>

      {/* SPLIT-PANE INCIDENT QUEUE + DETAIL WORKSPACE */}
      <div className="flex min-h-[620px] flex-1 flex-col lg:flex-row">
        {/* LEFT PANE: Operations Incident Queue */}
        <aside className="flex w-full shrink-0 flex-col border-b border-slate-800/90 bg-[#0B1116] lg:w-[348px] lg:border-b-0 lg:border-r xl:w-[376px]">
          {/* Queue Search + New Ticket & Business Customize Actions */}
          <div className="space-y-2.5 border-b border-slate-800/90 p-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenBusinessSetup}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-slate-800 bg-[#070C10] px-2 py-1 text-[11px] text-slate-200 transition hover:border-emerald-500/40 hover:text-slate-50"
                title="Customize OpsPilot for your own company, currency, and tone"
              >
                <Building2 className="h-3 w-3 shrink-0 text-emerald-400" />
                <span className="truncate font-medium">{businessProfile.companyName}</span>
                <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.5 font-mono text-[9px] text-emerald-400">
                  {businessProfile.defaultCurrency}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                title="Test your own ticket or import CSV / JSON"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 transition hover:bg-[#10B981] hover:text-[#05080B]"
              >
                <Plus className="h-3 w-3" />
                New Ticket
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter queue by order, email, or message..."
                className="w-full rounded-md border border-slate-800 bg-[#05080B] py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Status Filter Strip */}
            <div className="flex flex-wrap gap-1">
              {FILTER_TABS.map((tab) => {
                const count = counts[tab.id] ?? 0;
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                        : "border-transparent text-slate-400 hover:bg-[#101820] hover:text-slate-200"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] text-slate-500">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* 1-Click Batch Auto-Triage Banner */}
            {(pendingCount > 0 || isBatchRunning) && (
              <button
                type="button"
                disabled={isBatchRunning || isRunning}
                onClick={onBatchTriage}
                className="flex w-full items-center justify-between rounded-md bg-[#10B981] px-3 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400 disabled:opacity-70"
              >
                <span className="inline-flex items-center gap-1.5">
                  {isBatchRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  {isBatchRunning && batchProgress
                    ? `Auto-Triaging Queue (${batchProgress.done}/${batchProgress.total})...`
                    : `Batch Auto-Triage Queue (${pendingCount} pending)`}
                </span>
                <span className="font-mono text-[10px] font-bold opacity-80">5-LAYER</span>
              </button>
            )}
          </div>

          {/* Scrollable Ticket List */}
          <div ref={queueRef} className="flex-1 divide-y divide-slate-800/70 overflow-y-auto pb-24">
            {filteredTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No tickets match this filter.
              </div>
            ) : (
              filteredTickets.map((t) => {
                const isSelected = selectedTicket?.id === t.id;
                const sla = formatSlaCountdown(t, nowMs);
                const sev = t.session?.classification.severity;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTicket(t.id)}
                    className={`inbox-ticket-row relative block w-full px-3.5 py-3 text-left transition ${
                      isSelected
                        ? "bg-[#101820]"
                        : "hover:bg-[#101820]/55"
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 left-0 top-1 w-[2.5px] rounded-r bg-[#10B981] shadow-[0_0_8px_#10B981]"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`h-1.5 w-1.5 rounded-full ${ticketDotColor(t.status)}`} />
                        <span className="font-mono text-[11px] text-slate-400">
                          {t.input.orderId ?? t.id}
                        </span>
                        {sev && (
                          <span
                            className={`rounded border px-1 py-0.5 font-mono text-[9px] font-bold ${
                              sev === "P0"
                                ? "border-rose-500/35 bg-rose-500/15 text-rose-400"
                                : sev === "P1"
                                  ? "border-amber-500/35 bg-amber-500/15 text-amber-400"
                                  : "border-slate-700 bg-slate-800/80 text-slate-300"
                            }`}
                          >
                            {sev}
                          </span>
                        )}
                      </div>

                      <span
                        className={`font-mono text-[10px] ${
                          sla.urgent
                            ? "text-amber-400"
                            : sla.label === "SLA Met"
                              ? "text-emerald-400"
                              : "text-slate-500"
                        }`}
                      >
                        {sla.label}
                      </span>
                    </div>

                    <div className="mt-1 truncate text-xs font-medium text-slate-100">
                      {t.input.title}
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate font-mono text-[10px]">
                        {t.input.customerEmail ?? "unknown"}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] uppercase">
                        {t.status === "PENDING" ? t.input.channel ?? "inbox" : t.status.replace("_", " ")}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Incident Detail Workspace */}
        <div className="min-w-0 flex-1 overflow-y-auto pb-24">
          {tickets.length === 0 ? (
            <div className="mx-auto flex max-w-2xl flex-col items-center justify-center px-6 py-16 text-center">
              <div className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Strict Empty Workspace · Zero Fake Tickets
              </div>
              <h2 className="mt-4 font-display text-lg font-bold text-slate-100">
                Your Live Incident Inbox Is Clean
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Disconnected workspaces never preload fabricated customer tickets or fake savings. Connect Zendesk, Freshdesk, Intercom, or PagerDuty, or upload real CSV/JSON support exports to evaluate in Shadow Mode and review permitted non-financial helpdesk actions.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenWebhooks}
                  className="rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400"
                >
                  Connect Helpdesk
                </button>
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  Upload CSV / JSON Tickets
                </button>
                {onOpenShadowMode && (
                  <button
                    type="button"
                    onClick={onOpenShadowMode}
                    className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20"
                  >
                    Open Shadow Mode
                  </button>
                )}
              </div>
              {onOpenSimulation && (
                <button
                  type="button"
                  onClick={onOpenSimulation}
                  className="mt-5 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 font-mono text-[11px] text-amber-300 transition hover:bg-amber-500/20"
                >
                  Want to test guardrails &amp; rollback safely? Open Isolated Safety Simulation Sandbox →
                </button>
              )}
            </div>
          ) : (
            <IncidentDetailView
              ticket={selectedTicket}
              isRunning={isRunning}
              isApproving={isApproving}
              showTelemetry={showTelemetry}
              onToggleTelemetry={onToggleTelemetry}
              onRunTicket={onRunTicket}
              onDecision={onDecision}
              onOpenWebhooks={onOpenWebhooks}
            />
          )}
        </div>
      </div>
    </div>
  );
}
