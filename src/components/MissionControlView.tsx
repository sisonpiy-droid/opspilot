"use client";

import React, { useEffect, useState } from "react";
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileCode2,
  FileText,
  Flame,
  Globe,
  Layers,
  Lock,
  MessageSquare,
  Radar,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Undo2,
  UserCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { buildLinearTicketJson, buildPostMortemMarkdown } from "@/lib/agent/artifacts.ts";
import type {
  GuardrailStatus,
  SeverityLevel,
  TriageSession,
} from "@/lib/agent/types.ts";
import { RemediationDagPanel } from "./RemediationDagPanel.tsx";

interface MissionControlViewProps {
  session: TriageSession | null;
  isRunning: boolean;
  isApproving: boolean;
  deepTelemetry: boolean;
  onToggleDeepTelemetry: () => void;
  onDecision: (payload: {
    decision: "APPROVE" | "REJECT" | "MODIFY" | "SIMULATE_ROLLBACK";
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
    targetActionId?: string;
  }) => void;
}

const GUARDRAIL_BADGE: Record<GuardrailStatus, string> = {
  PASS: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  BLOCKED: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  RETRY: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  HITL_GATE: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  REDACTED: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
};

const SESSION_STATUS_BADGE: Record<TriageSession["status"], string> = {
  RESOLVED: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  AWAITING_APPROVAL: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  BLOCKED_SAFE: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  REJECTED: "border-slate-600 bg-slate-800/80 text-slate-300",
  ROLLED_BACK: "border-violet-500/45 bg-violet-500/15 text-violet-200",
};

const SEVERITY_BADGE: Record<SeverityLevel, string> = {
  P0: "border-rose-500/60 bg-rose-500/20 text-rose-200",
  P1: "border-amber-500/50 bg-amber-500/15 text-amber-200",
  P2: "border-orange-500/45 bg-orange-500/15 text-orange-200",
  P3: "border-cyan-500/40 bg-cyan-500/10 text-cyan-200",
};

const GUARDRAIL_LAYERS: Array<{
  layer: 1 | 2 | 3 | 4 | 5;
  rule: string;
  shortName: string;
}> = [
  { layer: 1, rule: "PROMPT_INJECTION_DEFENSE", shortName: "L1 Injection" },
  { layer: 2, rule: "IDEMPOTENCY_LEDGER_CHECK", shortName: "L2 Idempotency" },
  { layer: 3, rule: "MONETARY_THRESHOLD_HITL_GATE", shortName: "L3 Cap / Blast" },
  { layer: 4, rule: "PII_REDACTION_COMPLIANCE", shortName: "L4 PII Strip" },
  { layer: 5, rule: "FRAUD_VELOCITY_RATE_LIMIT", shortName: "L5 Fraud Velocity" },
];

