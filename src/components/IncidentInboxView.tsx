"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Building2,
  ChevronDown,
  ChevronUp,
  FileUp,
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
      return "bg-[#22C55E]";
    case "BLOCKED_SAFE":
    case "REJECTED":
      return "bg-[#EF4444]";
    case "ROLLED_BACK":
      return "bg-[#60A5FA]";
    default:
      return "bg-[#6E7685]";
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
  const [showAnalytics, setShowAnalytics] = useState(false);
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
    <div className="flex min-h-full flex-col bg-[#0C0E12]">
      {/* COLLAPSIBLE LIVE OPS TELEMETRY HEADER STRIP */}
      <div className="shrink-0 border-b border-[#242934] bg-[#13161C]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <button
            type="button"
            onClick={() => setShowAnalytics((v) => !v)}
            className="inline-flex items-center gap-2 text-left transition-colors hover:text-[#F3F4F6]"
          >
            <Activity className="h-3.5 w-3.5 text-[#60A5FA]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
              Queue Telemetry
            </span>
            <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
              {triagedCount > 0 ? `${triagedCount} TRIAGED` : `${tickets.length} LIVE`}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#6E7685]">
              {showAnalytics ? (
                <>
                  Hide <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Expand <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </span>
          </button>

          <div className="flex items-center gap-3 font-mono text-[10px] text-[#6E7685]">
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              RESOLVED <strong className="text-[#F3F4F6]">{counts.RESOLVED ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
              HITL <strong className="text-[#F3F4F6]">{counts.AWAITING_APPROVAL ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
              BLOCKED <strong className="text-[#F3F4F6]">{counts.BLOCKED_SAFE ?? 0}</strong>
            </span>
          </div>
        </div>

        {showAnalytics && (
          <div className="border-t border-[#242934] bg-[#0C0E12] px-4 py-3">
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
        <aside className="flex w-full shrink-0 flex-col border-b border-[#242934] bg-[#13161C] lg:w-[348px] lg:border-b-0 lg:border-r xl:w-[372px]">
          {/* Queue Search + New Ticket & Business Customize Actions */}
          <div className="space-y-2.5 border-b border-[#242934] p-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenBusinessSetup}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-1 text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
                title="Customize OpsPilot for your own company, currency, and tone"
              >
                <Building2 className="h-3 w-3 shrink-0 text-[#60A5FA]" />
                <span className="truncate font-medium text-[#F3F4F6]">{businessProfile.companyName}</span>
                <span className="shrink-0 font-mono text-[9px] text-[#6E7685]">
                  {businessProfile.defaultCurrency}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenImport}
                  title="Bulk upload CSV / JSON support tickets"
                  className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-2 py-1 text-[11px] font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA]"
                >
                  <FileUp className="h-3 w-3 text-[#60A5FA]" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={onOpenImport}
                  title="Test your own ticket or import CSV / JSON"
                  className="inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-[#2563EB] px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <Plus className="h-3 w-3" />
                  New Ticket
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter queue by order, email, or message..."
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] py-1.5 pl-8 pr-2.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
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
                    className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-[#323946] bg-[#1A1F28] text-[#F3F4F6]"
                        : "border-transparent text-[#A1A8B3] hover:bg-[#1A1F28]/60 hover:text-[#F3F4F6]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] text-[#6E7685]">{count}</span>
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
                className="flex w-full items-center justify-between rounded-[4px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                <span className="inline-flex items-center gap-1.5">
                  {isBatchRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  {isBatchRunning && batchProgress
                    ? `Triaging (${batchProgress.done}/${batchProgress.total})...`
                    : `Batch Auto-Triage (${pendingCount} pending)`}
                </span>
                <span className="font-mono text-[10px] opacity-85">5-LAYER</span>
              </button>
            )}
          </div>

          {/* Scrollable Ticket List */}
          <div ref={queueRef} className="flex-1 divide-y divide-[#242934] overflow-y-auto pb-24">
            {filteredTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6E7685]">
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
                    className={`inbox-ticket-row block w-full px-3.5 py-2.5 text-left transition-colors ${
                      isSelected ? "bg-[#1A1F28]" : "hover:bg-[#1A1F28]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ticketDotColor(t.status)}`} />
                        <span
                          className={`font-mono text-[11px] ${
                            isSelected ? "font-medium text-[#60A5FA]" : "text-[#A1A8B3]"
                          }`}
                        >
                          {t.input.orderId ?? t.id}
                        </span>
                        {sev && (
                          <span
                            className={`rounded-[3px] border px-1 py-0.2 font-mono text-[9px] font-semibold ${
                              sev === "P0"
                                ? "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#F87171]"
                                : sev === "P1"
                                  ? "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FBBF24]"
                                  : "border-[#242934] bg-[#090B0E] text-[#A1A8B3]"
                            }`}
                          >
                            {sev}
                          </span>
                        )}
                      </div>

                      <span
                        className={`font-mono text-[10px] ${
                          sla.urgent
                            ? "text-[#FBBF24]"
                            : sla.label === "SLA Met"
                              ? "text-[#4ADE80]"
                              : "text-[#6E7685]"
                        }`}
                      >
                        {sla.label}
                      </span>
                    </div>

                    <div className="mt-1 truncate text-xs font-medium text-[#F3F4F6]">
                      {t.input.title}
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#6E7685]">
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
        <div className="min-w-0 flex-1 overflow-y-auto bg-[#0C0E12] pb-24">
          {tickets.length === 0 ? (
            <div className="mx-auto max-w-2xl px-6 py-12">
              <div className="rounded-[6px] border border-[#242934] bg-[#13161C]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242934] px-5 py-3">
                  <span className="text-[13px] font-semibold text-[#F3F4F6]">
                    Live Incident Queue Empty
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#A1A8B3]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                    STRICT EMPTY WORKSPACE · 0 FAKE TICKETS
                  </span>
                </div>
                <div className="space-y-4 p-5">
                  <p className="text-xs leading-relaxed text-[#A1A8B3]">
                    Disconnected workspaces never preload fabricated customer tickets or synthetic savings. Connect Zendesk, Freshdesk, Intercom, or PagerDuty, or upload real CSV/JSON support exports to evaluate in read-only Shadow Mode and review permitted non-financial actions.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenWebhooks}
                      className="rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      Connect Helpdesk
                    </button>
                    <button
                      type="button"
                      onClick={onOpenImport}
                      className="rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3.5 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA]"
                    >
                      Upload CSV / JSON Tickets
                    </button>
                    {onOpenShadowMode && (
                      <button
                        type="button"
                        onClick={onOpenShadowMode}
                        className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3.5 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
                      >
                        Open Shadow Mode
                      </button>
                    )}
                  </div>
                  {onOpenSimulation && (
                    <div className="border-t border-[#242934] pt-3">
                      <button
                        type="button"
                        onClick={onOpenSimulation}
                        className="inline-flex items-center gap-2 font-mono text-[11px] text-[#FBBF24] hover:underline"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                        Test guardrails &amp; rollback drills in Isolated Safety Simulation Sandbox →
                      </button>
                    </div>
                  )}
                </div>
              </div>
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
