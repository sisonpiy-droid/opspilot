"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, FileJson, FileText, Search, ShieldCheck } from "lucide-react";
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
    return "bg-[#EF4444]";
  }
  if (
    status === "AWAITING_APPROVAL" ||
    status === "HITL_GATE" ||
    status === "ROLLED_BACK" ||
    status === "REDACTED"
  ) {
    return "bg-[#F59E0B]";
  }
  return "bg-[#22C55E]";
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

  const handleExportMarkdownReport = () => {
    const exportedAt = new Date().toISOString();
    const guardrailCount = filtered.filter((e) => e.eventType === "GUARDRAIL_INTERVENTION").length;
    const hitlApproveCount = filtered.filter((e) => e.eventType === "HITL_APPROVE").length;
    const hitlModifyCount = filtered.filter((e) => e.eventType === "HITL_MODIFY").length;
    const hitlRejectCount = filtered.filter((e) => e.eventType === "HITL_REJECT").length;
    const piiRedactedEvents = filtered.filter(
      (e) => e.status === "REDACTED" || /pii|redacted/i.test(e.summary)
    ).length;
    const triageRuns = filtered.filter((e) => e.eventType === "TRIAGE_RUN").length;

    const lines: string[] = [
      "# OpsPilot Compliance Audit Report",
      "",
      `- **Exported At (UTC):** ${exportedAt}`,
      `- **Persisted Events Included:** ${filtered.length} (Filter: \`${filterType}\`)`,
      `- **Direct Payment / Refund Execution:** \`executionPermitted: false\` (PERMANENT INVARIANT)`,
      `- **Deterministic Guardrails Active:** L1 Prompt-Injection, L2 Idempotency, L3 Monetary/Blast HITL, L4 PII Redaction, L5 Fraud Velocity`,
      "",
      "## Executive Summary (Persisted Workspace Telemetry)",
      "",
      "| Metric | Count |",
      "| --- | ---: |",
      `| Triage Runs Recorded | ${triageRuns} |`,
      `| Guardrail Interventions | ${guardrailCount} |`,
      `| PII Redaction Events | ${piiRedactedEvents} |`,
      `| HITL Approvals | ${hitlApproveCount} |`,
      `| HITL Modifications | ${hitlModifyCount} |`,
      `| HITL Rejections | ${hitlRejectCount} |`,
      "",
      "## Chronological Audit Ledger",
      "",
    ];

    if (filtered.length === 0) {
      lines.push("_No persisted audit events match the current filter._");
    } else {
      lines.push("| Timestamp (UTC) | Event | Status | Actor | Trace / Ref | Summary |");
      lines.push("| --- | --- | --- | --- | --- | --- |");
      for (const e of filtered) {
        const ref = e.traceId ?? e.sessionId ?? e.ticketId ?? "—";
        const safeSummary = e.summary.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
        lines.push(
          `| ${e.timestamp.replace("T", " ").slice(0, 19)}Z | \`${e.eventType}\` | ${e.status} | ${e.actor} | \`${ref}\` | ${safeSummary} |`
        );
      }
    }

    lines.push(
      "",
      "---",
      "_Attestation: Generated directly from OpsPilot append-only audit state. Zero fabricated entries; `executionPermitted: false`._"
    );

    downloadTextFile(
      `opspilot-compliance-audit-report-${exportedAt.slice(0, 10)}.md`,
      lines.join("\n"),
      "text/markdown;charset=utf-8"
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Compliance Audit Ledger
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-0.5 font-mono text-[10px] font-medium text-[#A1A8B3]">
              <ShieldCheck className="h-3 w-3 text-[#22C55E]" />
              APPEND-ONLY · {entries.length} EVENTS
            </span>
          </div>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Every triage run, guardrail verdict, HITL decision, rollback, and webhook dispatch is recorded for SOC2/ISO compliance export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportMarkdownReport}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA]"
          >
            <FileText className="h-3.5 w-3.5 text-[#60A5FA]" />
            Export Audit Report (MD)
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#323946] hover:bg-[#1A1F28]"
          >
            <FileJson className="h-3.5 w-3.5 text-[#A1A8B3]" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Compliance CSV
          </button>
        </div>
      </div>

      {/* Search + Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by trace ID, session ID, actor, status, or summary..."
            className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] py-1.5 pl-9 pr-3 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterType(f.id)}
              className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                filterType === f.id
                  ? "border-[#2563EB] bg-[#2563EB]/15 text-[#F3F4F6]"
                  : "border-[#242934] bg-[#13161C] text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="overflow-hidden rounded-[6px] border border-[#242934] bg-[#13161C]">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#6E7685]">
            No audit entries match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242934] bg-[#090B0E] font-mono text-[10px] uppercase text-[#6E7685]">
                  <th className="w-7 px-3 py-2.5" />
                  <th className="py-2.5 pr-3">Timestamp</th>
                  <th className="py-2.5 pr-3">Event</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Actor</th>
                  <th className="py-2.5 pr-3">Trace / Ref</th>
                  <th className="py-2.5 pr-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242934]">
                {filtered.map((entry) => {
                  const isOpen = expandedId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        className="cursor-pointer transition-colors hover:bg-[#1A1F28]"
                      >
                        <td className="px-3 py-2.5 text-[#6E7685]">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[#60A5FA]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] tabular-nums text-[#A1A8B3]">
                          {entry.timestamp.replace("T", " ").slice(0, 19)}Z
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[10px] text-[#F3F4F6]">
                          {entry.eventType}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#F3F4F6]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusDotColor(entry.status)}`}
                            />
                            {entry.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-[#A1A8B3]">
                          {entry.actor}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] text-[#6E7685]">
                          {entry.traceId ?? entry.sessionId ?? entry.ticketId ?? "—"}
                        </td>
                        <td className="max-w-md truncate py-2.5 pr-4 text-[#F3F4F6]">
                          {entry.summary}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#090B0E]">
                          <td colSpan={7} className="px-8 py-3">
                            <pre className="overflow-x-auto rounded-[4px] border border-[#242934] bg-[#13161C] p-3 font-mono text-[11px] text-[#A1A8B3]">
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
