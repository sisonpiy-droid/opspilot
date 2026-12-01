"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileCode2,
  GitBranch,
  Lock,
  MessageSquare,
  Play,
  Radar,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  Webhook,
  Wrench,
  XCircle,
} from "lucide-react";
import { buildLinearTicketJson, buildPostMortemMarkdown } from "@/lib/agent/artifacts.ts";
import { downloadTextFile } from "@/lib/client/storage.ts";
import type {
  GuardrailStatus,
  QueueTicket,
  SeverityLevel,
  TriageSession,
} from "@/lib/agent/types.ts";
import { OtelSpanWaterfall } from "./OtelSpanWaterfall.tsx";
import { RemediationDagV3 } from "./RemediationDagV3.tsx";

interface IncidentDetailViewProps {
  ticket: QueueTicket | null;
  isRunning: boolean;
  isApproving: boolean;
  showTelemetry: boolean;
  onToggleTelemetry: () => void;
  onRunTicket: (ticket: QueueTicket) => void;
  onDecision: (payload: {
    decision: "APPROVE" | "REJECT" | "MODIFY" | "SIMULATE_ROLLBACK";
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
    targetActionId?: string;
  }) => void;
  onOpenWebhooks: () => void;
}

const GUARDRAIL_LAYERS: Array<{
  layer: 1 | 2 | 3 | 4 | 5;
  shortName: string;
  policy: string;
}> = [
  { layer: 1, shortName: "L1 Injection", policy: "POL-SEC-04" },
  { layer: 2, shortName: "L2 Idempotency", policy: "POL-FIN-02" },
  { layer: 3, shortName: "L3 Cap / Blast", policy: "POL-FIN-01" },
  { layer: 4, shortName: "L4 PII Strip", policy: "POL-PRIV-03" },
  { layer: 5, shortName: "L5 Velocity", policy: "POL-SEC-08" },
];

function severityPillClass(sev: SeverityLevel): string {
  switch (sev) {
    case "P0":
      return "border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]";
    case "P1":
      return "border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#f59e0b]";
    case "P2":
      return "border-white/[0.10] bg-[#191a1b] text-[#d0d6e0]";
    default:
      return "border-white/[0.07] bg-[#191a1b] text-[#8a8f98]";
  }
}

function statusMeta(status: TriageSession["status"]): { label: string; dot: string; text: string } {
  switch (status) {
    case "RESOLVED":
      return { label: "Auto-Resolved", dot: "bg-[#10b981]", text: "text-[#10b981]" };
    case "AWAITING_APPROVAL":
      return { label: "Awaiting Approval", dot: "bg-[#f59e0b]", text: "text-[#f59e0b]" };
    case "BLOCKED_SAFE":
      return { label: "Security Blocked", dot: "bg-[#ef4444]", text: "text-[#ef4444]" };
    case "ROLLED_BACK":
      return { label: "Rolled Back", dot: "bg-[#f59e0b]", text: "text-[#f59e0b]" };
    case "REJECTED":
      return { label: "Rejected", dot: "bg-[#8a8f98]", text: "text-[#8a8f98]" };
  }
}

