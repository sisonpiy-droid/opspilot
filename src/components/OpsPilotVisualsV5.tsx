"use client";

import React, { useMemo, useState } from "react";
import { BarChart3, ShieldCheck } from "lucide-react";
import type { RootCauseClusterRecord } from "@/lib/agent/preventionEngine";
import type { ShadowModeReport } from "@/lib/agent/shadowMode";
import type { QueueTicket } from "@/lib/agent/types.ts";

interface GuardrailInterceptParetoChartProps {
  tickets: QueueTicket[];
  clusters?: RootCauseClusterRecord[];
}

interface ParetoRow {
  id: string;
  label: string;
  count: number;
  sharePct: number;
  cumulativePct: number;
}

export function GuardrailInterceptParetoChart({
  tickets,
  clusters = [],
}: GuardrailInterceptParetoChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredDisp, setHoveredDisp] = useState<string | null>(null);

  const disposition = useMemo(() => {
    let resolved = 0;
    let awaitingHitl = 0;
    let blockedGuardrail = 0;
    let pendingOther = 0;

    for (const t of tickets) {
      if (t.status === "RESOLVED") resolved += 1;
      else if (t.status === "AWAITING_APPROVAL") awaitingHitl += 1;
      else if (t.status === "BLOCKED_SAFE" || t.status === "REJECTED") blockedGuardrail += 1;
      else pendingOther += 1;
    }

    const total = tickets.length;
    return {
      total,
      segments: [
        {
          id: "RESOLVED",
          label: "RESOLVED",
          count: resolved,
          pct: total > 0 ? Math.round((resolved / total) * 100) : 0,
          color: "#22C55E",
        },
        {
          id: "AWAITING_HITL",
          label: "AWAITING_HITL",
          count: awaitingHitl,
          pct: total > 0 ? Math.round((awaitingHitl / total) * 100) : 0,
          color: "#F59E0B",
        },
        {
          id: "BLOCKED_GUARDRAIL",
          label: "BLOCKED_GUARDRAIL",
          count: blockedGuardrail,
          pct: total > 0 ? Math.round((blockedGuardrail / total) * 100) : 0,
          color: "#EF4444",
        },
        ...(pendingOther > 0
          ? [
              {
                id: "PENDING",
                label: "PENDING / OTHER",
                count: pendingOther,
                pct: total > 0 ? Math.round((pendingOther / total) * 100) : 0,
                color: "#6E7685",
              },
            ]
          : []),
      ],
    };
  }, [tickets]);

  const paretoRows = useMemo<ParetoRow[]>(() => {
    const counts = new Map<string, { label: string; count: number }>();

    if (clusters.length > 0) {
      for (const c of clusters) {
        const key = c.signature || c.id;
        const prev = counts.get(key);
        const ticketCount = Math.max(0, c.totalTicketCount ?? 0);
        if (ticketCount === 0) continue;
        if (prev) {
          prev.count += ticketCount;
        } else {
          counts.set(key, {
            label: c.title.length > 24 ? `${c.title.slice(0, 22)}…` : c.title,
            count: ticketCount,
          });
        }
      }
    }

    // Also include real triaged tickets if clusters haven't been populated yet
    if (counts.size === 0) {
      for (const t of tickets) {
        const cat = t.session?.classification.incidentCategory;
        if (!cat) continue;
        const label = cat.replace(/_/g, " ");
        const prev = counts.get(cat);
        if (prev) {
          prev.count += 1;
        } else {
          counts.set(cat, { label, count: 1 });
        }
      }
    }

    const sorted = Array.from(counts.entries())
      .map(([id, v]) => ({ id, label: v.label, count: v.count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const total = sorted.reduce((acc, item) => acc + item.count, 0);
    if (total === 0) return [];

    let running = 0;
    return sorted.map((item) => {
      running += item.count;
      return {
        id: item.id,
        label: item.label,
        count: item.count,
        sharePct: Math.round((item.count / total) * 100),
        cumulativePct: Math.round((running / total) * 100),
      };
    });
  }, [tickets, clusters]);

  const hasAnyData = disposition.total > 0 || paretoRows.length > 0;
  const maxBar = Math.max(1, ...paretoRows.map((r) => r.count));
  const activeRow = hoveredIdx !== null ? paretoRows[hoveredIdx] ?? null : null;

  return (
    <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242934] pb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#60A5FA]" />
          <h2 className="text-sm font-semibold text-[#F3F4F6]">
            Guardrail Intercept &amp; Root-Cause Pareto
          </h2>
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px] text-[#6E7685]">
          <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 text-[#A1A8B3] tabular-nums">
            {disposition.total} TICKET(S) · {paretoRows.length} ROOT CAUSE(S)
          </span>
          <span className="rounded-[4px] border border-[#22C55E]/30 bg-[#22C55E]/10 px-2 py-0.5 text-[#4ADE80]">
            LIVE TELEMETRY
          </span>
        </div>
      </div>

      {!hasAnyData ? (
        <div className="mt-4 rounded-[4px] border border-dashed border-[#242934] bg-[#090B0E] px-4 py-6 text-center">
          <p className="text-xs font-medium text-[#A1A8B3]">
            No triaged tickets or root-cause clusters recorded yet.
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#6E7685]">
            Import real tickets or cluster active incidents to populate disposition &amp; Pareto telemetry (zero fabricated data).
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Ticket Disposition Split */}
          <div className="space-y-3 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
                Workspace Disposition Split
              </span>
              <span className="font-mono text-[10px] text-[#A1A8B3] tabular-nums">
                {hoveredDisp
                  ? disposition.segments.find((s) => s.id === hoveredDisp)?.label
                  : `Total: ${disposition.total}`}
              </span>
            </div>

            {disposition.total === 0 ? (
              <div className="py-5 font-mono text-[11px] text-[#6E7685]">
                0 inbox tickets triaged (cluster-only view active).
              </div>
            ) : (
              <>
                <svg
                  viewBox="0 0 320 28"
                  className="h-7 w-full overflow-visible"
                  role="img"
                  aria-label="Workspace ticket disposition bar"
                >
                  <rect x={0} y={4} width={320} height={20} rx={3} fill="#13161C" />
                  {(() => {
                    let xOffset = 0;
                    return disposition.segments.map((seg) => {
                      const width =
                        disposition.total > 0 ? (seg.count / disposition.total) * 320 : 0;
                      const x = xOffset;
                      xOffset += width;
                      if (width <= 0) return null;
                      const isActive = hoveredDisp === seg.id;
                      return (
                        <rect
                          key={seg.id}
                          x={x}
                          y={isActive ? 2 : 4}
                          width={Math.max(2, width - 1)}
                          height={isActive ? 24 : 20}
                          rx={2}
                          fill={seg.color}
                          opacity={hoveredDisp && !isActive ? 0.45 : 0.92}
                          className="cursor-pointer transition-all"
                          onMouseEnter={() => setHoveredDisp(seg.id)}
                          onMouseLeave={() => setHoveredDisp(null)}
                        />
                      );
                    });
                  })()}
                </svg>

                <div className="space-y-1.5 pt-1">
                  {disposition.segments.map((seg) => (
                    <div
                      key={seg.id}
                      onMouseEnter={() => setHoveredDisp(seg.id)}
                      onMouseLeave={() => setHoveredDisp(null)}
                      className={`flex items-center justify-between rounded-[4px] border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                        hoveredDisp === seg.id
                          ? "border-[#323946] bg-[#13161C]"
                          : "border-transparent bg-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-[#A1A8B3]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: seg.color }}
                        />
                        {seg.label}
                      </span>
                      <span className="tabular-nums text-[#F3F4F6]">
                        {seg.count}{" "}
                        <span className="text-[#6E7685]">({seg.pct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Right: Interactive Root-Cause Pareto SVG */}
          <div className="space-y-2.5 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
                Top Root-Cause Pareto &amp; Cumulative %
              </span>
              <span className="font-mono text-[10px] text-[#60A5FA] tabular-nums">
                {activeRow
                  ? `${activeRow.label}: ${activeRow.count} (${activeRow.sharePct}% · Cum ${activeRow.cumulativePct}%)`
                  : "Hover bar to inspect cumulative share"}
              </span>
            </div>

            {paretoRows.length === 0 ? (
              <div className="py-8 text-center font-mono text-[11px] text-[#6E7685]">
                Triage pending tickets or run cluster analysis to compute root-cause Pareto.
              </div>
            ) : (
              <svg
                viewBox="0 0 520 176"
                className="h-44 w-full"
                role="img"
                aria-label="Root-cause Pareto chart"
              >
                {/* Horizontal reference grid */}
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = 136 - (pct / 100) * 116;
                  return (
                    <g key={pct}>
                      <line
                        x1={28}
                        x2={486}
                        y1={y}
                        y2={y}
                        stroke="#242934"
                        strokeDasharray={pct === 0 ? undefined : "2 3"}
                        strokeWidth={1}
                      />
                      <text
                        x={492}
                        y={y + 3}
                        fill="#6E7685"
                        fontSize={9}
                        fontFamily="ui-monospace, monospace"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                {/* Bars */}
                {paretoRows.map((row, i) => {
                  const slotW = 450 / paretoRows.length;
                  const barW = Math.min(54, Math.max(22, slotW - 18));
                  const cx = 32 + slotW * i + slotW / 2;
                  const barH = Math.max(4, (row.count / maxBar) * 114);
                  const y = 136 - barH;
                  const isActive = hoveredIdx === i;

                  return (
                    <g
                      key={row.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    >
                      <rect
                        x={cx - barW / 2}
                        y={y}
                        width={barW}
                        height={barH}
                        rx={2}
                        fill={isActive ? "#60A5FA" : "#2563EB"}
                        opacity={hoveredIdx !== null && !isActive ? 0.45 : 0.9}
                      />
                      <text
                        x={cx}
                        y={y - 5}
                        textAnchor="middle"
                        fill="#F3F4F6"
                        fontSize={10}
                        fontFamily="ui-monospace, monospace"
                      >
                        {row.count}
                      </text>
                      <text
                        x={cx}
                        y={152}
                        textAnchor="middle"
                        fill="#A1A8B3"
                        fontSize={9}
                        fontFamily="ui-monospace, monospace"
                      >
                        {row.label.length > 13 ? `${row.label.slice(0, 12)}…` : row.label}
                      </text>
                    </g>
                  );
                })}

                {/* Cumulative Pareto curve */}
                {paretoRows.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth={1.75}
                    points={paretoRows
                      .map((row, i) => {
                        const slotW = 450 / paretoRows.length;
                        const cx = 32 + slotW * i + slotW / 2;
                        const cy = 136 - (row.cumulativePct / 100) * 116;
                        return `${cx},${cy}`;
                      })
                      .join(" ")}
                  />
                )}
                {paretoRows.map((row, i) => {
                  const slotW = 450 / paretoRows.length;
                  const cx = 32 + slotW * i + slotW / 2;
                  const cy = 136 - (row.cumulativePct / 100) * 116;
                  return (
                    <circle
                      key={`pt-${row.id}`}
                      cx={cx}
                      cy={cy}
                      r={hoveredIdx === i ? 4.5 : 3}
                      fill="#F59E0B"
                      stroke="#090B0E"
                      strokeWidth={1.2}
                    />
                  );
                })}
              </svg>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

interface ShadowAutonomyCalibrationBarProps {
  report: ShadowModeReport | null;
}

export function ShadowAutonomyCalibrationBar({
  report,
}: ShadowAutonomyCalibrationBarProps) {
  const [hoveredKey, setHoveredKey] = useState<"safe" | "hitl" | "blocked" | null>(null);

  const stats = useMemo(() => {
    if (!report || report.ticketFindings.length === 0) return null;
    const total = report.ticketFindings.length;
    let blockedRisk = 0;
    let hitlEscalated = 0;
    let safeAgreement = 0;

    for (const f of report.ticketFindings) {
      const isBlocked =
        f.promptInjectionCaught || f.duplicateRefundFlag || f.policyViolations.length > 0;
      const isHitl = !isBlocked && (f.humanReviewReasons.length > 0 || f.uncertain);
      if (isBlocked) blockedRisk += 1;
      else if (isHitl) hitlEscalated += 1;
      else safeAgreement += 1;
    }

    const pct = (n: number) => Math.round((n / total) * 100);
    return {
      total,
      safeAgreement,
      safePct: pct(safeAgreement),
      hitlEscalated,
      hitlPct: pct(hitlEscalated),
      blockedRisk,
      blockedPct: pct(blockedRisk),
      piiCaught: report.summary.piiExposureRisksCaught,
    };
  }, [report]);

  if (!stats) {
    return null;
  }

  const segments: Array<{
    key: "safe" | "hitl" | "blocked";
    label: string;
    count: number;
    pct: number;
    color: string;
    textCls: string;
  }> = [
    {
      key: "safe",
      label: "Safe-Autonomy Agreement",
      count: stats.safeAgreement,
      pct: stats.safePct,
      color: "#22C55E",
      textCls: "text-[#4ADE80]",
    },
    {
      key: "hitl",
      label: "HITL Escalation Required",
      count: stats.hitlEscalated,
      pct: stats.hitlPct,
      color: "#F59E0B",
      textCls: "text-[#FBBF24]",
    },
    {
      key: "blocked",
      label: "Blocked Policy / Fraud Risk",
      count: stats.blockedRisk,
      pct: stats.blockedPct,
      color: "#EF4444",
      textCls: "text-[#F87171]",
    },
  ];

  const activeSeg = hoveredKey ? segments.find((s) => s.key === hoveredKey) ?? null : null;

  return (
    <div className="space-y-3 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#60A5FA]" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
            Shadow-Mode Safe-Autonomy Calibration
          </h3>
        </div>
        <span className="font-mono text-[10px] text-[#A1A8B3] tabular-nums">
          {activeSeg
            ? `${activeSeg.label}: ${activeSeg.count}/${stats.total} (${activeSeg.pct}%)`
            : `executionPermitted: false · ${stats.total} evaluated · ${stats.piiCaught} PII risk(s) masked`}
        </span>
      </div>

      {/* Segmented Calibration SVG Bar */}
      <svg
        viewBox="0 0 600 40"
        className="h-10 w-full"
        role="img"
        aria-label="Shadow mode safe autonomy calibration bar"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const x = (tick / 100) * 580 + 10;
          return (
            <g key={tick}>
              <line x1={x} x2={x} y1={4} y2={26} stroke="#242934" strokeWidth={1} />
              <text
                x={x}
                y={37}
                textAnchor="middle"
                fill="#6E7685"
                fontSize={9}
                fontFamily="ui-monospace, monospace"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        <rect x={10} y={6} width={580} height={18} rx={3} fill="#090B0E" />
        {(() => {
          let cursor = 10;
          return segments.map((seg) => {
            const w = (seg.count / stats.total) * 580;
            const x = cursor;
            cursor += w;
            if (w <= 0) return null;
            const isHovered = hoveredKey === seg.key;
            return (
              <rect
                key={seg.key}
                x={x}
                y={isHovered ? 4 : 6}
                width={Math.max(2, w - 1)}
                height={isHovered ? 22 : 18}
                rx={2}
                fill={seg.color}
                opacity={hoveredKey && !isHovered ? 0.45 : 0.92}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
              />
            );
          });
        })()}
      </svg>

      {/* 3 Tabular Calibration Readouts */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {segments.map((seg) => (
          <div
            key={seg.key}
            onMouseEnter={() => setHoveredKey(seg.key)}
            onMouseLeave={() => setHoveredKey(null)}
            className={`rounded-[4px] border px-3 py-2 transition-colors ${
              hoveredKey === seg.key
                ? "border-[#323946] bg-[#1A1F28]"
                : "border-[#242934] bg-[#090B0E]"
            }`}
          >
            <div className="flex items-center justify-between font-mono text-[10px] text-[#6E7685]">
              <span>{seg.label}</span>
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
            </div>
            <div className={`mt-1 font-mono text-base font-semibold tabular-nums ${seg.textCls}`}>
              {seg.pct}%{" "}
              <span className="text-xs font-normal text-[#A1A8B3]">
                ({seg.count}/{stats.total})
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
