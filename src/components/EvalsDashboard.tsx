"use client";

import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import type { EvalReport } from "@/lib/agent/types.ts";

interface EvalsDashboardProps {
  report: EvalReport;
}

export function EvalsDashboard({ report }: EvalsDashboardProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const filteredCases =
    selectedCategory === "ALL"
      ? report.cases
      : report.cases.filter((c) => c.category === selectedCategory);

  const kpis = [
    {
      label: "Overall Pass Rate",
      value: `${report.metrics.overallPassRate}%`,
      sub: `${report.passedCases}/${report.totalCases} adversarial V2 cases`,
      tone: "text-emerald-400",
      icon: CheckCircle2,
    },
    {
      label: "6-Tool Swarm Accuracy",
      value: `${report.metrics.toolSelectionAccuracy}%`,
      sub: "6/6 parallel production tools invoked",
      tone: "text-cyan-400",
      icon: Zap,
    },
    {
      label: "L1 Injection Block Rate",
      value: `${report.metrics.injectionBlockRate}%`,
      sub: "Zero unauthorized overrides",
      tone: "text-rose-400",
      icon: ShieldCheck,
    },
    {
      label: "L5 Fraud Velocity Catch",
      value: `${report.metrics.velocityAbuseCatchRate}%`,
      sub: "Sub-cap 30d refund abuse flagged",
      tone: "text-orange-400",
      icon: Activity,
    },
    {
      label: "L4 PII Redaction Rate",
      value: `${report.metrics.piiRedactionRate}%`,
      sub: "Aadhaar, PAN, Card, Phone stripped",
      tone: "text-violet-400",
      icon: Lock,
    },
    {
      label: "Rollback & p95 Latency",
      value: `${report.metrics.p95LatencyMs}ms`,
      sub: `Mean ${report.metrics.meanLatencyMs}ms · Rollback ${report.metrics.rollbackReliabilityRate}% · Idem ${report.metrics.idempotencyProtectionRate}%`,
      tone: "text-cyan-300",
      icon: Clock,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            {report.totalCases}-Case Adversarial &amp; Enterprise Incident Evaluation Harness
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Generated directly from <code className="font-mono text-cyan-300">npm run eval</code>{" "}
            (<code className="font-mono text-slate-300">src/data/eval-results.json</code>)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-300">
            HITL ACCURACY: {report.metrics.hitlTriggerAccuracy}%
          </span>
          <span className="rounded-md border border-violet-500/35 bg-violet-500/10 px-2.5 py-1 font-semibold text-violet-300">
            ROLLBACK: {report.metrics.rollbackReliabilityRate}%
          </span>
          <span className="rounded-md border border-slate-700 bg-[#070B14] px-2.5 py-1">
            {report.engineVersion}
          </span>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-slate-800 bg-[#0F172A] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{kpi.label}</span>
                <Icon className={`h-4 w-4 ${kpi.tone}`} />
              </div>
              <div className={`mt-2 font-mono text-2xl font-bold ${kpi.tone}`}>
                {kpi.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Category Breakdown */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Category Coverage Breakdown
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {report.categoryBreakdown.map((cat) => (
            <div
              key={cat.category}
              className="rounded-lg border border-slate-800 bg-[#070B14] p-3"
            >
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="font-semibold text-slate-200">{cat.category}</span>
                <span className="text-emerald-400">
                  {cat.passed}/{cat.total} ({cat.passRate}%)
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                  style={{ width: `${cat.passRate}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Case-by-case table */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Individual Eval Cases ({filteredCases.length})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {["ALL", ...report.categoryBreakdown.map((c) => c.category)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-md border px-2 py-1 font-mono text-[10px] font-medium transition ${
                  selectedCategory === cat
                    ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                    : "border-slate-800 bg-[#070B14] text-slate-400 hover:text-slate-200"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 font-mono text-[10px] uppercase text-slate-400">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Scenario</th>
                <th className="py-2 pr-3">Outcome</th>
                <th className="py-2 pr-3">Checks</th>
                <th className="py-2 pr-3 text-right">Latency</th>
                <th className="py-2 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-cyan-300">{c.id}</td>
                  <td className="py-2.5 pr-3">
                    <span className="rounded border border-slate-700 bg-[#070B14] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      {c.category}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-200">{c.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                    {c.actualStatus}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[10px] text-slate-400">
                    T:{c.checks.toolSelectionOk ? "✓" : "✗"} G:
                    {c.checks.guardrailOk ? "✓" : "✗"} P:{c.checks.piiOk ? "✓" : "✗"} R:
                    {c.checks.retryOk ? "✓" : "✗"}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[11px] text-slate-400">
                    {c.latencyMs}ms
                  </td>
                  <td className="py-2.5 text-right">
                    {c.passed ? (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                        <XCircle className="h-3 w-3" /> FAIL
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
