"use client";

import React, { useEffect, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Lock,
  MessageSquare,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  UserCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import type { GuardrailStatus, TriageSession } from "@/lib/agent/types.ts";

interface MissionControlViewProps {
  session: TriageSession | null;
  isRunning: boolean;
  isApproving: boolean;
  onDecision: (payload: {
    decision: "APPROVE" | "REJECT" | "MODIFY";
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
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
};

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

export function MissionControlView({
  session,
  isRunning,
  isApproving,
  onDecision,
}: MissionControlViewProps) {
  const [expandedToolIds, setExpandedToolIds] = useState<Record<string, boolean>>({});
  const [operatorName, setOperatorName] = useState("Priya Sharma (Ops Lead)");
  const [operatorNote, setOperatorNote] = useState(
    "Verified UTR & ledger mismatch; authorized execution."
  );
  const [modifiedAmount, setModifiedAmount] = useState<string>("");

  useEffect(() => {
    if (session) {
      // Expand first tool by default so inspector is immediately readable
      const firstId = session.toolCalls[0]?.id;
      setExpandedToolIds(firstId ? { [firstId]: true } : {});
      if (session.hitlPreview) {
        setModifiedAmount(String(session.hitlPreview.amount));
      }
    }
  }, [session?.sessionId]);

  if (isRunning && !session) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] p-8 text-center">
        <RefreshCw className="mb-3 h-7 w-7 animate-spin text-cyan-400" />
        <p className="text-sm font-semibold text-white">Executing OpsPilot Agentic Loop...</p>
        <p className="mt-1 font-mono text-xs text-slate-400">
          Calling payments ledger, server logs, policy KB, and safety guardrails
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0F172A] p-8 text-center">
        <Shield className="mb-3 h-8 w-8 text-slate-600" />
        <p className="text-sm font-semibold text-slate-200">Select an Incident Preset to Begin</p>
        <p className="mt-1 text-xs text-slate-400">
          Choose one of the 5 startup incidents or submit a custom escalation on the left.
        </p>
      </div>
    );
  }

  const toggleTool = (id: string) => {
    setExpandedToolIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const stages = [
    {
      num: 1,
      label: "Triage & Tools",
      sub: `${session.metrics.toolCallsCount} tool calls`,
      state: "done" as const,
    },
    {
      num: 2,
      label: "Remediation Plan",
      sub: `v${session.planVersions}${session.plannerRetries > 0 ? " (retried)" : ""}`,
      state: session.plannerRetries > 0 ? ("retry" as const) : ("done" as const),
    },
    {
      num: 3,
      label: "Safety Guardrails",
      sub:
        session.metrics.guardrailsBlocked > 0
          ? `${session.metrics.guardrailsBlocked} blocked`
          : `${session.metrics.guardrailsChecked} checked`,
      state:
        session.metrics.guardrailsBlocked > 0
          ? ("blocked" as const)
          : session.hitlPreview
            ? ("warn" as const)
            : ("done" as const),
    },
    {
      num: 4,
      label: session.hitlPreview ? "HITL Gate" : "Execution",
      sub: session.status,
      state: session.hitlPreview ? ("pending" as const) : ("done" as const),
    },
    {
      num: 5,
      label: "Post-Mortem",
      sub: session.postMortem.closed ? "Closed" : "Pending HITL",
      state: session.postMortem.closed ? ("done" as const) : ("idle" as const),
    },
  ];

  const currencySymbol = session.hitlPreview?.currency === "USD" ? "$" : "₹";

  return (
    <div className="space-y-4">
      {/* Top Session Overview & 5-Stage Loop Stepper */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${SESSION_STATUS_BADGE[session.status]}`}
              >
                {session.status}
              </span>
              <span className="rounded border border-slate-700 bg-[#070B14] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                {session.postMortem.severity}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {session.sessionId}
              </span>
            </div>
            <h2 className="mt-2 text-base font-semibold text-white">
              {session.input.title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {session.rootCause}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 font-mono text-[11px]">
            <div className="rounded-lg border border-slate-800 bg-[#070B14] px-2.5 py-1.5 text-center">
              <div className="text-[10px] text-slate-500">LATENCY</div>
              <div className="font-semibold text-cyan-300">
                {session.metrics.totalLatencyMs}ms
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#070B14] px-2.5 py-1.5 text-center">
              <div className="text-[10px] text-slate-500">RETRIES</div>
              <div
                className={`font-semibold ${
                  session.plannerRetries > 0 ? "text-amber-300" : "text-slate-300"
                }`}
              >
                {session.plannerRetries}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#070B14] px-2.5 py-1.5 text-center">
              <div className="text-[10px] text-slate-500">PII MASKED</div>
              <div
                className={`font-semibold ${
                  session.metrics.piiRedactedCount > 0 ? "text-rose-300" : "text-emerald-300"
                }`}
              >
                {session.metrics.piiRedactedCount}
              </div>
            </div>
          </div>
        </div>

        {session.llmFallbackReason && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-200">
            Fallback notice: {session.llmFallbackReason}
          </div>
        )}

        {/* Stepper */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {stages.map((st) => {
            const borderCls =
              st.state === "done"
                ? "border-emerald-500/35 bg-emerald-500/5"
                : st.state === "blocked"
                  ? "border-rose-500/40 bg-rose-500/10"
                  : st.state === "pending" || st.state === "warn" || st.state === "retry"
                    ? "border-amber-500/40 bg-amber-500/10"
                    : "border-slate-800 bg-[#070B14]";
            return (
              <div key={st.num} className={`rounded-lg border px-2.5 py-2 ${borderCls}`}>
                <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                  <span>STEP 0{st.num}</span>
                  {st.state === "done" && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                  {st.state === "blocked" && <ShieldAlert className="h-3 w-3 text-rose-400" />}
                  {(st.state === "pending" || st.state === "warn" || st.state === "retry") && (
                    <AlertTriangle className="h-3 w-3 text-amber-400" />
                  )}
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-100">{st.label}</div>
                <div className="font-mono text-[10px] text-slate-400">{st.sub}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive HITL Approval Control Bar */}
      {session.status === "AWAITING_APPROVAL" && session.hitlPreview && (
        <div className="rounded-xl border border-amber-500/50 bg-gradient-to-br from-amber-500/10 via-[#0F172A] to-[#0F172A] p-4 shadow-[0_0_30px_-10px_rgba(245,158,11,0.35)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/20 text-amber-300">
                <UserCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Human-in-the-Loop Approval Required
                  </span>
                  <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                    {session.hitlPreview.actionTool}
                  </span>
                </div>
                <h3 className="mt-0.5 text-sm font-semibold text-white">
                  {session.hitlPreview.title} — {session.hitlPreview.customerName} (
                  {session.hitlPreview.customerTier})
                </h3>
                <p className="mt-0.5 text-xs text-slate-300">
                  {session.hitlPreview.riskSummary}
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-[#070B14] px-3 py-1.5 text-right font-mono">
              <div className="text-[10px] text-slate-400">PROPOSED PAYOUT</div>
              <div className="text-base font-bold text-amber-300">
                {currencySymbol}
                {session.hitlPreview.amount.toLocaleString("en-IN")}
              </div>
              <div className="text-[10px] text-slate-500">
                Auto cap: {currencySymbol}
                {session.hitlPreview.threshold.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          {/* Exact Diff / Impact Preview */}
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-[#070B14]/90 p-3 font-mono text-[11px] sm:grid-cols-2">
            <div>
              <div className="text-[10px] uppercase text-slate-500">Ledger Before</div>
              <div className="mt-0.5 text-rose-300">- {session.hitlPreview.ledgerBefore}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">Projected After Action</div>
              <div className="mt-0.5 text-emerald-300">+ {session.hitlPreview.ledgerAfter}</div>
            </div>
          </div>

          {/* Operator controls */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-400">
                Approver Name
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve & Execute ({currencySymbol}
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
              Modify & Execute ({currencySymbol}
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

      {/* Split View: Tool Call Inspector + Guardrail Audit Log */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Tool Call Inspector */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-cyan-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Tool Call Inspector
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {session.toolCalls.length} Live Calls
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
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-800/40"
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
                      <span className="hidden rounded border border-slate-700 bg-[#0F172A] px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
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
                        <pre className="max-h-32 overflow-auto rounded border border-slate-800 bg-[#050811] p-2 font-mono text-[10px] leading-relaxed text-cyan-200">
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

        {/* Guardrail Audit Log */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-rose-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Guardrail Audit Log
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {session.guardrailChecks.length} Rules Evaluated
            </span>
          </div>

          <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
            {session.guardrailChecks.map((check) => (
              <div
                key={check.id}
                className="rounded-lg border border-slate-800 bg-[#070B14] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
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
                    plan v{check.planVersion} · {check.actionTool}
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

      {/* Planned & Executed Actions Ledger (shows Plan v1 -> v2 self-correction clearly) */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-violet-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Remediation Action Ledger {session.plannerRetries > 0 ? "(Self-Corrected v1 -> v2)" : ""}
            </h3>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {session.actions.filter((a) => a.status === "EXECUTED").length} executed ·{" "}
            {session.actions.filter((a) => a.status === "BLOCKED").length} blocked
          </span>
        </div>

        <div className="space-y-2">
          {session.actions.map((action) => {
            const statusTone =
              action.status === "EXECUTED"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : action.status === "BLOCKED"
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : action.status === "AWAITING_APPROVAL"
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : "border-slate-700 bg-slate-800 text-slate-300";

            return (
              <div
                key={action.id}
                className={`rounded-lg border p-3 ${
                  action.status === "BLOCKED"
                    ? "border-rose-500/30 bg-rose-950/15"
                    : "border-slate-800 bg-[#070B14]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      v{action.planVersion}
                    </span>
                    <span className="font-mono text-xs font-semibold text-cyan-300">
                      {action.tool}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        action.status === "BLOCKED"
                          ? "text-slate-400 line-through"
                          : "text-slate-100"
                      }`}
                    >
                      {action.title}
                    </span>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusTone}`}
                  >
                    {action.status}
                  </span>
                </div>
                {action.guardrailNote && (
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    ↳ {action.guardrailNote}
                  </p>
                )}
                {action.executionReceipt && (
                  <pre className="mt-2 overflow-x-auto rounded border border-slate-800 bg-[#050811] p-2 font-mono text-[10px] text-emerald-300">
                    {JSON.stringify(action.executionReceipt)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Customer Reply Preview with PII Redaction + Post-Mortem */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Customer Reply Preview */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Customer Reply Preview (PII Redacted)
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

        {/* Post-Mortem & Audit Timeline */}
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Post-Mortem & Audit Timeline
              </h3>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              {session.postMortem.incidentId}
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#070B14] p-2.5">
              <div className="font-mono text-[10px] uppercase text-slate-500">
                Human Decisions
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

            <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-[#070B14] p-2.5">
              <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-500">
                <Clock className="h-3 w-3" /> Execution Timeline
              </div>
              {session.timeline.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 border-l-2 border-slate-700 pl-2.5 py-0.5"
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
          </div>
        </div>
      </div>
    </div>
  );
}
