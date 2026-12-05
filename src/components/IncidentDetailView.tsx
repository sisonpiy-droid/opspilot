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
      return "border-[#EF4444]/35 bg-[#EF4444]/10 text-[#F87171]";
    case "P1":
      return "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FBBF24]";
    case "P2":
      return "border-[#2563EB]/40 bg-[#2563EB]/10 text-[#60A5FA]";
    default:
      return "border-[#242934] bg-[#090B0E] text-[#A1A8B3]";
  }
}

function statusMeta(status: TriageSession["status"]): { label: string; dot: string; text: string } {
  switch (status) {
    case "RESOLVED":
      return { label: "Auto-Resolved", dot: "bg-[#22C55E]", text: "text-[#4ADE80]" };
    case "AWAITING_APPROVAL":
      return { label: "Awaiting Approval", dot: "bg-[#F59E0B]", text: "text-[#FBBF24]" };
    case "BLOCKED_SAFE":
      return { label: "Security Blocked", dot: "bg-[#EF4444]", text: "text-[#F87171]" };
    case "ROLLED_BACK":
      return { label: "Rolled Back", dot: "bg-[#60A5FA]", text: "text-[#60A5FA]" };
    case "REJECTED":
      return { label: "Rejected", dot: "bg-[#6E7685]", text: "text-[#A1A8B3]" };
  }
}

