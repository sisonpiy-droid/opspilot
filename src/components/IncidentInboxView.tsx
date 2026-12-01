"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Building2, Loader2, Play, Plus, Search } from "lucide-react";
import type { BusinessProfile, QueueTicket, SessionStatus } from "@/lib/agent/types.ts";
import { IncidentDetailView } from "./IncidentDetailView.tsx";

type QueueFilter = "ALL" | "PENDING" | SessionStatus;

interface IncidentInboxViewProps {
  tickets: QueueTicket[];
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
      return "bg-[#f59e0b]";
    case "RESOLVED":
      return "bg-[#10b981]";
    case "BLOCKED_SAFE":
    case "REJECTED":
      return "bg-[#ef4444]";
    case "ROLLED_BACK":
      return "bg-[#f59e0b]";
    default:
      return "bg-[#62666d]";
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
}: IncidentInboxViewProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<QueueFilter>("ALL");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const pendingCount = useMemo(
    () => tickets.filter((t) => t.status === "PENDING").length,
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
    <div className="flex h-[calc(100vh-48px)] flex-col lg:flex-row">
      {/* LEFT PANE: Operations Incident Queue */}
      <aside className="flex w-full shrink-0 flex-col border-b border-white/[0.07] bg-[#0f1011] lg:w-[350px] lg:border-b-0 lg:border-r xl:w-[380px]">
        {/* Queue Search + New Ticket & Business Customize Actions */}
        <div className="space-y-2.5 border-b border-white/[0.07] p-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenBusinessSetup}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-2 py-1 text-[11px] text-[#d0d6e0] transition hover:border-[#10b981]/40 hover:text-[#f7f8f8]"
              title="Customize OpsPilot for your own company, currency, and tone"
            >
              <Building2 className="h-3 w-3 shrink-0 text-[#10b981]" />
              <span className="truncate font-medium">{businessProfile.companyName}</span>
              <span className="shrink-0 rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[9px] text-[#10b981]">
                {businessProfile.defaultCurrency}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              title="Test your own ticket or import CSV / JSON"
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#10b981]/15 px-2.5 py-1 text-[11px] font-medium text-[#10b981] transition hover:bg-[#10b981] hover:text-[#08090a]"
            >
              <Plus className="h-3 w-3" />
              New Ticket
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#62666d]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter queue by order, email, or message..."
              className="w-full rounded-md border border-white/[0.07] bg-[#08090a] py-1.5 pl-8 pr-2.5 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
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
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? "bg-[#222428] text-[#f7f8f8]"
                      : "text-[#8a8f98] hover:bg-[#191a1b] hover:text-[#d0d6e0]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10px] text-[#62666d]">{count}</span>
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
              className="flex w-full items-center justify-between rounded-md bg-[#10b981] px-3 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:opacity-70"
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
              <span className="font-mono text-[10px] opacity-80">5-Layer</span>
            </button>
          )}
        </div>

        {/* Scrollable Ticket List */}
        <div className="flex-1 divide-y divide-white/[0.05] overflow-y-auto">
          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#62666d]">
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
                  className={`block w-full px-3.5 py-3 text-left transition ${
                    isSelected ? "bg-[#191a1b]" : "hover:bg-[#191a1b]/55"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`h-1.5 w-1.5 rounded-full ${ticketDotColor(t.status)}`} />
                      <span className="font-mono text-[11px] text-[#8a8f98]">
                        {t.input.orderId ?? t.id}
                      </span>
                      {sev && (
                        <span
                          className={`rounded px-1 py-0.5 font-mono text-[9px] font-semibold ${
                            sev === "P0"
                              ? "bg-[#ef4444]/15 text-[#ef4444]"
                              : sev === "P1"
                                ? "bg-[#f59e0b]/15 text-[#f59e0b]"
                                : "bg-white/[0.06] text-[#8a8f98]"
                          }`}
                        >
                          {sev}
                        </span>
                      )}
                    </div>

                    <span
                      className={`font-mono text-[10px] ${
                        sla.urgent
                          ? "text-[#f59e0b]"
                          : sla.label === "SLA Met"
                            ? "text-[#10b981]"
                            : "text-[#62666d]"
                      }`}
                    >
                      {sla.label}
                    </span>
                  </div>

                  <div className="mt-1 truncate text-xs font-medium text-[#f7f8f8]">
                    {t.input.title}
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#62666d]">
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
      <div className="min-w-0 flex-1 overflow-y-auto bg-[#08090a]">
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
      </div>
    </div>
  );
}
