"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, FileJson, Search, ShieldCheck } from "lucide-react";
import { auditEntriesToCsv, downloadTextFile } from "@/lib/client/storage.ts";
import type { AuditEventType, AuditLogEntry } from "@/lib/agent/types.ts";

interface AuditLedgerViewProps {
  entries: AuditLogEntry[];
}

const FILTERS: Array<{ id: "ALL" | AuditEventType; label: string }> = [
  { id: "ALL", label: "All Events" },
  { id: "TRIAGE_RUN", label: "Triage Runs" },
  { id: "GUARDRAIL_INTERVENTION", label: "Guardrails" },
  { id: "HITL_APPROVE", label: "HITL Approve" },
  { id: "HITL_MODIFY", label: "HITL Modify" },
  { id: "HITL_REJECT", label: "HITL Reject" },
  { id: "ROLLBACK", label: "Rollbacks" },
  { id: "WEBHOOK_DISPATCH", label: "Webhooks" },
  { id: "POLICY_UPDATE", label: "Policies" },
];

function statusDotColor(status: string): string {
  if (
    status === "BLOCKED" ||
    status === "BLOCKED_SAFE" ||
    status === "BLOCKED_SSRF" ||
    status === "REJECTED" ||
    status === "FAILED"
  ) {
    return "bg-[#ef4444]";
  }
  if (
    status === "AWAITING_APPROVAL" ||
    status === "HITL_GATE" ||
    status === "ROLLED_BACK" ||
    status === "REDACTED"
  ) {
    return "bg-[#f59e0b]";
  }
  return "bg-[#10b981]";
}

export function AuditLedgerView({ entries }: AuditLedgerViewProps) {
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | AuditEventType>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (filterType !== "ALL" && e.eventType !== filterType) return false;
      if (!q) return true;
      return (
        e.summary.toLowerCase().includes(q) ||
        e.actor.toLowerCase().includes(q) ||
        e.status.toLowerCase().includes(q) ||
        (e.sessionId && e.sessionId.toLowerCase().includes(q)) ||
        (e.traceId && e.traceId.toLowerCase().includes(q)) ||
        (e.ticketId && e.ticketId.toLowerCase().includes(q))
      );
    });
  }, [entries, filterType, query]);

  const handleExportCsv = () => {
    downloadTextFile(
      `opspilot-audit-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      auditEntriesToCsv(filtered),
      "text/csv;charset=utf-8"
    );
  };

  const handleExportJson = () => {
    downloadTextFile(
      `opspilot-audit-ledger-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          totalEvents: filtered.length,
          events: filtered,
        },
        null,
        2
      ),
      "application/json"
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
              Immutable Compliance Audit Ledger
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-white/[0.07] bg-[#191a1b] px-2 py-0.5 font-mono text-[10px] text-[#8a8f98]">
              <ShieldCheck className="h-3 w-3 text-[#10b981]" />
              APPEND-ONLY · {entries.length} EVENTS
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8a8f98]">
            Every triage run, guardrail verdict, HITL Approve/Modify/Reject decision, rollback, and
            webhook dispatch is persisted locally for SOC2/ISO compliance export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-3 py-1.5 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428] hover:text-[#f7f8f8]"
          >
            <FileJson className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-3 py-1.5 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Compliance CSV
          </button>
        </div>
      </div>

      {/* Search + Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#62666d]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by trace ID, session ID, actor, status, or summary..."
            className="w-full rounded-md border border-white/[0.07] bg-[#0f1011] py-1.5 pl-9 pr-3 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterType(f.id)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                filterType === f.id
                  ? "border-[#10b981]/40 bg-[#10b981]/10 text-[#10b981]"
                  : "border-white/[0.06] bg-[#0f1011] text-[#8a8f98] hover:text-[#d0d6e0]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="overflow-hidden rounded-lg border border-white/[0.07] bg-[#0f1011]">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#62666d]">
            No audit entries match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase text-[#62666d]">
                  <th className="w-7 px-3 py-2.5" />
                  <th className="py-2.5 pr-3">Timestamp</th>
                  <th className="py-2.5 pr-3">Event</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Actor</th>
                  <th className="py-2.5 pr-3">Trace / Ref</th>
                  <th className="py-2.5 pr-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((entry) => {
                  const isOpen = expandedId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        className="cursor-pointer transition hover:bg-[#191a1b]"
                      >
                        <td className="px-3 py-2.5 text-[#62666d]">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] text-[#8a8f98]">
                          {entry.timestamp.replace("T", " ").slice(0, 19)}Z
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[10px] text-[#d0d6e0]">
                          {entry.eventType}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#f7f8f8]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(entry.status)}`}
                            />
                            {entry.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-[#8a8f98]">
                          {entry.actor}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] text-[#62666d]">
                          {entry.traceId ?? entry.sessionId ?? entry.ticketId ?? "—"}
                        </td>
                        <td className="max-w-md truncate py-2.5 pr-4 text-[#d0d6e0]">
                          {entry.summary}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#08090a]">
                          <td colSpan={7} className="px-8 py-3">
                            <pre className="overflow-x-auto rounded border border-white/[0.06] bg-[#0f1011] p-3 font-mono text-[11px] text-[#8a8f98]">
                              {JSON.stringify(
                                {
                                  id: entry.id,
                                  timestamp: entry.timestamp,
                                  eventType: entry.eventType,
                                  actor: entry.actor,
                                  ticketId: entry.ticketId,
                                  sessionId: entry.sessionId,
                                  traceId: entry.traceId,
                                  severity: entry.severity,
                                  status: entry.status,
                                  summary: entry.summary,
                                  metadata: entry.metadata ?? {},
                                },
                                null,
                                2
                              )}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