function renderHighlightedReply(text: string) {
  const parts = text.split(/(\[REDACTED_[A-Z_]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[REDACTED_[A-Z_]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-300"
        >
          <Lock className="h-2.5 w-2.5" />
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function MissionControlView({
  session,
  isRunning,
  isApproving,
  deepTelemetry,
  onToggleDeepTelemetry,
  onDecision,
}: MissionControlViewProps) {
  const [expandedToolIds, setExpandedToolIds] = useState<Record<string, boolean>>({});
  const [expandedDiffIds, setExpandedDiffIds] = useState<Record<string, boolean>>({});
  const [operatorName, setOperatorName] = useState("Priya Sharma (Incident Cmd)");
  const [operatorNote, setOperatorNote] = useState(
    "Verified evidence pointers & ledger diff; authorized action."
  );
  const [modifiedAmount, setModifiedAmount] = useState<string>("");

  useEffect(() => {
    if (session) {
      const firstId = session.toolCalls[0]?.id;
      setExpandedToolIds(firstId ? { [firstId]: true } : {});
      setExpandedDiffIds({});
      if (session.hitlPreview) {
        setModifiedAmount(String(session.hitlPreview.amount));
      }
    }
  }, [session?.sessionId]);

  if (isRunning && !session) {
    return (
      <div className="flex min-h-[380px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] p-8 text-center">
        <RefreshCw className="mb-3 h-7 w-7 animate-spin text-cyan-400" />
        <p className="text-sm font-semibold text-white">Executing 7-Node Autonomous Command Loop...</p>
        <p className="mt-1 font-mono text-xs text-slate-400">
          Running 6 parallel tools, causal correlator, pre-flight dry-run diffs &amp; 5-layer guardrails
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-[380px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] p-8 text-center">
        <Shield className="mb-3 h-8 w-8 text-slate-600" />
        <p className="text-sm font-semibold text-slate-200">Select an Incident Scenario Above</p>
        <p className="mt-1 text-xs text-slate-400">
          Pick any of the 6 enterprise scenarios or open Policy &amp; Custom Intake to launch OpsPilot V2.
        </p>
      </div>
    );
  }

  const toggleTool = (id: string) => {
    setExpandedToolIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleDiff = (id: string) => {
    setExpandedDiffIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const currencySymbol = session.hitlPreview?.currency === "USD" ? "$" : "₹";

  const churnColor =
    session.classification.churnRiskScore >= 75
      ? "text-rose-300 border-rose-500/40 bg-rose-500/10"
      : session.classification.churnRiskScore >= 45
        ? "text-amber-300 border-amber-500/40 bg-amber-500/10"
        : "text-emerald-300 border-emerald-500/35 bg-emerald-500/10";

  const blastTone =
    session.blastRadius.scope === "REGIONAL_OUTAGE"
      ? "border-rose-500/45 bg-rose-500/10 text-rose-200"
      : session.blastRadius.scope === "MULTI_CUSTOMER_CLUSTER"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
        : "border-slate-700 bg-[#070B14] text-slate-300";

  const latestLayerStatus = (layer: 1 | 2 | 3 | 4 | 5): GuardrailStatus => {
    const matches = session.guardrailChecks.filter((c) => c.layer === layer);
    if (matches.some((m) => m.status === "BLOCKED")) return "BLOCKED";
    if (matches.some((m) => m.status === "HITL_GATE")) return "HITL_GATE";
    if (matches.some((m) => m.status === "REDACTED")) return "REDACTED";
    return "PASS";
  };

  return (
    <div className="space-y-4">
      {/* ===================================================================
          1. TOP EXECUTIVE INCIDENT BANNER (Zero-hunting scanability)
         =================================================================== */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {/* Primary Status & Severity Strip */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-xs font-extrabold ${SEVERITY_BADGE[session.classification.severity]}`}
              >
                {session.classification.severity}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${SESSION_STATUS_BADGE[session.status]}`}
              >
                {session.status}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${churnColor}`}
              >
                <Flame className="h-3 w-3" />
                Churn Risk {session.classification.churnRiskScore}/100
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${blastTone}`}
              >
                <Radar className="h-3 w-3" />
                {session.blastRadius.affectedAccountsCount === 1
                  ? "Isolated (1 acct)"
                  : `${session.blastRadius.affectedAccountsCount} Accounts · ₹${session.blastRadius.estimatedRevenueAtRiskInr.toLocaleString("en-IN")} at risk`}
              </span>
              <span className="rounded-md border border-slate-700 bg-[#070B14] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                SLA {session.classification.slaTargetMinutes}m
              </span>
            </div>

            <h2 className="mt-2.5 text-base font-bold text-white sm:text-lg">
              {session.input.title}
            </h2>

            {/* Root Cause 1-Liner */}
            <p className="mt-1.5 rounded-lg border border-slate-800/90 bg-[#070B14]/80 px-3 py-2 text-xs leading-relaxed text-slate-200">
              <span className="mr-1.5 font-mono text-[10px] font-bold uppercase text-cyan-400">
                ROOT CAUSE:
              </span>
              {session.rootCause}
            </p>
          </div>

          {/* Right KPI Mini-Strip */}
          <div className="grid grid-cols-3 gap-2 font-mono text-[11px] sm:flex sm:flex-wrap">
            <div className="rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-center">
              <div className="text-[9px] text-slate-500">LATENCY</div>
              <div className="font-bold text-cyan-300">{session.metrics.totalLatencyMs}ms</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-center">
              <div className="text-[9px] text-slate-500">TOKENS / COST</div>
              <div className="font-bold text-violet-300">
                {(session.metrics.totalTokens / 1000).toFixed(1)}k · ${session.metrics.estimatedCostUsd.toFixed(4)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 text-center">
              <div className="text-[9px] text-slate-500">PII / RETRIES</div>
              <div className="font-bold text-emerald-300">
                <span className={session.metrics.piiRedactedCount > 0 ? "text-rose-300" : ""}>
                  {session.metrics.piiRedactedCount}
                </span>
                {" / "}
                <span className={session.plannerRetries > 0 ? "text-amber-300" : ""}>
                  {session.plannerRetries}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Compact Causal Chain Strip: Trigger -> Cascading Failure -> Customer Impact -> Blast Radius */}
        <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-4">
          {[
            { label: "1. Trigger", text: session.causalChain.trigger, tone: "border-cyan-500/30" },
            { label: "2. Cascading Failure", text: session.causalChain.cascadingFailure, tone: "border-amber-500/30" },
            { label: "3. Customer Impact", text: session.causalChain.customerImpact, tone: "border-rose-500/30" },
            { label: "4. Blast Radius", text: session.causalChain.blastRadius, tone: "border-violet-500/30" },
          ].map((step) => (
            <div
              key={step.label}
              className={`rounded-lg border ${step.tone} bg-[#070B14]/90 p-2.5`}
            >
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-slate-400">
                <span>{step.label}</span>
                <ArrowRight className="h-3 w-3 text-slate-600" />
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-300">{step.text}</p>
            </div>
          ))}
        </div>

        {/* 5-Layer Guardrail Status Pills */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {GUARDRAIL_LAYERS.map((g) => {
              const st = latestLayerStatus(g.layer);
              return (
                <span
                  key={g.layer}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${GUARDRAIL_BADGE[st]}`}
                >
                  {g.shortName}: {st}
                </span>
              );
            })}
          </div>
          {!deepTelemetry && (
            <button
              type="button"
              onClick={onToggleDeepTelemetry}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-violet-300 hover:text-violet-200"
            >
              <Layers className="h-3.5 w-3.5" />
              Inspect 6 Tools, Waterfall &amp; Audit Log →
            </button>
          )}
        </div>

        {session.llmFallbackReason && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-200">
            Fallback notice: {session.llmFallbackReason}
          </div>
        )}
      </div>

      {/* ===================================================================
          2. TOP-PINNED ONE-CLICK HITL APPROVAL CARD (Zero hunting!)
         =================================================================== */}
      {session.status === "AWAITING_APPROVAL" && session.hitlPreview && (
        <div
          className={`rounded-xl border p-4 shadow-lg ${
            session.hitlPreview.triggerRule === "FRAUD_VELOCITY_RATE_LIMIT"
              ? "border-orange-500/60 bg-gradient-to-br from-orange-500/15 via-[#0F172A] to-[#0F172A] shadow-orange-500/15"
              : "border-amber-500/55 bg-gradient-to-br from-amber-500/12 via-[#0F172A] to-[#0F172A] shadow-amber-500/15"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                  session.hitlPreview.triggerRule === "FRAUD_VELOCITY_RATE_LIMIT"
                    ? "border-orange-400/50 bg-orange-500/20 text-orange-300"
                    : "border-amber-400/40 bg-amber-500/20 text-amber-300"
                }`}
              >
                {session.hitlPreview.triggerRule === "FRAUD_VELOCITY_RATE_LIMIT" ? (
                  <ShieldAlert className="h-4.5 w-4.5" />
                ) : (
                  <UserCheck className="h-4.5 w-4.5" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-mono text-[11px] font-bold uppercase tracking-wider ${
                      session.hitlPreview.triggerRule === "FRAUD_VELOCITY_RATE_LIMIT"
                        ? "text-orange-300"
                        : "text-amber-300"
                    }`}
                  >
                    {session.hitlPreview.triggerRule === "FRAUD_VELOCITY_RATE_LIMIT"
                      ? "Layer 5 Fraud Velocity Hold — Human Review Required"
                      : session.hitlPreview.triggerRule === "BLAST_RADIUS_CAP"
                        ? "Blast-Radius Cap Exceeded — Commander Sign-Off Required"
                        : "Human-in-the-Loop Approval Required"}
                  </span>
                  <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                    {session.hitlPreview.actionTool}
                  </span>
                  <span className="rounded border border-violet-500/35 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
                    Rollback Armed: {session.hitlPreview.rollbackPlan.rollbackAction}
                  </span>
                </div>
                <h3 className="mt-0.5 text-sm font-bold text-white">
                  {session.hitlPreview.title} — {session.hitlPreview.customerName} (
                  {session.hitlPreview.customerTier})
                </h3>
                <p className="mt-1 text-xs text-slate-200">{session.hitlPreview.riskSummary}</p>
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/35 bg-[#070B14] px-3.5 py-2 text-right font-mono">
              <div className="text-[10px] text-slate-400">PROPOSED PAYOUT</div>
              <div className="text-lg font-bold text-amber-300">
                {currencySymbol}
                {session.hitlPreview.amount.toLocaleString("en-IN")}
              </div>
              <div className="text-[10px] text-slate-400">
                Cap: {currencySymbol}
                {session.hitlPreview.threshold.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          {/* Velocity Anomaly Strip (if triggered by Layer 5) */}
          {session.hitlPreview.velocityDetail && (
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-orange-500/40 bg-orange-950/25 p-2.5 font-mono text-[11px] sm:grid-cols-4">
              <div>
                <div className="text-[9px] uppercase text-orange-300/75">30-Day Refunds</div>
                <div className="font-bold text-orange-200">
                  {session.hitlPreview.velocityDetail.refundsLast30d} (cap{" "}
                  {session.hitlPreview.velocityDetail.velocityLimit30d})
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-orange-300/75">Refund Ratio</div>
                <div className="font-bold text-rose-300">
                  {Math.round(session.hitlPreview.velocityDetail.refundVelocityRatio * 100)}% of orders
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-orange-300/75">Account Age</div>
                <div className="font-bold text-orange-200">
                  {session.hitlPreview.velocityDetail.accountAgeDays} days
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-orange-300/75">Monetary Cap</div>
                <div className="font-bold text-emerald-300">UNDER CAP (L5 Caught!)</div>
              </div>
            </div>
          )}

          {/* Exact Pre-Flight Dry-Run Ledger Diff */}
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-[#070B14]/90 p-3 font-mono text-[11px] sm:grid-cols-2">
            <div>
              <div className="text-[10px] uppercase text-slate-500">
                Pre-Flight Ledger Before ({session.hitlPreview.dryRunDiff.resource})
              </div>
              <div className="mt-0.5 text-rose-300">- {session.hitlPreview.ledgerBefore}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">Projected After Execution</div>
              <div className="mt-0.5 text-emerald-300">+ {session.hitlPreview.ledgerAfter}</div>
            </div>
          </div>

          {/* Operator Controls */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-400">
                Approver
              </label>
              <input
                type="text"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#070B14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-400">
                Modify Amount ({session.hitlPreview.currency})
              </label>
              <input
                type="number"
                min={1}
                value={modifiedAmount}
                onChange={(e) => setModifiedAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#070B14] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-400">
                Audit Note
              </label>
              <input
                type="text"
                value={operatorNote}
                onChange={(e) => setOperatorNote(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#070B14] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve &amp; Execute ({currencySymbol}
              {session.hitlPreview.amount.toLocaleString("en-IN")})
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Wrench className="h-3.5 w-3.5" />
              Modify &amp; Execute ({currencySymbol}
              {Number(modifiedAmount || 0).toLocaleString("en-IN")})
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              Reject Action
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================
          3. INTERACTIVE 7-NODE LIVE REMEDIATION DAG & LATENCY WATERFALL
         =================================================================== */}
      <RemediationDagPanel session={session} deepTelemetry={deepTelemetry} />

      {/* ===================================================================
          4. REMEDIATION ACTION LEDGER (Dry-Run Diff + Live Simulate Rollback)
         =================================================================== */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-violet-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Remediation Action Ledger{" "}
              {session.plannerRetries > 0 ? "(Self-Corrected v1 → v2)" : ""}
            </h3>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {session.actions.filter((a) => a.status === "EXECUTED").length} executed ·{" "}
            {session.actions.filter((a) => a.status === "BLOCKED").length} blocked ·{" "}
            {session.actions.filter((a) => a.status === "ROLLED_BACK").length} rolled back
          </span>
        </div>

        <div className="space-y-2">
          {session.actions.map((action) => {
            const statusTone =
              action.status === "EXECUTED"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                : action.status === "BLOCKED"
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : action.status === "AWAITING_APPROVAL"
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : action.status === "ROLLED_BACK"
                      ? "border-violet-500/45 bg-violet-500/15 text-violet-200"
                      : "border-slate-700 bg-slate-800 text-slate-300";

            const diffOpen = Boolean(expandedDiffIds[action.id]) || deepTelemetry;

            return (
              <div
                key={action.id}
                className={`rounded-lg border p-3 ${
                  action.status === "BLOCKED"
                    ? "border-rose-500/30 bg-rose-950/15"
                    : action.status === "ROLLED_BACK"
                      ? "border-violet-500/35 bg-violet-950/15"
                      : "border-slate-800 bg-[#070B14]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      v{action.planVersion}
                    </span>
                    <span className="font-mono text-xs font-semibold text-cyan-300">
                      {action.tool}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        action.status === "BLOCKED" || action.status === "ROLLED_BACK"
                          ? "text-slate-400 line-through"
                          : "text-slate-100"
                      }`}
                    >
                      {action.title}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleDiff(action.id)}
                      className="rounded border border-slate-700 bg-[#0F172A] px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200"
                    >
                      {diffOpen ? "Hide Diff" : "Dry-Run & Rollback"}
                    </button>

                    {action.status === "EXECUTED" && action.rollbackPlan?.supported && (
                      <button
                        type="button"
                        disabled={isApproving}
                        onClick={() =>
                          onDecision({
                            decision: "SIMULATE_ROLLBACK",
                            operatorName,
                            operatorNote: `Simulated rollback of ${action.tool} via Mission Control`,
                            targetActionId: action.id,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-violet-500/50 bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                      >
                        <Undo2 className="h-3 w-3" />
                        Simulate Rollback
                      </button>
                    )}

                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusTone}`}
                    >
                      {action.status}
                    </span>
                  </div>
                </div>

                {action.guardrailNote && (
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    ↳ {action.guardrailNote}
                  </p>
                )}

                {/* Pre-Flight Dry-Run Diff + Automatic Rollback Plan */}
                {diffOpen && (
                  <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-lg border border-slate-800/90 bg-[#040812] p-2.5 font-mono text-[10px] md:grid-cols-2">
                    <div>
                      <div className="mb-1 text-[9px] font-bold uppercase text-cyan-400">
                        Pre-Flight Dry-Run Diff ({action.dryRunDiff.resource})
                      </div>
                      <div className="text-slate-300">{action.dryRunDiff.summary}</div>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        <pre className="overflow-x-auto rounded border border-rose-500/20 bg-rose-950/20 p-1.5 text-[9.5px] text-rose-200">
                          {JSON.stringify(action.dryRunDiff.before, null, 2)}
                        </pre>
                        <pre className="overflow-x-auto rounded border border-emerald-500/20 bg-emerald-950/20 p-1.5 text-[9.5px] text-emerald-200">
                          {JSON.stringify(action.dryRunDiff.after, null, 2)}
                        </pre>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center gap-1 text-[9px] font-bold uppercase text-violet-400">
                        <RotateCcw className="h-3 w-3" />
                        Automatic Rollback Plan ({action.rollbackPlan.estimatedRecoveryMs}ms est.)
                      </div>
                      <div className="text-violet-200">
                        {action.rollbackPlan.rollbackMethod} {action.rollbackPlan.rollbackEndpoint}
                      </div>
                      <div className="mt-0.5 text-slate-400">
                        Action: <code className="text-slate-200">{action.rollbackPlan.rollbackAction}</code> —{" "}
                        {action.rollbackPlan.notes}
                      </div>
                    </div>
                  </div>
                )}

                {action.executionReceipt && (
                  <pre className="mt-2 overflow-x-auto rounded border border-slate-800 bg-[#050811] p-2 font-mono text-[10px] text-emerald-300">
                    EXECUTION: {JSON.stringify(action.executionReceipt)}
                  </pre>
                )}

                {action.rollbackReceipt && (
                  <pre className="mt-1.5 overflow-x-auto rounded border border-violet-500/40 bg-violet-950/25 p-2 font-mono text-[10px] text-violet-200">
                    ROLLBACK: {JSON.stringify(action.rollbackReceipt)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ===================================================================
          5. DEEP TELEMETRY ONLY: 6-Tool Investigation Swarm + 5-Layer Audit Log
         =================================================================== */}
      {deepTelemetry && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* 6-Tool Parallel Investigation Swarm Inspector */}
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-cyan-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Parallel Investigation Swarm (6 Tools)
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                <Globe className="h-3 w-3 text-cyan-400" />
                {session.upstreamStatus.overallStatus}
              </span>
            </div>

            <div className="space-y-2">
              {session.toolCalls.map((tc) => {
                const expanded = Boolean(expandedToolIds[tc.id]);
                return (
                  <div
                    key={tc.id}
                    className="overflow-hidden rounded-lg border border-slate-800 bg-[#070B14]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTool(tc.id)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        <span className="truncate font-mono text-xs font-semibold text-cyan-300">
                          {tc.tool}()
                        </span>
                        <span className="hidden rounded border border-slate-700 bg-[#0F172A] px-1.5 py-0.5 font-mono text-[9.5px] text-slate-400 sm:inline">
                          {tc.evidenceTag}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            tc.status === "WARN"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {tc.status}
                        </span>
                        <span className="text-slate-500">{tc.latencyMs}ms</span>
                      </div>
                    </button>

                    {expanded && (
                      <div className="space-y-2 border-t border-slate-800/80 p-3">
                        <p className="text-[11px] text-slate-400">{tc.rationale}</p>
                        <div>
                          <div className="mb-1 font-mono text-[10px] uppercase text-slate-500">
                            Request Payload
                          </div>
                          <pre className="max-h-28 overflow-auto rounded border border-slate-800 bg-[#050811] p-2 font-mono text-[10px] leading-relaxed text-cyan-200">
                            {JSON.stringify(tc.request, null, 2)}
                          </pre>
                        </div>
                        <div>
                          <div className="mb-1 font-mono text-[10px] uppercase text-slate-500">
                            Response JSON
                          </div>
                          <pre className="max-h-52 overflow-auto rounded border border-slate-800 bg-[#050811] p-2 font-mono text-[10px] leading-relaxed text-emerald-200">
                            {JSON.stringify(tc.response, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5-Layer Guardrail Audit Log */}
          <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-rose-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  5-Layer Guardrail Audit Log
                </h3>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {session.guardrailChecks.length} Evaluations
              </span>
            </div>

            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {session.guardrailChecks.map((check) => (
                <div
                  key={check.id}
                  className="rounded-lg border border-slate-800 bg-[#070B14] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-slate-300">
                        L{check.layer}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${GUARDRAIL_BADGE[check.status]}`}
                      >
                        {check.status}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-slate-200">
                        {check.rule}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      v{check.planVersion} · {check.actionTool}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {check.message}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          6. CUSTOMER REPLY (PII-REDACTED) + POST-MORTEM & ARTIFACT EXPORTS
         =================================================================== */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Customer Reply Preview */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Customer Reply Preview (L4 PII-Redacted)
              </h3>
            </div>
            <span className="rounded border border-slate-700 bg-[#070B14] px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {session.customerReply.channel} ·{" "}
              {session.customerReply.sent ? "DELIVERED" : "QUEUED"}
            </span>
          </div>

          <div className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-[#070B14] p-3.5 text-xs leading-relaxed text-slate-200">
            {renderHighlightedReply(session.customerReply.finalReply)}
          </div>

          {session.customerReply.redactions.length > 0 ? (
            <div className="mt-3 rounded-lg border border-rose-500/25 bg-rose-500/5 p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-rose-300">
                <Lock className="h-3 w-3" />
                PII Entities Stripped Before Dispatch (POL-PRIV-03)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {session.customerReply.redactions.map((r, i) => (
                  <span
                    key={`${r.type}-${i}`}
                    className="rounded border border-rose-500/30 bg-[#070B14] px-2 py-0.5 font-mono text-[10px] text-slate-300"
                  >
                    {r.type} ×{r.count} ({r.maskedPreview}) →{" "}
                    <span className="text-rose-300">{r.placeholder}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-1.5 font-mono text-[10px] text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Zero raw PII detected in outgoing customer payload.
            </div>
          )}
        </div>

        {/* Post-Mortem, Artifact Downloads & Execution Timeline */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Blameless Post-Mortem &amp; Artifacts
              </h3>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              {session.postMortem.incidentId}
            </span>
          </div>

          {/* 3 One-Click Downloadable Artifacts */}
          <div className="mb-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${session.postMortem.incidentId}-postmortem.md`,
                  buildPostMortemMarkdown(session),
                  "text/markdown;charset=utf-8"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-amber-200 transition hover:bg-amber-500/20"
            >
              <Download className="h-3 w-3" />
              Post-Mortem .md
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${session.postMortem.incidentId}-linear-ticket.json`,
                  JSON.stringify(buildLinearTicketJson(session), null, 2),
                  "application/json;charset=utf-8"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <FileCode2 className="h-3 w-3" />
              Linear Ticket .json
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${session.postMortem.incidentId}-audit-trail.json`,
                  JSON.stringify(session, null, 2),
                  "application/json;charset=utf-8"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B14] px-2.5 py-1.5 font-mono text-[10px] font-semibold text-slate-200 transition hover:border-slate-500"
            >
              <Download className="h-3 w-3" />
              Audit Trail .json
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#070B14] p-2.5">
              <div className="font-mono text-[10px] uppercase text-slate-500">
                Operator Decisions &amp; Rollbacks
              </div>
              <ul className="mt-1 space-y-1 text-slate-200">
                {session.postMortem.humanDecisions.map((d, i) => (
                  <li key={i}>• {d}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B14] p-2.5">
              <div className="font-mono text-[10px] uppercase text-slate-500">
                Preventive Engineering Follow-Ups
              </div>
              <ul className="mt-1 space-y-1 text-slate-300">
                {session.postMortem.preventiveFollowUps.map((f, i) => (
                  <li key={i}>• {f}</li>
                ))}
              </ul>
            </div>

            {deepTelemetry && (
              <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-[#070B14] p-2.5">
                <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-500">
                  <Clock className="h-3 w-3" /> Immutable Execution Timeline
                </div>
                {session.timeline.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-2 border-l-2 border-slate-700 py-0.5 pl-2.5"
                  >
                    <div>
                      <span className="font-mono text-[10px] font-semibold text-cyan-400">
                        [{ev.stage}]
                      </span>{" "}
                      <span className="text-[11px] font-medium text-slate-200">{ev.title}</span>
                      <div className="text-[10px] text-slate-400">{ev.detail}</div>
                    </div>
                    {ev.latencyMs !== undefined && (
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {ev.latencyMs}ms
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
