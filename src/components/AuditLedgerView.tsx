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
    return "bg-[#F43F5E]";
  }
  if (
    status === "AWAITING_APPROVAL" ||
    status === "HITL_GATE" ||
    status === "ROLLED_BACK" ||
    status === "REDACTED"
  ) {
    return "bg-[#F59E0B]";
  }
  return "bg-[#10B981]";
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/15 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-100">
              Immutable Compliance Audit Ledger
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              APPEND-ONLY · {entries.length} EVENTS
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Every triage run, guardrail verdict, HITL Approve/Modify/Reject decision, rollback, and
            webhook dispatch is persisted locally for SOC2/ISO compliance export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#0B1116] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/35 hover:bg-[#101820] hover:text-slate-100"
          >
            <FileJson className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Compliance CSV
          </button>
        </div>
      </div>

      {/* Search + Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by trace ID, session ID, actor, status, or summary..."
            className="w-full rounded-md border border-slate-800/90 bg-[#0B1116] py-1.5 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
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
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-800/90 bg-[#0B1116] text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="tactical-card overflow-hidden rounded-lg">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No audit entries match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/90 bg-[#070C10]/80 font-mono text-[10px] uppercase text-slate-500">
                  <th className="w-7 px-3 py-2.5" />
                  <th className="py-2.5 pr-3">Timestamp</th>
                  <th className="py-2.5 pr-3">Event</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Actor</th>
                  <th className="py-2.5 pr-3">Trace / Ref</th>
                  <th className="py-2.5 pr-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((entry) => {
                  const isOpen = expandedId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        className="cursor-pointer transition hover:bg-[#101820]"
                      >
                        <td className="px-3 py-2.5 text-slate-500">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-400">
                          {entry.timestamp.replace("T", " ").slice(0, 19)}Z
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[10px] text-slate-200">
                          {entry.eventType}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-100">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(entry.status)}`}
                            />
                            {entry.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-slate-400">
                          {entry.actor}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                          {entry.traceId ?? entry.sessionId ?? entry.ticketId ?? "—"}
                        </td>
                        <td className="max-w-md truncate py-2.5 pr-4 text-slate-200">
                          {entry.summary}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#070C10]">
                          <td colSpan={7} className="px-8 py-3">
                            <pre className="overflow-x-auto rounded border border-slate-800/90 bg-[#0B1116] p-3 font-mono text-[11px] text-slate-300">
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