function renderHighlightedReply(text: string) {
  const parts = text.split(/(\[REDACTED_[A-Z0-9_]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[REDACTED_[A-Z0-9_]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center gap-1 rounded border border-[#ef4444]/35 bg-[#ef4444]/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#ef4444]"
        >
          <Lock className="h-2.5 w-2.5" />
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function IncidentDetailView({
  ticket,
  isRunning,
  isApproving,
  showTelemetry,
  onToggleTelemetry,
  onRunTicket,
  onDecision,
  onOpenWebhooks,
}: IncidentDetailViewProps) {
  const [operatorName, setOperatorName] = useState("Priya Sharma (Ops Lead)");
  const [operatorNote, setOperatorNote] = useState(
    "Verified ledger diff & evidence pointers; authorized execution."
  );
  const [modifiedAmount, setModifiedAmount] = useState<string>("");
  const [expandedActionIds, setExpandedActionIds] = useState<Record<string, boolean>>({});
  const [expandedToolIds, setExpandedToolIds] = useState<Record<string, boolean>>({});
  const [selectedLayer, setSelectedLayer] = useState<number | null>(null);

  const session = ticket?.session ?? null;

  useEffect(() => {
    setExpandedActionIds({});
    setExpandedToolIds({});
    setSelectedLayer(null);
    if (session?.hitlPreview) {
      setModifiedAmount(String(session.hitlPreview.amount));
    }
  }, [session?.sessionId, ticket?.id]);

  if (!ticket) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center p-8 text-center">
        <Shield className="mb-3 h-7 w-7 text-[#62666d]" />
        <p className="text-sm font-medium text-[#d0d6e0]">No Incident Selected</p>
        <p className="mt-1 text-xs text-[#62666d]">
          Choose a ticket from the queue or import CSV/JSON tickets to start autonomous triage.
        </p>
      </div>
    );
  }

  // Pre-triage view for PENDING tickets in the queue
  if (!session) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#8a8f98]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#8a8f98]" />
                PENDING TRIAGE
              </span>
              <span className="text-[#62666d]">·</span>
              <span className="text-[#8a8f98]">{ticket.input.orderId ?? ticket.id}</span>
              <span className="rounded border border-white/[0.07] bg-[#191a1b] px-1.5 py-0.5 text-[10px] uppercase text-[#8a8f98]">
                {ticket.input.channel ?? "intercom"}
              </span>
            </div>
            <h1 className="mt-2 text-lg font-semibold tracking-tight text-[#f7f8f8]">
              {ticket.input.title}
            </h1>
            <p className="mt-1 font-mono text-xs text-[#8a8f98]">
              Requester: {ticket.input.customerEmail ?? "unknown"}
              {ticket.input.paymentId ? ` · Payment: ${ticket.input.paymentId}` : ""}
            </p>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => onRunTicket(ticket)}
            className="inline-flex items-center gap-2 rounded-md bg-[#10b981] px-4 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {isRunning ? "Triaging..." : "Run Autonomous Triage"}
          </button>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#62666d]">
            Inbound Escalation Payload
          </div>
          <p className="text-sm leading-relaxed text-[#d0d6e0]">{ticket.input.message}</p>
        </div>

        <div className="rounded-lg border border-white/[0.05] bg-[#0f1011]/60 p-4 text-xs text-[#8a8f98]">
          Running autonomous triage will invoke all 6 parallel investigation tools, correlate
          multi-customer blast radius, synthesize dry-run diffs &amp; rollback endpoints, and
          enforce your active 5-layer enterprise guardrail policy.
        </div>
      </div>
    );
  }

  const st = statusMeta(session.status);
  const currencySymbol = session.hitlPreview?.currency === "USD" ? "$" : "₹";

  const latestLayerStatus = (layer: 1 | 2 | 3 | 4 | 5): GuardrailStatus => {
    const matches = session.guardrailChecks.filter((c) => c.layer === layer);
    if (matches.some((m) => m.status === "BLOCKED")) return "BLOCKED";
    if (matches.some((m) => m.status === "HITL_GATE")) return "HITL_GATE";
    if (matches.some((m) => m.status === "REDACTED")) return "REDACTED";
    return "PASS";
  };

  const layerChecksToShow = selectedLayer
    ? session.guardrailChecks.filter((c) => c.layer === selectedLayer)
    : [];

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6">
      {/* =====================================================================
          1. TOP-PINNED INCIDENT HEADER
         ===================================================================== */}
      <div className="border-b border-white/[0.07] pb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${severityPillClass(session.classification.severity)}`}
              >
                {session.classification.severity}
              </span>
              <span className={`inline-flex items-center gap-1.5 font-medium ${st.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                {st.label}
              </span>
              <span className="text-[#62666d]">·</span>
              <span className="text-[#8a8f98]">{session.postMortem.incidentId}</span>
              <span className="text-[#62666d]">·</span>
              <span className="text-[#62666d]">{session.traceId}</span>
            </div>

            <h1 className="mt-2 text-lg font-semibold tracking-tight text-[#f7f8f8]">
              {session.input.title}
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#8a8f98]">
              <span className="inline-flex items-center gap-1">
                <Radar className="h-3 w-3 text-[#8a8f98]" />
                {session.blastRadius.affectedAccountsCount === 1
                  ? "Isolated (1 acct)"
                  : `${session.blastRadius.affectedAccountsCount} accts · ₹${session.blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk`}
              </span>
              <span className="text-[#62666d]">·</span>
              <span>Churn Risk {session.classification.churnRiskScore}/100</span>
              <span className="text-[#62666d]">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                SLA {session.classification.slaTargetMinutes}m · {session.metrics.totalLatencyMs}ms
              </span>
              <span className="text-[#62666d]">·</span>
              <span>{session.modelName ?? session.mode}</span>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTelemetry}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                showTelemetry
                  ? "border-[#10b981]/40 bg-[#10b981]/10 text-[#10b981]"
                  : "border-white/[0.08] bg-[#191a1b] text-[#d0d6e0] hover:bg-[#222428]"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              {showTelemetry ? "Hide OTel & DAG" : "OTel & DAG"}
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${session.postMortem.incidentId.toLowerCase()}-postmortem.md`,
                  buildPostMortemMarkdown(session),
                  "text/markdown"
                )
              }
              title="Export Blameless SEV Post-Mortem Markdown"
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1.5 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428]"
            >
              <Download className="h-3.5 w-3.5" />
              SEV .md
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${session.postMortem.incidentId.toLowerCase()}-linear.json`,
                  JSON.stringify(buildLinearTicketJson(session), null, 2),
                  "application/json"
                )
              }
              title="Export Linear Issue JSON"
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1.5 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428]"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Linear
            </button>

            <button
              type="button"
              onClick={onOpenWebhooks}
              title="Dispatch Escalation Webhook"
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1.5 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428]"
            >
              <Webhook className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => onRunTicket(ticket)}
              title="Re-run triage with active policy config"
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1.5 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRunning ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          2. INLINE HITL APPROVAL BAR (Pinned when paused)
         ===================================================================== */}
      {session.hitlPreview && (
        <div className="rounded-lg border border-[#f59e0b]/35 bg-[#191a1b] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
                <span className="font-mono text-xs font-semibold text-[#f59e0b]">
                  HUMAN APPROVAL REQUIRED · {session.hitlPreview.triggerRule}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#d0d6e0]">
                {session.hitlPreview.riskSummary}
              </p>
            </div>
            <div className="text-right font-mono">
              <div className="text-base font-semibold text-[#f7f8f8]">
                {currencySymbol}
                {session.hitlPreview.amount.toLocaleString("en-IN")}
              </div>
              <div className="text-[10px] text-[#8a8f98]">
                Cap: {currencySymbol}
                {session.hitlPreview.threshold.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          {/* Ledger Before -> After + Rollback Armed */}
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-md border border-white/[0.06] bg-[#0f1011] p-3 font-mono text-[11px] md:grid-cols-3">
            <div>
              <div className="text-[10px] text-[#62666d]">LEDGER BEFORE</div>
              <div className="mt-0.5 text-[#d0d6e0]">{session.hitlPreview.ledgerBefore}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#62666d]">LEDGER AFTER</div>
              <div className="mt-0.5 text-[#10b981]">{session.hitlPreview.ledgerAfter}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#62666d]">ARMED ROLLBACK</div>
              <div className="mt-0.5 truncate text-[#8a8f98]">
                {session.hitlPreview.rollbackPlan.rollbackMethod}{" "}
                {session.hitlPreview.rollbackPlan.rollbackEndpoint}
              </div>
            </div>
          </div>

          {/* Inline Controls */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Operator name"
              className="rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none md:col-span-3"
            />
            <input
              type="text"
              value={operatorNote}
              onChange={(e) => setOperatorNote(e.target.value)}
              placeholder="Audit rationale note..."
              className="rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none md:col-span-4"
            />
            <div className="flex items-center gap-1.5 md:col-span-5 md:justify-end">
              <input
                type="number"
                value={modifiedAmount}
                onChange={(e) => setModifiedAmount(e.target.value)}
                aria-label="Modified payout amount"
                className="w-24 rounded-md border border-white/[0.07] bg-[#08090a] px-2 py-1.5 font-mono text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none"
              />
              <button
                type="button"
                disabled={isApproving}
                onClick={() =>
                  onDecision({
                    decision: "APPROVE",
                    operatorName,
                    operatorNote,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md bg-[#10b981] px-3 py-1.5 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                disabled={isApproving || !Number(modifiedAmount)}
                onClick={() =>
                  onDecision({
                    decision: "MODIFY",
                    operatorName,
                    operatorNote,
                    modifiedAmount: Number(modifiedAmount),
                  })
                }
                className="rounded-md border border-white/[0.08] bg-[#222428] px-2.5 py-1.5 text-xs font-medium text-[#f7f8f8] transition hover:bg-[#2c2f34] disabled:opacity-50"
              >
                Modify
              </button>
              <button
                type="button"
                disabled={isApproving}
                onClick={() =>
                  onDecision({
                    decision: "REJECT",
                    operatorName,
                    operatorNote,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#ef4444]/35 bg-[#ef4444]/10 px-2.5 py-1.5 text-xs font-medium text-[#ef4444] transition hover:bg-[#ef4444]/20 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          3. EXECUTIVE BRIEF (Clean default workspace)
         ===================================================================== */}
      <div className="space-y-4">
        {/* Root Cause & 4-Step Causal Chain */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#62666d]">
            Executive Root Cause Brief
          </div>
          <p className="text-sm leading-relaxed text-[#f7f8f8]">{session.rootCause}</p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-4">
            {[
              { label: "1. Trigger", val: session.causalChain.trigger },
              { label: "2. Cascade", val: session.causalChain.cascadingFailure },
              { label: "3. Impact", val: session.causalChain.customerImpact },
              { label: "4. Blast Radius", val: session.causalChain.blastRadius },
            ].map((step) => (
              <div
                key={step.label}
                className="rounded-md border border-white/[0.05] bg-[#191a1b] p-3"
              >
                <div className="font-mono text-[10px] font-medium uppercase text-[#8a8f98]">
                  {step.label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#d0d6e0]">{step.val}</p>
              </div>
            ))}
          </div>
        </div>

        {/* 5-Layer Defense-in-Depth Strip */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#10b981]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#d0d6e0]">
                5-Layer Guardrail Verdict
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#62666d]">
              Click any layer to inspect rule evidence
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {GUARDRAIL_LAYERS.map((g) => {
              const status = latestLayerStatus(g.layer);
              const isSelected = selectedLayer === g.layer;
              const dot =
                status === "BLOCKED"
                  ? "bg-[#ef4444]"
                  : status === "HITL_GATE" || status === "REDACTED"
                    ? "bg-[#f59e0b]"
                    : "bg-[#10b981]";
              const statusText =
                status === "BLOCKED"
                  ? "text-[#ef4444]"
                  : status === "HITL_GATE" || status === "REDACTED"
                    ? "text-[#f59e0b]"
                    : "text-[#10b981]";

              return (
                <button
                  key={g.layer}
                  type="button"
                  onClick={() => setSelectedLayer(isSelected ? null : g.layer)}
                  className={`rounded-md border p-2.5 text-left transition ${
                    isSelected
                      ? "border-[#10b981]/50 bg-[#222428]"
                      : "border-white/[0.06] bg-[#191a1b] hover:bg-[#222428]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#f7f8f8]">{g.shortName}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                  </div>
                  <div className={`mt-1 font-mono text-[10px] font-medium ${statusText}`}>
                    {status}
                  </div>
                </button>
              );
            })}
          </div>

          {layerChecksToShow.length > 0 && (
            <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3">
              {layerChecksToShow.map((chk) => (
                <div
                  key={chk.id}
                  className="rounded-md border border-white/[0.05] bg-[#08090a] px-3 py-2 font-mono text-[11px] text-[#d0d6e0]"
                >
                  <span className="text-[#8a8f98]">[v{chk.planVersion} · {chk.status}]</span>{" "}
                  {chk.message}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Remediation Actions + Live Rollback */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#10b981]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#d0d6e0]">
                Remediation Actions ({session.actions.length})
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#62666d]">
              Plan v{session.planVersions}
              {session.plannerRetries > 0 ? ` · ${session.plannerRetries} self-correction retry` : ""}
            </span>
          </div>

          <div className="divide-y divide-white/[0.05] rounded-md border border-white/[0.05] bg-[#08090a]">
            {session.actions.map((action) => {
              const isExpanded = Boolean(expandedActionIds[action.id]);
              const canRollback = action.status === "EXECUTED" && action.rollbackPlan.supported;
              const statusDot =
                action.status === "EXECUTED"
                  ? "bg-[#10b981]"
                  : action.status === "BLOCKED" || action.status === "REJECTED"
                    ? "bg-[#ef4444]"
                    : "bg-[#f59e0b]";

              return (
                <div key={action.id} className="p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedActionIds((prev) => ({ ...prev, [action.id]: !prev[action.id] }))
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#62666d]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#62666d]" />
                      )}
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`} />
                      <span className="truncate text-xs font-medium text-[#f7f8f8]">
                        {action.title}
                      </span>
                      <span className="rounded border border-white/[0.06] bg-[#191a1b] px-1.5 py-0.5 font-mono text-[10px] text-[#8a8f98]">
                        {action.tool}
                      </span>
                      <span className="font-mono text-[10px] text-[#62666d]">
                        v{action.planVersion}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-[#8a8f98]">{action.status}</span>
                      {canRollback && (
                        <button
                          type="button"
                          disabled={isApproving}
                          onClick={() =>
                            onDecision({
                              decision: "SIMULATE_ROLLBACK",
                              operatorName,
                              operatorNote: `Operator rollback triggered on ${action.tool}.`,
                              targetActionId: action.id,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#f59e0b] transition hover:bg-[#f59e0b]/20 disabled:opacity-40"
                        >
                          <Undo2 className="h-3 w-3" />
                          Simulate Rollback
                        </button>
                      )}
                    </div>
                  </div>

                  {action.guardrailNote && (
                    <div className="mt-1.5 pl-6 font-mono text-[11px] text-[#8a8f98]">
                      {action.guardrailNote}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 pl-6 md:grid-cols-2">
                      <div className="rounded border border-white/[0.06] bg-[#0f1011] p-2.5">
                        <div className="mb-1 font-mono text-[10px] uppercase text-[#62666d]">
                          Pre-Flight Dry-Run Diff · {action.dryRunDiff.resource}
                        </div>
                        <pre className="overflow-x-auto font-mono text-[10px] text-[#8a8f98]">
                          {JSON.stringify(
                            { before: action.dryRunDiff.before, after: action.dryRunDiff.after },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                      <div className="rounded border border-white/[0.06] bg-[#0f1011] p-2.5">
                        <div className="mb-1 font-mono text-[10px] uppercase text-[#62666d]">
                          {action.rollbackReceipt ? "Rollback Receipt" : "Armed Rollback Plan"}
                        </div>
                        <pre className="overflow-x-auto font-mono text-[10px] text-[#8a8f98]">
                          {JSON.stringify(
                            action.rollbackReceipt ?? {
                              action: action.rollbackPlan.rollbackAction,
                              endpoint: `${action.rollbackPlan.rollbackMethod} ${action.rollbackPlan.rollbackEndpoint}`,
                              executionReceipt: action.executionReceipt ?? null,
                            },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Sanitized Customer Reply Preview */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#10b981]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#d0d6e0]">
                Sanitized Customer Communication ({session.customerReply.channel})
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#8a8f98]">
              {session.metrics.piiRedactedCount > 0
                ? `${session.metrics.piiRedactedCount} PII token(s) redacted`
                : "PII verified clean"}
            </span>
          </div>
          <div className="whitespace-pre-wrap rounded-md border border-white/[0.05] bg-[#08090a] p-3 text-xs leading-relaxed text-[#d0d6e0]">
            {renderHighlightedReply(session.customerReply.finalReply)}
          </div>
        </div>
      </div>

      {/* =====================================================================
          4. 1-CLICK EXPANSION: OPENTELEMETRY WATERFALL + 7-NODE DAG + TOOLS
         ===================================================================== */}
      {showTelemetry ? (
        <div className="space-y-4">
          <OtelSpanWaterfall session={session} />
          <RemediationDagV3 session={session} />

          {/* 6-Tool Parallel Investigation Evidence */}
          <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#10b981]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#d0d6e0]">
                  6-Tool Parallel Investigation Evidence
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#62666d]">
                Promise.all parallel execution
              </span>
            </div>

            <div className="divide-y divide-white/[0.05] rounded-md border border-white/[0.05] bg-[#08090a]">
              {session.toolCalls.map((tc) => {
                const open = Boolean(expandedToolIds[tc.id]);
                return (
                  <div key={tc.id} className="p-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedToolIds((prev) => ({ ...prev, [tc.id]: !prev[tc.id] }))
                      }
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#62666d]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[#62666d]" />
                        )}
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            tc.status === "WARN" ? "bg-[#f59e0b]" : "bg-[#10b981]"
                          }`}
                        />
                        <span className="font-mono text-xs text-[#f7f8f8]">{tc.tool}</span>
                        <span className="truncate font-mono text-[10px] text-[#62666d]">
                          {tc.evidenceTag}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#8a8f98]">
                        {tc.latencyMs}ms
                      </span>
                    </button>
                    {open && (
                      <pre className="mt-2.5 ml-6 max-h-56 overflow-auto rounded border border-white/[0.05] bg-[#0f1011] p-2.5 font-mono text-[10px] text-[#8a8f98]">
                        {JSON.stringify({ request: tc.request, response: tc.response }, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggleTelemetry}
          className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-[#0f1011] px-4 py-3 text-left transition hover:bg-[#191a1b]"
        >
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-[#10b981]" />
            <div>
              <div className="text-xs font-medium text-[#f7f8f8]">
                Expand OpenTelemetry Span Waterfall &amp; 7-Node Remediation DAG
              </div>
              <div className="font-mono text-[11px] text-[#62666d]">
                {session.traceId} · {session.otelSpans?.length ?? 14} spans · 6 tool responses ·{" "}
                {session.metrics.totalTokens} tokens (${session.metrics.estimatedCostUsd.toFixed(5)})
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#8a8f98]" />
        </button>
      )}
    </div>
  );
}
