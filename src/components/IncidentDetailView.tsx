"use client";

import React, { useEffect, useRef, useState } from "react";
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
import { gsap, prefersReducedMotion } from "@/lib/gsap.ts";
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
      return "border-rose-500/40 bg-rose-500/15 text-rose-400";
    case "P1":
      return "border-amber-500/40 bg-amber-500/15 text-amber-400";
    case "P2":
      return "border-cyan-500/30 bg-cyan-500/10 text-cyan-300";
    default:
      return "border-slate-700 bg-[#101820] text-slate-300";
  }
}

function statusMeta(status: TriageSession["status"]): { label: string; dot: string; text: string } {
  switch (status) {
    case "RESOLVED":
      return { label: "Auto-Resolved", dot: "bg-[#10B981]", text: "text-emerald-400" };
    case "AWAITING_APPROVAL":
      return { label: "Awaiting Approval", dot: "bg-[#F59E0B]", text: "text-amber-400" };
    case "BLOCKED_SAFE":
      return { label: "Security Blocked", dot: "bg-[#F43F5E]", text: "text-rose-400" };
    case "ROLLED_BACK":
      return { label: "Rolled Back", dot: "bg-[#06B6D4]", text: "text-cyan-400" };
    case "REJECTED":
      return { label: "Rejected", dot: "bg-slate-400", text: "text-slate-400" };
  }
}

