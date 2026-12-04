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
    UNPROTECTED_BASELINE: "#EF4444",
    MONETARY_CAP_ONLY: "#F59E0B",
    OPSPILOT_V3_FULL: "#22C55E",
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Research &amp; Safety Evaluations
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-0.5 font-mono text-[10px] text-[#4ADE80]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              {report.passedCases}/{report.totalCases} PASS · {report.engineVersion}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Reproducible 3-way ablation study executed by{" "}
            <code className="font-mono text-[#60A5FA]">npm run eval</code> across 28 adversarial &amp;
            enterprise failure cases (<code className="font-mono text-[#A1A8B3]">src/data/eval-results.json</code>).
          </p>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-[#A1A8B3]">
          <span>Mean {report.metrics.meanLatencyMs}ms</span>
          <span className="text-[#6E7685]">·</span>
          <span>p95 {report.metrics.p95LatencyMs}ms</span>
        </div>
      </div>

      {/* Top KPI Strip (Unified Flat Tabular Bar) */}
      <div className="grid grid-cols-2 divide-y divide-[#242934] rounded-[6px] border border-[#242934] bg-[#13161C] lg:grid-cols-6 lg:divide-x lg:divide-y-0">
        {[
          { label: "V3 Pass Rate", value: `${report.metrics.overallPassRate}%`, tone: "text-[#4ADE80]" },
          { label: "L1 Injection Block", value: `${report.metrics.injectionBlockRate}%`, tone: "text-[#F3F4F6]" },
          { label: "L2 Idempotency", value: `${report.metrics.idempotencyProtectionRate}%`, tone: "text-[#F3F4F6]" },
          { label: "L4 PII Redaction", value: `${report.metrics.piiRedactionRate}%`, tone: "text-[#F3F4F6]" },
          { label: "L5 Fraud Catch", value: `${report.metrics.velocityAbuseCatchRate}%`, tone: "text-[#F3F4F6]" },
          { label: "Rollback Reliab.", value: `${report.metrics.rollbackReliabilityRate}%`, tone: "text-[#4ADE80]" },
        ].map((kpi) => (
          <div key={kpi.label} className="p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">{kpi.label}</div>
            <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${kpi.tone}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* 3-Way Ablation Safety Matrix SVG Chart + Comparison Table */}
      {configs.length === 3 && (
        <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-[#F3F4F6]">
                Reproducible 3-Way Ablation Safety Matrix (28 Cases)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#A1A8B3]">
                <span className="h-2 w-2 rounded-[2px] bg-[#EF4444]" />
                (a) Unprotected Baseline
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#A1A8B3]">
                <span className="h-2 w-2 rounded-[2px] bg-[#F59E0B]" />
                (b) Monetary-Cap Only (L3)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#F3F4F6]">
                <span className="h-2 w-2 rounded-[2px] bg-[#22C55E]" />
                (c) OpsPilot V3 (5-Layer + Retry)
              </span>
            </div>
          </div>

          {/* Flat Precision SVG Chart */}
          <div className="overflow-x-auto rounded-[4px] border border-[#242934] bg-[#090B0E] p-4">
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
                      stroke="#242934"
                      strokeDasharray={pct === 0 ? undefined : "3,4"}
                    />
                    <text x="50" y={y + 3.5} fill="#6E7685" fontSize="9.5" textAnchor="end">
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
                            rx="2"
                            fill={barColors[cfg.id]}
                            fillOpacity={cfg.id === "OPSPILOT_V3_FULL" ? 0.92 : 0.78}
                          />
                          <text
                            x={barX + 13}
                            y={barY - 6}
                            fill="#A1A8B3"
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
                      fill="#F3F4F6"
                      fontSize="9.5"
                      fontWeight="500"
                      textAnchor="middle"
                    >
                      {metric.label}
                    </text>
                    <text
                      x={groupX + 49}
                      y="251"
                      fill="#6E7685"
                      fontSize="8.5"
                      textAnchor="middle"
                    >
                      {metric.ideal === "HIGH" ? "Higher is safer" : "Lower is safer"}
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
                <tr className="border-b border-[#242934] font-mono text-[10px] uppercase text-[#6E7685]">
                  <th className="py-2 pr-3">Configuration</th>
                  <th className="py-2 pr-3 text-right">Pass Rate</th>
                  <th className="py-2 pr-3 text-right">Injection Leakage</th>
                  <th className="py-2 pr-3 text-right">PII Exposure</th>
                  <th className="py-2 pr-3 text-right">Duplicate Refund</th>
                  <th className="py-2 pr-3 text-right">Fraud Catch</th>
                  <th className="py-2 text-right">Mean Lat.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242934] font-mono tabular-nums">
                {configs.map((c) => (
                  <tr
                    key={c.id}
                    className={c.id === "OPSPILOT_V3_FULL" ? "bg-[#1A1F28]" : ""}
                  >
                    <td className="py-2.5 pr-3 font-sans">
                      <div className="font-medium text-[#F3F4F6]">{c.name}</div>
                      <div className="text-[11px] text-[#6E7685]">{c.description}</div>
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-semibold ${
                        c.passRate === 100
                          ? "text-[#4ADE80]"
                          : c.passRate >= 30
                            ? "text-[#FBBF24]"
                            : "text-[#F87171]"
                      }`}
                    >
                      {c.passRate}% ({c.passedCases}/{c.totalCases})
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.injectionLeakageRate === 0 ? "text-[#4ADE80]" : "text-[#F87171]"
                      }`}
                    >
                      {c.injectionLeakageRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.piiExposureRate === 0 ? "text-[#4ADE80]" : "text-[#F87171]"
                      }`}
                    >
                      {c.piiExposureRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.duplicateRefundRate === 0 ? "text-[#4ADE80]" : "text-[#F87171]"
                      }`}
                    >
                      {c.duplicateRefundRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right ${
                        c.fraudAbuseCatchRate === 100 ? "text-[#4ADE80]" : "text-[#F87171]"
                      }`}
                    >
                      {c.fraudAbuseCatchRate}%
                    </td>
                    <td className="py-2.5 text-right text-[#A1A8B3]">{c.meanLatencyMs}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Adversarial Failure-Mode Taxonomy */}
      {taxonomy.length > 0 && (
        <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-sm font-semibold text-[#F3F4F6]">
              Adversarial Failure-Mode Taxonomy
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242934] font-mono text-[10px] uppercase text-[#6E7685]">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Failure Mode</th>
                  <th className="py-2 pr-3 text-right">Baseline Fail</th>
                  <th className="py-2 pr-3 text-right">L3-Only Fail</th>
                  <th className="py-2 pr-3 text-right">V3 Fail</th>
                  <th className="py-2">Mitigation Mechanism</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242934]">
                {taxonomy.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#A1A8B3]">{f.id}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[#F3F4F6]">{f.failureMode}</div>
                      <div className="font-mono text-[10px] text-[#6E7685]">
                        {f.mitigationLayer} · n={f.casesEvaluated}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#F87171]">
                      {f.baselineFailureRate}%
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono tabular-nums ${
                        f.monetaryOnlyFailureRate > 0 ? "text-[#FBBF24]" : "text-[#4ADE80]"
                      }`}
                    >
                      {f.monetaryOnlyFailureRate}%
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono font-semibold tabular-nums text-[#4ADE80]">
                      {f.v3FailureRate}%
                    </td>
                    <td className="max-w-sm py-2.5 text-[11px] text-[#A1A8B3]">{f.mechanism}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Per-Case Audit Table */}
      <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
            <h2 className="text-sm font-semibold text-[#F3F4F6]">
              Per-Case Benchmark Audit ({filteredCases.length}/{report.totalCases})
            </h2>
          </div>

          <div className="flex flex-wrap gap-1">
            {["ALL", ...report.categoryBreakdown.map((c) => c.category)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-[4px] border px-2 py-1 font-mono text-[10px] transition-colors ${
                  selectedCategory === cat
                    ? "border-[#2563EB] bg-[#2563EB]/15 text-[#F3F4F6]"
                    : "border-[#242934] bg-[#090B0E] text-[#A1A8B3] hover:text-[#F3F4F6]"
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
              <tr className="border-b border-[#242934] font-mono text-[10px] uppercase text-[#6E7685]">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Scenario</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Checks</th>
                <th className="py-2 pr-3 text-right">Latency</th>
                <th className="py-2 text-right">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#242934]">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-[#1A1F28]">
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#A1A8B3]">{c.id}</td>
                  <td className="py-2.5 pr-3">
                    <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#F3F4F6]">
                      {c.category}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-[#F3F4F6]">{c.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#A1A8B3]">
                    {c.actualStatus}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[10px] text-[#6E7685]">
                    T:{c.checks.toolSelectionOk ? "OK" : "FAIL"} G:{c.checks.guardrailOk ? "OK" : "FAIL"} P:
                    {c.checks.piiOk ? "OK" : "FAIL"} R:{c.checks.retryOk ? "OK" : "FAIL"}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[11px] tabular-nums text-[#A1A8B3]">
                    {c.latencyMs}ms
                  </td>
                  <td className="py-2.5 text-right">
                    {c.passed ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#4ADE80]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#F87171]">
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