function renderHighlightedReply(text: string) {
  const parts = text.split(/(\[REDACTED_[A-Z0-9_]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[REDACTED_[A-Z0-9_]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center gap-1 rounded-[3px] border border-[#EF4444]/30 bg-[#EF4444]/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#F87171]"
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
  const [modifiedAmount, setModifiedAmount] = useState<string>(() =>
    ticket?.session?.hitlPreview ? String(ticket.session.hitlPreview.amount) : ""
  );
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
        <Shield className="mb-3 h-6 w-6 text-[#6E7685]" />
        <p className="text-sm font-semibold text-[#F3F4F6]">No Incident Selected</p>
        <p className="mt-1 text-xs text-[#6E7685]">
          Choose a ticket from the queue or import CSV/JSON tickets to start autonomous triage.
        </p>
      </div>
    );
  }

  // Pre-triage view for PENDING tickets in the queue
  if (!session) {
    return (
      <div ref={detailRef} className="mx-auto max-w-4xl space-y-4 p-5 sm:p-6">
        <div className="detail-panel flex flex-wrap items-start justify-between gap-4 border-b border-[#242934] pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#A1A8B3]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#6E7685]" />
                PENDING TRIAGE
              </span>
              <span className="text-[#6E7685]">·</span>
              <span className="text-[#A1A8B3]">{ticket.input.orderId ?? ticket.id}</span>
              <span className="rounded-[4px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 text-[10px] uppercase text-[#A1A8B3]">
                {ticket.input.channel ?? "intercom"}
              </span>
            </div>
            <h1 className="mt-2 text-lg font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              {ticket.input.title}
            </h1>
            <p className="mt-1 font-mono text-xs text-[#6E7685]">
              Requester: {ticket.input.customerEmail ?? "unknown"}
              {ticket.input.paymentId ? ` · Payment: ${ticket.input.paymentId}` : ""}
            </p>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => onRunTicket(ticket)}
            className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {isRunning ? "Triaging..." : "Run Autonomous Triage"}
          </button>
        </div>

        <div className="detail-panel rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
          <div className="mb-2 font-mono text-[10px] font-medium uppercase tracking-wider text-[#6E7685]">
            Inbound Escalation Payload
          </div>
          <p className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 text-xs leading-relaxed text-[#F3F4F6]">
            {ticket.input.message}
          </p>
        </div>

        <div className="detail-panel rounded-[6px] border border-[#242934] bg-[#13161C] px-4 py-3 text-xs text-[#A1A8B3]">
          Running autonomous triage invokes all 6 parallel investigation tools, correlates multi-customer blast radius, synthesizes dry-run diffs &amp; rollback plans, and enforces the active 5-layer guardrail policy.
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
    <div ref={detailRef} className="mx-auto max-w-5xl space-y-4 p-5 sm:p-6">
      {/* =====================================================================
          1. TOP-PINNED INCIDENT HEADER
         ===================================================================== */}
      <div className="detail-panel border-b border-[#242934] pb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`rounded-[3px] border px-1.5 py-0.5 text-[10px] font-semibold ${severityPillClass(session.classification.severity)}`}
              >
                {session.classification.severity}
              </span>
              <span className={`inline-flex items-center gap-1.5 font-semibold ${st.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                {st.label}
              </span>
              <span className="text-[#6E7685]">·</span>
              <span className="text-[#F3F4F6]">{session.postMortem.incidentId}</span>
              <span className="text-[#6E7685]">·</span>
              <span className="text-[#60A5FA]">{session.traceId}</span>
            </div>

            <h1 className="mt-2 text-lg font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              {session.input.title}
            </h1>

            <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#A1A8B3]">
              <span className="inline-flex items-center gap-1">
                <Radar className="h-3 w-3 text-[#60A5FA]" />
                {session.blastRadius.affectedAccountsCount === 1
                  ? "Isolated (1 acct)"
                  : `${session.blastRadius.affectedAccountsCount} accts · ₹${session.blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk`}
              </span>
              <span className="text-[#6E7685]">·</span>
              <span>Churn Risk {session.classification.churnRiskScore}/100</span>
              <span className="text-[#6E7685]">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3 text-[#6E7685]" />
                SLA {session.classification.slaTargetMinutes}m · {session.metrics.totalLatencyMs}ms
              </span>
              <span className="text-[#6E7685]">·</span>
              <span className="text-[#6E7685]">{session.modelName ?? session.mode}</span>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTelemetry}
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                showTelemetry
                  ? "border-[#2563EB] bg-[#2563EB]/15 text-[#60A5FA]"
                  : "border-[#242934] bg-[#13161C] text-[#F3F4F6] hover:border-[#323946] hover:bg-[#1A1F28]"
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
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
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
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Linear
            </button>

            <button
              type="button"
              onClick={onOpenWebhooks}
              title="Dispatch Escalation Webhook"
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
            >
              <Webhook className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => onRunTicket(ticket)}
              title="Re-run triage with active policy config"
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRunning ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          2. INLINE HITL APPROVAL BAR
         ===================================================================== */}
      {session.hitlPreview && (
        <div className="detail-panel rounded-[6px] border border-[#F59E0B]/40 bg-[#13161C] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                <span className="font-mono text-xs font-semibold text-[#FBBF24]">
                  HUMAN APPROVAL REQUIRED · {session.hitlPreview.triggerRule}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A8B3]">
                {session.hitlPreview.riskSummary}
              </p>
            </div>
            <div className="text-right font-mono">
              <div className="text-lg font-semibold tabular-nums text-[#F3F4F6]">
                {currencySymbol}
                {session.hitlPreview.amount.toLocaleString("en-IN")}
              </div>
              <div className="text-[10px] text-[#6E7685]">
                Cap: {currencySymbol}
                {session.hitlPreview.threshold.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 font-mono text-[11px] md:grid-cols-3">
            <div>
              <div className="text-[10px] text-[#6E7685]">LEDGER BEFORE</div>
              <div className="mt-0.5 text-[#F3F4F6]">{session.hitlPreview.ledgerBefore}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6E7685]">LEDGER AFTER</div>
              <div className="mt-0.5 text-[#4ADE80]">{session.hitlPreview.ledgerAfter}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#6E7685]">ARMED ROLLBACK</div>
              <div className="mt-0.5 truncate text-[#60A5FA]">
                {session.hitlPreview.rollbackPlan.rollbackMethod}{" "}
                {session.hitlPreview.rollbackPlan.rollbackEndpoint}
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-12">
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Operator name"
              className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none md:col-span-3"
            />
            <input
              type="text"
              value={operatorNote}
              onChange={(e) => setOperatorNote(e.target.value)}
              placeholder="Audit rationale note..."
              className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none md:col-span-4"
            />
            <div className="flex items-center gap-1.5 md:col-span-5 md:justify-end">
              <input
                type="number"
                value={modifiedAmount}
                onChange={(e) => setModifiedAmount(e.target.value)}
                aria-label="Modified payout amount"
                className="w-24 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-1.5 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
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
                className="inline-flex items-center gap-1 rounded-[4px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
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
                className="rounded-[4px] border border-[#323946] bg-[#1A1F28] px-2.5 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] disabled:opacity-50"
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
                className="inline-flex items-center gap-1 rounded-[4px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-2.5 py-1.5 text-xs font-medium text-[#F87171] transition-colors hover:bg-[#EF4444]/20 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          3. EXECUTIVE BRIEF & GUARDRAILS
         ===================================================================== */}
      <div className="space-y-4">
        {/* Root Cause & 4-Step Causal Chain */}
        <div className="detail-panel rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
          <div className="mb-1.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#6E7685]">
            Root Cause Brief
          </div>
          <p className="text-[13px] leading-relaxed text-[#F3F4F6]">{session.rootCause}</p>

          <div className="mt-3.5 grid grid-cols-1 divide-y divide-[#242934] rounded-[4px] border border-[#242934] bg-[#090B0E] md:grid-cols-4 md:divide-x md:divide-y-0">
            {[
              { label: "1. Trigger", val: session.causalChain.trigger },
              { label: "2. Cascade", val: session.causalChain.cascadingFailure },
              { label: "3. Impact", val: session.causalChain.customerImpact },
              { label: "4. Blast Radius", val: session.causalChain.blastRadius },
            ].map((step) => (
              <div key={step.label} className="p-3">
                <div className="font-mono text-[10px] font-medium uppercase text-[#60A5FA]">
                  {step.label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#A1A8B3]">{step.val}</p>
              </div>
            ))}
          </div>
        </div>

        {/* 5-Layer Defense-in-Depth Strip */}
        <div className="detail-panel rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                5-Layer Guardrail Verdict
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#6E7685]">
              Select layer to inspect rule evidence
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {GUARDRAIL_LAYERS.map((g) => {
              const status = latestLayerStatus(g.layer);
              const isSelected = selectedLayer === g.layer;
              const dot =
                status === "BLOCKED"
                  ? "bg-[#EF4444]"
                  : status === "HITL_GATE" || status === "REDACTED"
                    ? "bg-[#F59E0B]"
                    : "bg-[#22C55E]";
              const statusText =
                status === "BLOCKED"
                  ? "text-[#F87171]"
                  : status === "HITL_GATE" || status === "REDACTED"
                    ? "text-[#FBBF24]"
                    : "text-[#4ADE80]";

              return (
                <button
                  key={g.layer}
                  type="button"
                  onClick={() => setSelectedLayer(isSelected ? null : g.layer)}
                  className={`rounded-[4px] border p-2.5 text-left transition-colors ${
                    isSelected
                      ? "border-[#2563EB] bg-[#1A1F28]"
                      : "border-[#242934] bg-[#090B0E] hover:border-[#323946] hover:bg-[#1A1F28]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#F3F4F6]">{g.shortName}</span>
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
            <div className="mt-3 space-y-1.5 border-t border-[#242934] pt-3">
              {layerChecksToShow.map((chk) => (
                <div
                  key={chk.id}
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-[11px] text-[#F3F4F6]"
                >
                  <span className="text-[#60A5FA]">[v{chk.planVersion} · {chk.status}]</span>{" "}
                  {chk.message}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Remediation Actions + Live Rollback */}
        <div className="detail-panel rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#60A5FA]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                Remediation Actions ({session.actions.length})
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#6E7685]">
              Plan v{session.planVersions}
              {session.plannerRetries > 0 ? ` · ${session.plannerRetries} self-correction retry` : ""}
            </span>
          </div>

          <div className="divide-y divide-[#242934] rounded-[4px] border border-[#242934] bg-[#090B0E]">
            {session.actions.map((action) => {
              const isExpanded = Boolean(expandedActionIds[action.id]);
              const canRollback = action.status === "EXECUTED" && action.rollbackPlan.supported;
              const statusDot =
                action.status === "EXECUTED"
                  ? "bg-[#22C55E]"
                  : action.status === "BLOCKED" || action.status === "REJECTED"
                    ? "bg-[#EF4444]"
                    : action.status === "ROLLED_BACK"
                      ? "bg-[#60A5FA]"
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
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6E7685]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#6E7685]" />
                      )}
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`} />
                      <span className="truncate text-xs font-medium text-[#F3F4F6]">
                        {action.title}
                      </span>
                      <span className="rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 font-mono text-[10px] text-[#60A5FA]">
                        {action.tool}
                      </span>
                      <span className="font-mono text-[10px] text-[#6E7685]">
                        v{action.planVersion}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-[#A1A8B3]">{action.status}</span>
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
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FBBF24] transition-colors hover:bg-[#F59E0B]/20 disabled:opacity-40"
                        >
                          <Undo2 className="h-3 w-3" />
                          Simulate Rollback
                        </button>
                      )}
                    </div>
                  </div>

                  {action.guardrailNote && (
                    <div className="mt-1.5 pl-6 font-mono text-[11px] text-[#A1A8B3]">
                      {action.guardrailNote}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 pl-6 md:grid-cols-2">
                      <div className="rounded-[4px] border border-[#242934] bg-[#13161C] p-2.5">
                        <div className="mb-1 font-mono text-[10px] uppercase text-[#6E7685]">
                          Pre-Flight Dry-Run Diff · {action.dryRunDiff.resource}
                        </div>
                        <pre className="overflow-x-auto font-mono text-[10px] text-[#A1A8B3]">
                          {JSON.stringify(
                            { before: action.dryRunDiff.before, after: action.dryRunDiff.after },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                      <div className="rounded-[4px] border border-[#242934] bg-[#13161C] p-2.5">
                        <div className="mb-1 font-mono text-[10px] uppercase text-[#6E7685]">
                          {action.rollbackReceipt ? "Rollback Receipt" : "Armed Rollback Plan"}
                        </div>
                        <pre className="overflow-x-auto font-mono text-[10px] text-[#A1A8B3]">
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
        <div className="detail-panel rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#60A5FA]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                Sanitized Customer Communication ({session.customerReply.channel})
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#4ADE80]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              {session.metrics.piiRedactedCount > 0
                ? `${session.metrics.piiRedactedCount} PII token(s) redacted`
                : "PII verified clean"}
            </span>
          </div>
          <div className="whitespace-pre-wrap rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 text-xs leading-relaxed text-[#F3F4F6]">
            {renderHighlightedReply(session.customerReply.finalReply)}
          </div>
        </div>
      </div>

      {/* =====================================================================
          4. OPENTELEMETRY WATERFALL + 7-NODE DAG + TOOLS
         ===================================================================== */}
      {showTelemetry ? (
        <div className="space-y-4">
          <OtelSpanWaterfall session={session} />
          <RemediationDagV3 session={session} />

          {/* 6-Tool Parallel Investigation Evidence */}
          <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#60A5FA]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                  6-Tool Parallel Investigation Evidence
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#6E7685]">
                Promise.all parallel execution
              </span>
            </div>

            <div className="divide-y divide-[#242934] rounded-[4px] border border-[#242934] bg-[#090B0E]">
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
                          <ChevronDown className="h-3.5 w-3.5 text-[#6E7685]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[#6E7685]" />
                        )}
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            tc.status === "WARN" ? "bg-[#F59E0B]" : "bg-[#22C55E]"
                          }`}
                        />
                        <span className="font-mono text-xs text-[#F3F4F6]">{tc.tool}</span>
                        <span className="truncate font-mono text-[10px] text-[#6E7685]">
                          {tc.evidenceTag}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#A1A8B3]">
                        {tc.latencyMs}ms
                      </span>
                    </button>
                    {open && (
                      <pre className="mt-2.5 ml-6 max-h-56 overflow-auto rounded-[4px] border border-[#242934] bg-[#13161C] p-2.5 font-mono text-[10px] text-[#A1A8B3]">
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
          className="detail-panel flex w-full items-center justify-between rounded-[6px] border border-[#242934] bg-[#13161C] px-4 py-3 text-left transition-colors hover:border-[#323946] hover:bg-[#1A1F28]"
        >
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-[#60A5FA]" />
            <div>
              <div className="text-xs font-semibold text-[#F3F4F6]">
                Expand OpenTelemetry Span Waterfall &amp; 7-Node Remediation DAG
              </div>
              <div className="font-mono text-[11px] text-[#6E7685]">
                {session.traceId} · {session.otelSpans?.length ?? 14} spans · 6 tool responses ·{" "}
                {session.metrics.totalTokens} tokens (${session.metrics.estimatedCostUsd.toFixed(5)})
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#60A5FA]" />
        </button>
      )}
    </div>
  );
}