function renderHighlightedReply(text: string) {
  const parts = text.split(/(\[REDACTED_[A-Z0-9_]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[REDACTED_[A-Z0-9_]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-rose-400"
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
  const detailRef = useRef<HTMLDivElement>(null);

  const session = ticket?.session ?? null;

  useEffect(() => {
    setExpandedActionIds({});
    setExpandedToolIds({});
    setSelectedLayer(null);
    if (session?.hitlPreview) {
      setModifiedAmount(String(session.hitlPreview.amount));
    }
  }, [session?.sessionId, ticket?.id]);

  // Subtle non-opacity tactical panel settle on ticket/session change
  useEffect(() => {
    const el = detailRef.current;
    if (!el || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".detail-panel",
        { y: 4 },
        {
          y: 0,
          duration: 0.22,
          stagger: 0.03,
          ease: "power2.out",
          clearProps: "transform",
        }
      );
    }, detailRef);
    return () => ctx.revert();
  }, [ticket?.id, session?.sessionId]);

  if (!ticket) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center p-8 text-center">
        <Shield className="mb-3 h-7 w-7 text-slate-600" />
        <p className="font-display text-sm font-semibold text-slate-200">No Incident Selected</p>
        <p className="mt-1 text-xs text-slate-500">
          Choose a ticket from the queue or import CSV/JSON tickets to start autonomous triage.
        </p>
      </div>
    );
  }

  // Pre-triage view for PENDING tickets in the queue
  if (!session) {
    return (
      <div ref={detailRef} className="mx-auto max-w-4xl space-y-5 p-6">
        <div className="detail-panel flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/90 pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                PENDING TRIAGE
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">{ticket.input.orderId ?? ticket.id}</span>
              <span className="rounded border border-slate-800 bg-[#0B1116] px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                {ticket.input.channel ?? "intercom"}
              </span>
            </div>
            <h1 className="mt-2 font-display text-lg font-bold tracking-tight text-slate-50">
              {ticket.input.title}
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-400">
              Requester: {ticket.input.customerEmail ?? "unknown"}
              {ticket.input.paymentId ? ` · Payment: ${ticket.input.paymentId}` : ""}
            </p>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => onRunTicket(ticket)}
            className="inline-flex items-center gap-2 rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {isRunning ? "Triaging..." : "Run Autonomous Triage"}
          </button>
        </div>

        <div className="detail-panel tactical-card rounded-lg p-5">
          <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Inbound Escalation Payload
          </div>
          <p className="text-sm leading-relaxed text-slate-200">{ticket.input.message}</p>
        </div>

        <div className="detail-panel rounded-lg border border-slate-800/80 bg-[#0B1116]/75 p-4 text-xs text-slate-400">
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
    <div ref={detailRef} className="mx-auto max-w-5xl space-y-5 p-6">
      {/* =====================================================================
          1. TOP-PINNED INCIDENT HEADER
         ===================================================================== */}
      <div className="detail-panel border-b border-slate-800/90 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${severityPillClass(session.classification.severity)}`}
              >
                {session.classification.severity}
              </span>
              <span className={`inline-flex items-center gap-1.5 font-semibold ${st.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                {st.label}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">{session.postMortem.incidentId}</span>
              <span className="text-slate-600">·</span>
              <span className="text-cyan-400/90">{session.traceId}</span>
            </div>

            <h1 className="mt-2 font-display text-lg font-bold tracking-tight text-slate-50">
              {session.input.title}
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Radar className="h-3 w-3 text-cyan-400" />
                {session.blastRadius.affectedAccountsCount === 1
                  ? "Isolated (1 acct)"
                  : `${session.blastRadius.affectedAccountsCount} accts · ₹${session.blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk`}
              </span>
              <span className="text-slate-700">·</span>
              <span>Churn Risk {session.classification.churnRiskScore}/100</span>
              <span className="text-slate-700">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3 text-emerald-400" />
                SLA {session.classification.slaTargetMinutes}m · {session.metrics.totalLatencyMs}ms
              </span>
              <span className="text-slate-700">·</span>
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
                  ? "border-cyan-500/45 bg-cyan-500/15 text-cyan-300"
                  : "border-slate-800 bg-[#0B1116] text-slate-200 hover:border-emerald-500/35 hover:bg-[#101820]"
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
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/35 hover:bg-[#101820]"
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
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/35 hover:bg-[#101820]"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Linear
            </button>

            <button
              type="button"
              onClick={onOpenWebhooks}
              title="Dispatch Escalation Webhook"
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/35 hover:bg-[#101820]"
            >
              <Webhook className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => onRunTicket(ticket)}
              title="Re-run triage with active policy config"
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/35 hover:bg-[#101820] disabled:opacity-50"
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
        <div className="detail-panel tactical-card-amber rounded-lg p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="font-mono text-xs font-bold text-amber-400">
                  HUMAN APPROVAL REQUIRED · {session.hitlPreview.triggerRule}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                {session.hitlPreview.riskSummary}
              </p>
            </div>
            <div className="text-right font-mono">
              <div className="font-display text-lg font-bold tabular-nums text-slate-50">
                {currencySymbol}
                {session.hitlPreview.amount.toLocaleString("en-IN")}
              </div>
              <div className="text-[10px] text-slate-400">
                Cap: {currencySymbol}
                {session.hitlPreview.threshold.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          {/* Ledger Before -> After + Rollback Armed */}
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-md border border-slate-800 bg-[#070C10] p-3 font-mono text-[11px] md:grid-cols-3">
            <div>
              <div className="text-[10px] text-slate-500">LEDGER BEFORE</div>
              <div className="mt-0.5 text-slate-200">{session.hitlPreview.ledgerBefore}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">LEDGER AFTER</div>
              <div className="mt-0.5 text-emerald-400">{session.hitlPreview.ledgerAfter}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">ARMED ROLLBACK</div>
              <div className="mt-0.5 truncate text-cyan-400">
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
              className="rounded-md border border-slate-800 bg-[#05080B] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none md:col-span-3"
            />
            <input
              type="text"
              value={operatorNote}
              onChange={(e) => setOperatorNote(e.target.value)}
              placeholder="Audit rationale note..."
              className="rounded-md border border-slate-800 bg-[#05080B] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none md:col-span-4"
            />
            <div className="flex items-center gap-1.5 md:col-span-5 md:justify-end">
              <input
                type="number"
                value={modifiedAmount}
                onChange={(e) => setModifiedAmount(e.target.value)}
                aria-label="Modified payout amount"
                className="w-24 rounded-md border border-slate-800 bg-[#05080B] px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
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
                className="inline-flex items-center gap-1 rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400 disabled:opacity-50"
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
                className="rounded-md border border-slate-700 bg-[#101820] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-[#15202B] disabled:opacity-50"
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
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/25 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          3. EXECUTIVE BRIEF (Tactical Carbon Cards)
         ===================================================================== */}
      <div className="space-y-4">
        {/* Root Cause & 4-Step Causal Chain */}
        <div className="detail-panel tactical-card rounded-lg p-4">
          <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            Executive Root Cause Brief
          </div>
          <p className="text-sm leading-relaxed text-slate-100">{session.rootCause}</p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-4">
            {[
              { label: "1. Trigger", val: session.causalChain.trigger },
              { label: "2. Cascade", val: session.causalChain.cascadingFailure },
              { label: "3. Impact", val: session.causalChain.customerImpact },
              { label: "4. Blast Radius", val: session.causalChain.blastRadius },
            ].map((step) => (
              <div
                key={step.label}
                className="rounded-md border border-slate-800/90 bg-[#070C10] p-3"
              >
                <div className="font-mono text-[10px] font-semibold uppercase text-cyan-400/90">
                  {step.label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{step.val}</p>
              </div>
            ))}
          </div>
        </div>

        {/* 5-Layer Defense-in-Depth Strip */}
        <div className="detail-panel tactical-card rounded-lg p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
                5-Layer Guardrail Verdict
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              Click any layer to inspect rule evidence
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {GUARDRAIL_LAYERS.map((g) => {
              const status = latestLayerStatus(g.layer);
              const isSelected = selectedLayer === g.layer;
              const dot =
                status === "BLOCKED"
                  ? "bg-[#F43F5E]"
                  : status === "HITL_GATE" || status === "REDACTED"
                    ? "bg-[#F59E0B]"
                    : "bg-[#10B981]";
              const statusText =
                status === "BLOCKED"
                  ? "text-rose-400"
                  : status === "HITL_GATE" || status === "REDACTED"
                    ? "text-amber-400"
                    : "text-emerald-400";

              return (
                <button
                  key={g.layer}
                  type="button"
                  onClick={() => setSelectedLayer(isSelected ? null : g.layer)}
                  className={`rounded-md border p-2.5 text-left transition ${
                    isSelected
                      ? "border-emerald-500/50 bg-[#101820]"
                      : "border-slate-800/90 bg-[#070C10] hover:border-slate-700 hover:bg-[#101820]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">{g.shortName}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                  </div>
                  <div className={`mt-1 font-mono text-[10px] font-semibold ${statusText}`}>
                    {status}
                  </div>
                </button>
              );
            })}
          </div>

          {layerChecksToShow.length > 0 && (
            <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-3">
              {layerChecksToShow.map((chk) => (
                <div
                  key={chk.id}
                  className="rounded-md border border-slate-800/80 bg-[#05080B] px-3 py-2 font-mono text-[11px] text-slate-200"
                >
                  <span className="text-cyan-400">[v{chk.planVersion} · {chk.status}]</span>{" "}
                  {chk.message}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Remediation Actions + Live Rollback */}
        <div className="detail-panel tactical-card rounded-lg p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-emerald-400" />
              <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
                Remediation Actions ({session.actions.length})
              </span>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              Plan v{session.planVersions}
              {session.plannerRetries > 0 ? ` · ${session.plannerRetries} self-correction retry` : ""}
            </span>
          </div>

          <div className="divide-y divide-slate-800/70 rounded-md border border-slate-800/90 bg-[#070C10]">
            {session.actions.map((action) => {
              const isExpanded = Boolean(expandedActionIds[action.id]);
              const canRollback = action.status === "EXECUTED" && action.rollbackPlan.supported;
              const statusDot =
                action.status === "EXECUTED"
                  ? "bg-[#10B981]"
                  : action.status === "BLOCKED" || action.status === "REJECTED"
                    ? "bg-[#F43F5E]"
                    : action.status === "ROLLED_BACK"
                      ? "bg-[#06B6D4]"
                      : "bg-[#F59E0B]";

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
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      )}
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`} />
                      <span className="truncate text-xs font-medium text-slate-100">
                        {action.title}
                      </span>
                      <span className="rounded border border-slate-800 bg-[#0B1116] px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                        {action.tool}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        v{action.planVersion}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-400">{action.status}</span>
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
                          className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-400 transition hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          <Undo2 className="h-3 w-3" />
                          Simulate Rollback
                        </button>
                      )}
                    </div>
                  </div>

                  {action.guardrailNote && (
                    <div className="mt-1.5 pl-6 font-mono text-[11px] text-slate-400">
                      {action.guardrailNote}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 pl-6 md:grid-cols-2">
                      <div className="rounded border border-slate-800 bg-[#0B1116] p-2.5">
                        <div className="mb-1 font-mono text-[10px] uppercase text-slate-500">
                          Pre-Flight Dry-Run Diff · {action.dryRunDiff.resource}
                        </div>
                        <pre className="overflow-x-auto font-mono text-[10px] text-slate-300">
                          {JSON.stringify(
                            { before: action.dryRunDiff.before, after: action.dryRunDiff.after },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                      <div className="rounded border border-slate-800 bg-[#0B1116] p-2.5">
                        <div className="mb-1 font-mono text-[10px] uppercase text-slate-500">
                          {action.rollbackReceipt ? "Rollback Receipt" : "Armed Rollback Plan"}
                        </div>
                        <pre className="overflow-x-auto font-mono text-[10px] text-slate-300">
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
        <div className="detail-panel tactical-card rounded-lg p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-emerald-400" />
              <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
                Sanitized Customer Communication ({session.customerReply.channel})
              </span>
            </div>
            <span className="font-mono text-[10px] text-emerald-400">
              {session.metrics.piiRedactedCount > 0
                ? `${session.metrics.piiRedactedCount} PII token(s) redacted`
                : "PII verified clean"}
            </span>
          </div>
          <div className="whitespace-pre-wrap rounded-md border border-slate-800/90 bg-[#070C10] p-3 text-xs leading-relaxed text-slate-200">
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
          <div className="tactical-card-cyan rounded-lg p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-cyan-400" />
                <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
                  6-Tool Parallel Investigation Evidence
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                Promise.all parallel execution
              </span>
            </div>

            <div className="divide-y divide-slate-800/70 rounded-md border border-slate-800/90 bg-[#070C10]">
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
                          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                        )}
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            tc.status === "WARN" ? "bg-[#F59E0B]" : "bg-[#10B981]"
                          }`}
                        />
                        <span className="font-mono text-xs text-slate-100">{tc.tool}</span>
                        <span className="truncate font-mono text-[10px] text-slate-500">
                          {tc.evidenceTag}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-cyan-400">
                        {tc.latencyMs}ms
                      </span>
                    </button>
                    {open && (
                      <pre className="mt-2.5 ml-6 max-h-56 overflow-auto rounded border border-slate-800 bg-[#0B1116] p-2.5 font-mono text-[10px] text-slate-300">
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
          className="detail-panel tactical-card-cyan flex w-full items-center justify-between rounded-lg px-4 py-3 text-left transition hover:bg-[#101820]"
        >
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-cyan-400" />
            <div>
              <div className="font-display text-xs font-semibold text-slate-100">
                Expand OpenTelemetry Span Waterfall &amp; 7-Node Remediation DAG
              </div>
              <div className="font-mono text-[11px] text-slate-400">
                {session.traceId} · {session.otelSpans?.length ?? 14} spans · 6 tool responses ·{" "}
                {session.metrics.totalTokens} tokens (${session.metrics.estimatedCostUsd.toFixed(5)})
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-cyan-400" />
        </button>
      )}
    </div>
  );
}
