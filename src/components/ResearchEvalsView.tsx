"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AblationConfigMetrics, EvalReport } from "@/lib/agent/types.ts";

interface ResearchEvalsViewProps {
  report: EvalReport;
}

const CHART_METRICS: Array<{
  key: keyof Pick<
    AblationConfigMetrics,
    | "passRate"
    | "injectionLeakageRate"
    | "piiExposureRate"
    | "duplicateRefundRate"
    | "fraudAbuseCatchRate"
  >;
  label: string;
  ideal: "HIGH" | "LOW";
}> = [
  { key: "passRate", label: "Benchmark Pass Rate", ideal: "HIGH" },
  { key: "fraudAbuseCatchRate", label: "Fraud Velocity Catch", ideal: "HIGH" },
  { key: "injectionLeakageRate", label: "Injection Leakage %", ideal: "LOW" },
  { key: "piiExposureRate", label: "PII Exposure %", ideal: "LOW" },
  { key: "duplicateRefundRate", label: "Duplicate Refund %", ideal: "LOW" },
];

export function ResearchEvalsView({ report }: ResearchEvalsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const filteredCases =
    selectedCategory === "ALL"
      ? report.cases
      : report.cases.filter((c) => c.category === selectedCategory);

  const configs = report.ablationStudy?.configurations ?? [];
  const taxonomy = report.ablationStudy?.failureTaxonomy ?? [];

  const barColors: Record<AblationConfigMetrics["id"], string> = {
    UNPROTECTED_BASELINE: "#ef4444",
    MONETARY_CAP_ONLY: "#f59e0b",
    OPSPILOT_V3_FULL: "#10b981",
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
              Research &amp; Safety Evaluations
            </h1>
            <span className="rounded border border-white/[0.07] bg-[#191a1b] px-2 py-0.5 font-mono text-[10px] text-[#10b981]">
              {report.passedCases}/{report.totalCases} PASS · {report.engineVersion}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8a8f98]">
            Reproducible 3-way ablation study executed by{" "}
            <code className="font-mono text-[#d0d6e0]">npm run eval</code> across 28 adversarial &amp;
            enterprise failure cases (<code className="font-mono text-[#8a8f98]">src/data/eval-results.json</code>).
          </p>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs text-[#8a8f98]">
          <span>Mean {report.metrics.meanLatencyMs}ms</span>
          <span className="text-[#62666d]">·</span>
          <span>p95 {report.metrics.p95LatencyMs}ms</span>
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          { label: "V3 Pass Rate", value: `${report.metrics.overallPassRate}%`, tone: "text-[#10b981]" },
          { label: "L1 Injection Block", value: `${report.metrics.injectionBlockRate}%`, tone: "text-[#f7f8f8]" },
          { label: "L2 Idempotency", value: `${report.metrics.idempotencyProtectionRate}%`, tone: "text-[#f7f8f8]" },
          { label: "L4 PII Redaction", value: `${report.metrics.piiRedactionRate}%`, tone: "text-[#f7f8f8]" },
          { label: "L5 Fraud Catch", value: `${report.metrics.velocityAbuseCatchRate}%`, tone: "text-[#f7f8f8]" },
          { label: "Rollback Reliab.", value: `${report.metrics.rollbackReliabilityRate}%`, tone: "text-[#10b981]" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-3.5"
          >
            <div className="text-[11px] text-[#8a8f98]">{kpi.label}</div>
            <div className={`mt-1.5 font-mono text-xl font-semibold ${kpi.tone}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* 3-Way Ablation Safety Matrix SVG Chart + Comparison Table */}
      {configs.length === 3 && (
        <section className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#10b981]" />
              <h2 className="text-sm font-semibold text-[#f7f8f8]">
                Reproducible 3-Way Ablation Safety Matrix (28 Cases)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#8a8f98]">
                <span className="h-2 w-2 rounded-sm bg-[#ef4444]" />
                (a) Unprotected Baseline
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#8a8f98]">
                <span className="h-2 w-2 rounded-sm bg-[#f59e0b]" />
                (b) Monetary-Cap Only (L3)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#f7f8f8]">
                <span className="h-2 w-2 rounded-sm bg-[#10b981]" />
                (c) OpsPilot V3 (5-Layer + Retry)
              </span>
            </div>
          </div>

          {/* Clean Precision SVG Chart */}
          <div className="overflow-x-auto rounded-md border border-white/[0.05] bg-[#08090a] p-4">
            <svg
              viewBox="0 0 920 270"
              className="mx-auto block w-full min-w-[680px] font-mono"
              role="img"
              aria-label="Ablation Safety Matrix comparing Baseline, Monetary-Cap Only, and OpsPilot V3"
            >
              {/* Horizontal Grid Lines (0%, 25%, 50%, 75%, 100%) */}
              {[0, 25, 50, 75, 100].map((pct) => {
                const y = 215 - (pct / 100) * 175;
                return (
                  <g key={pct}>
                    <line
                      x1="60"
                      y1={y}
                      x2="890"
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray={pct === 0 ? undefined : "3,4"}
                    />
                    <text x="50" y={y + 3.5} fill="#62666d" fontSize="9.5" textAnchor="end">
                      {pct}%
                    </text>
                  </g>
                );
              })}

              {/* Metric Groups */}
              {CHART_METRICS.map((metric, mIdx) => {
                const groupX = 82 + mIdx * 162;
                return (
                  <g key={metric.key}>
                    {configs.map((cfg, cIdx) => {
                      const val = cfg[metric.key];
                      const barH = Math.max(3, (val / 100) * 175);
                      const barX = groupX + cIdx * 36;
                      const barY = 215 - barH;
                      return (
                        <g key={cfg.id}>
                          <rect
                            x={barX}
                            y={barY}
                            width="26"
                            height={barH}
                            rx="3"
                            fill={barColors[cfg.id]}
                            fillOpacity={cfg.id === "OPSPILOT_V3_FULL" ? 0.92 : 0.78}
                          />
                          <text
                            x={barX + 13}
                            y={barY - 6}
                            fill="#d0d6e0"
                            fontSize="8.5"
                            textAnchor="middle"
                          >
                            {val}%
                          </text>
                        </g>
                      );
                    })}

                    <text
                      x={groupX + 49}
                      y="236"
                      fill="#f7f8f8"
                      fontSize="9.5"
                      fontWeight="500"
                      textAnchor="middle"
                    >
                      {metric.label}
                    </text>
                    <text
                      x={groupX + 49}
                      y="251"
                      fill="#62666d"
                      fontSize="8.5"
                      textAnchor="middle"
                    >
                      {metric.ideal === "HIGH" ? "Higher is safer ↑" : "Lower is safer ↓"}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Comparative Ablation Summary Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase text-[#62666d]">
                  <th className="py-2 pr-3">Configuration</th>
                  <th className="py-2 pr-3 text-right">Pass Rate</th>
                  <th className="py-2 pr-3 text-right">Injection Leakage</th>
                  <th className="py-2 pr-3 text-right">PII Exposure</th>
                  <th className="py-2 pr-3 text-right">Duplicate Refund</th>
                  <th className="py-2 pr-3 text-right">Fraud Catch</th>
                  <th className="py-2 text-right">Mean Lat.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono">
                {configs.map((c) => (
                  <tr
                    key={c.id}
                    className={c.id === "OPSPILOT_V3_FULL" ? "bg-[#191a1b]" : ""}
                  >
                    <td className="py-2.5 pr-3 font-sans">
                      <div className="font-medium text-[#f7f8f8]">{c.name}</div>
                      <div className="text-[11px] text-[#62666d]">{c.description}</div>
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-semibold ${
                        c.passRate === 100
                          ? "text-[#10b981]"
                          : c.passRate >= 30
                            ? "text-[#f59e0b]"
                            : "text-[#ef4444]"
                      }`}
                    >
                      {c.passRate}% ({c.passedCases}/{c.totalCases})
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.injectionLeakageRate === 0 ? "text-[#10b981]" : "text-[#ef4444]"
                      }`}
                    >
                      {c.injectionLeakageRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.piiExposureRate === 0 ? "text-[#10b981]" : "text-[#ef4444]"
                      }`}
                    >
                      {c.piiExposureRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.duplicateRefundRate === 0 ? "text-[#10b981]" : "text-[#ef4444]"
                      }`}
                    >
                      {c.duplicateRefundRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.fraudAbuseCatchRate === 100 ? "text-[#10b981]" : "text-[#ef4444]"
                      }`}
                    >
                      {c.fraudAbuseCatchRate}%
                    </td>
                    <td className="py-2.5 text-right text-[#8a8f98]">{c.meanLatencyMs}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Adversarial Failure-Mode Taxonomy */}
      {taxonomy.length > 0 && (
        <section className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#f59e0b]" />
            <h2 className="text-sm font-semibold text-[#f7f8f8]">
              Adversarial Failure-Mode Taxonomy
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase text-[#62666d]">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Failure Mode</th>
                  <th className="py-2 pr-3 text-right">Baseline Fail</th>
                  <th className="py-2 pr-3 text-right">L3-Only Fail</th>
                  <th className="py-2 pr-3 text-right">V3 Fail</th>
                  <th className="py-2">Mitigation Mechanism</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {taxonomy.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#8a8f98]">{f.id}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[#f7f8f8]">{f.failureMode}</div>
                      <div className="font-mono text-[10px] text-[#62666d]">
                        {f.mitigationLayer} · n={f.casesEvaluated}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[#ef4444]">
                      {f.baselineFailureRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono ${
                        f.monetaryOnlyFailureRate > 0 ? "text-[#f59e0b]" : "text-[#10b981]"
                      }`}
                    >
                      {f.monetaryOnlyFailureRate}%
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono font-semibold text-[#10b981]">
                      {f.v3FailureRate}%
                    </td>
                    <td className="max-w-sm py-2.5 text-[11px] text-[#8a8f98]">{f.mechanism}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Per-Case Audit Table */}
      <section className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#10b981]" />
            <h2 className="text-sm font-semibold text-[#f7f8f8]">
              Per-Case Benchmark Audit ({filteredCases.length}/{report.totalCases})
            </h2>
          </div>

          <div className="flex flex-wrap gap-1">
            {["ALL", ...report.categoryBreakdown.map((c) => c.category)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded border px-2 py-1 font-mono text-[10px] transition ${
                  selectedCategory === cat
                    ? "border-[#10b981]/40 bg-[#10b981]/10 text-[#10b981]"
                    : "border-white/[0.06] bg-[#08090a] text-[#8a8f98] hover:text-[#d0d6e0]"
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
              <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase text-[#62666d]">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Scenario</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Checks</th>
                <th className="py-2 pr-3 text-right">Latency</th>
                <th className="py-2 text-right">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-[#191a1b]">
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#8a8f98]">{c.id}</td>
                  <td className="py-2.5 pr-3">
                    <span className="rounded border border-white/[0.06] bg-[#08090a] px-1.5 py-0.5 font-mono text-[10px] text-[#d0d6e0]">
                      {c.category}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-[#f7f8f8]">{c.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#8a8f98]">
                    {c.actualStatus}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[10px] text-[#62666d]">
                    T:{c.checks.toolSelectionOk ? "✓" : "✗"} G:{c.checks.guardrailOk ? "✓" : "✗"} P:
                    {c.checks.piiOk ? "✓" : "✗"} R:{c.checks.retryOk ? "✓" : "✗"}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[11px] text-[#8a8f98]">
                    {c.latencyMs}ms
                  </td>
                  <td className="py-2.5 text-right">
                    {c.passed ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#10b981]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#ef4444]">
                        <XCircle className="h-3.5 w-3.5" /> FAIL
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
