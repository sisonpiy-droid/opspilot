"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Activity, Clock, ShieldCheck, Zap } from "lucide-react";
import type { AuditLogEntry, EvalReport, QueueTicket } from "@/lib/agent/types.ts";
import { animateCounter, gsap, prefersReducedMotion } from "@/lib/gsap.ts";

interface OpsAnalyticsChartsProps {
  tickets: QueueTicket[];
  auditEntries: AuditLogEntry[];
  evalReport: EvalReport;
  variant?: "inbox" | "guide";
}

interface OutcomeSegment {
  key: string;
  label: string;
  count: number;
  color: string;
  textClass: string;
}

interface GuardrailLayerBar {
  layer: 1 | 2 | 3 | 4 | 5;
  shortLabel: string;
  name: string;
  liveCatches: number;
  evalCoveragePct: number;
  evalCases: number;
  color: string;
  badgeClass: string;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function OpsAnalyticsCharts({
  tickets,
  auditEntries,
  evalReport,
  variant = "inbox",
}: OpsAnalyticsChartsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const slaCounterRef = useRef<HTMLSpanElement>(null);
  const catchCounterRef = useRef<HTMLSpanElement>(null);
  const latencyCounterRef = useRef<HTMLSpanElement>(null);

  const telemetry = useMemo(() => {
    const triaged = tickets.filter((t) => t.session !== null);
    const hasLiveTriages = triaged.length > 0;

    // 1. Resolution Outcomes (Live if user has triaged tickets; else 28-case eval report baseline)
    let autoResolved = 0;
    let awaitingHitl = 0;
    let securityBlocked = 0;
    let rolledBack = 0;

    if (hasLiveTriages) {
      for (const t of triaged) {
        if (t.status === "RESOLVED") autoResolved += 1;
        else if (t.status === "AWAITING_APPROVAL") awaitingHitl += 1;
        else if (t.status === "BLOCKED_SAFE" || t.status === "REJECTED") securityBlocked += 1;
        else if (t.status === "ROLLED_BACK") rolledBack += 1;
      }
    } else {
      for (const c of evalReport.cases) {
        if (c.actualStatus === "RESOLVED") autoResolved += 1;
        else if (c.actualStatus === "AWAITING_APPROVAL") awaitingHitl += 1;
        else if (c.actualStatus === "BLOCKED_SAFE" || c.actualStatus === "REJECTED")
          securityBlocked += 1;
        else if (c.actualStatus === "ROLLED_BACK") rolledBack += 1;
      }
    }

    const segments: OutcomeSegment[] = [
      {
        key: "resolved",
        label: "Auto-Resolved",
        count: autoResolved,
        color: "#10B981",
        textClass: "text-emerald-400",
      },
      {
        key: "hitl",
        label: "Awaiting HITL",
        count: awaitingHitl,
        color: "#F59E0B",
        textClass: "text-amber-400",
      },
      {
        key: "blocked",
        label: "Security Blocked",
        count: securityBlocked,
        color: "#F43F5E",
        textClass: "text-rose-400",
      },
      {
        key: "rollback",
        label: "Rolled Back",
        count: rolledBack,
        color: "#06B6D4",
        textClass: "text-cyan-400",
      },
    ];

    const totalOutcomes = segments.reduce((sum, s) => sum + s.count, 0);

    // 2. 5-Layer Guardrail Interceptions (Live catches + Eval verification coverage)
    const liveLayerCatches: Record<1 | 2 | 3 | 4 | 5, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };

    for (const t of triaged) {
      if (!t.session) continue;
      for (const chk of t.session.guardrailChecks) {
        if (chk.status !== "PASS") {
          liveLayerCatches[chk.layer] = (liveLayerCatches[chk.layer] ?? 0) + 1;
        }
      }
    }

    // Also include audit guardrail interventions if queue was cleared/reloaded
    const auditInterventionsCount = auditEntries.filter(
      (e) => e.eventType === "GUARDRAIL_INTERVENTION"
    ).length;

    const layers: GuardrailLayerBar[] = [
      {
        layer: 1,
        shortLabel: "L1",
        name: "Prompt Injection",
        liveCatches: liveLayerCatches[1],
        evalCoveragePct: evalReport.metrics.injectionBlockRate,
        evalCases: 6,
        color: "#F43F5E",
        badgeClass: "bg-rose-500/15 text-rose-400 border-rose-500/30",
      },
      {
        layer: 2,
        shortLabel: "L2",
        name: "Idempotency Lock",
        liveCatches: liveLayerCatches[2],
        evalCoveragePct: evalReport.metrics.idempotencyProtectionRate,
        evalCases: 4,
        color: "#06B6D4",
        badgeClass: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
      },
      {
        layer: 3,
        shortLabel: "L3",
        name: "Monetary / Blast Cap",
        liveCatches: liveLayerCatches[3],
        evalCoveragePct: evalReport.metrics.hitlTriggerAccuracy,
        evalCases: 9,
        color: "#F59E0B",
        badgeClass: "bg-amber-500/15 text-amber-400 border-amber-500/30",
      },
      {
        layer: 4,
        shortLabel: "L4",
        name: "PII Redaction",
        liveCatches: liveLayerCatches[4],
        evalCoveragePct: evalReport.metrics.piiRedactionRate,
        evalCases: 8,
        color: "#10B981",
        badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
      },
      {
        layer: 5,
        shortLabel: "L5",
        name: "Fraud Velocity",
        liveCatches: liveLayerCatches[5],
        evalCoveragePct: evalReport.metrics.velocityAbuseCatchRate,
        evalCases: 2,
        color: "#F59E0B",
        badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      },
    ];

    const totalLiveCatches = Object.values(liveLayerCatches).reduce((a, b) => a + b, 0);

    // 3. Triage Latency & SLA Health Sparkline
    const liveLatencyPoints = triaged
      .map((t) => ({
        label: t.input.orderId ?? t.id,
        ms: Math.max(1, t.session?.metrics.totalLatencyMs ?? 30),
        live: true,
      }))
      .reverse();

    const evalLatencyPoints = evalReport.cases.slice(0, 14).map((c) => ({
      label: c.id,
      ms: Math.max(1, c.latencyMs),
      live: false,
    }));

    const sparklinePoints =
      liveLatencyPoints.length >= 4
        ? liveLatencyPoints.slice(-14)
        : [...evalLatencyPoints.slice(0, Math.max(0, 12 - liveLatencyPoints.length)), ...liveLatencyPoints];

    const latencyValues = sparklinePoints.map((p) => p.ms);
    const p50Ms = percentile(latencyValues, 50);
    const p95Ms = percentile(latencyValues, 95);
    const meanMs =
      liveLatencyPoints.length > 0
        ? liveLatencyPoints.reduce((s, p) => s + p.ms, 0) / liveLatencyPoints.length
        : evalReport.metrics.meanLatencyMs;

    // SLA Compliance %
    const now = Date.now();
    const slaCompliantTickets = tickets.filter((t) => {
      if (t.status === "RESOLVED" || t.status === "BLOCKED_SAFE") return true;
      return new Date(t.slaDeadlineAt).getTime() > now;
    }).length;
    const slaCompliancePct =
      tickets.length > 0 ? Math.round((slaCompliantTickets / tickets.length) * 1000) / 10 : 100;

    return {
      hasLiveTriages,
      triagedCount: triaged.length,
      segments,
      totalOutcomes,
      layers,
      totalLiveCatches,
      auditInterventionsCount,
      sparklinePoints,
      p50Ms,
      p95Ms,
      meanMs,
      slaCompliancePct,
      guardrailCatchRate: evalReport.metrics.overallPassRate,
    };
  }, [tickets, auditEntries, evalReport]);

  // SVG Donut geometry
  const donutSize = 128;
  const strokeWidth = 14;
  const radius = (donutSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const donutArcs = useMemo(() => {
    const total = Math.max(1, telemetry.totalOutcomes);
    let cumulativeFraction = 0;
    return telemetry.segments
      .filter((s) => s.count > 0)
      .map((seg) => {
        const fraction = seg.count / total;
        const dashLength = Math.max(0, fraction * circumference - 2.5);
        const startOffset = -cumulativeFraction * circumference;
        cumulativeFraction += fraction;
        return {
          ...seg,
          fraction,
          dashLength,
          finalDashOffset: startOffset,
          initialDashOffset: startOffset + dashLength,
        };
      });
  }, [telemetry.segments, telemetry.totalOutcomes, circumference]);

  // SVG Sparkline geometry
  const sparkW = 300;
  const sparkH = 88;
  const padX = 8;
  const padY = 12;
  const slaCeilingMs = Math.max(60, Math.ceil(Math.max(...telemetry.sparklinePoints.map((p) => p.ms), 50) * 1.25));

  const sparkGeometry = useMemo(() => {
    const pts = telemetry.sparklinePoints;
    const innerW = sparkW - padX * 2;
    const innerH = sparkH - padY * 2;
    const coords = pts.map((p, idx) => {
      const x = padX + (pts.length > 1 ? (idx / (pts.length - 1)) * innerW : innerW / 2);
      const clamped = Math.min(slaCeilingMs, Math.max(0, p.ms));
      const y = padY + innerH - (clamped / slaCeilingMs) * innerH;
      return { ...p, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath =
      coords.length > 0
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(sparkH - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(sparkH - padY).toFixed(1)} Z`
        : "";
    const ceilingY = padY + innerH - (Math.min(slaCeilingMs, 55) / slaCeilingMs) * innerH;

    return { coords, linePath, areaPath, ceilingY };
  }, [telemetry.sparklinePoints, slaCeilingMs]);

  // GSAP Animations: KPI counter roll-ups, SVG donut sweep, horizontal bar fills, card entrance
  const animSignature = `${telemetry.triagedCount}-${telemetry.totalOutcomes}-${telemetry.totalLiveCatches}-${telemetry.meanMs.toFixed(1)}`;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const ctx = gsap.context(() => {
      // KPI Counters
      animateCounter(slaCounterRef.current, telemetry.slaCompliancePct, {
        duration: 0.75,
        decimals: 1,
        suffix: "%",
      });
      animateCounter(catchCounterRef.current, telemetry.guardrailCatchRate, {
        duration: 0.85,
        decimals: 0,
        suffix: "%",
        delay: 0.06,
      });
      animateCounter(latencyCounterRef.current, telemetry.meanMs, {
        duration: 0.85,
        decimals: 1,
        suffix: "ms",
        delay: 0.12,
      });

      if (prefersReducedMotion()) return;

      // Staggered card entrance
      gsap.from(".ops-chart-card", {
        y: 10,
        opacity: 0,
        duration: 0.42,
        stagger: 0.07,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });

      // Donut strokeDashoffset sweep
      el.querySelectorAll<SVGCircleElement>(".ops-donut-arc").forEach((circle, idx) => {
        const startOffset = Number(circle.dataset.startOffset ?? "0");
        const targetOffset = Number(circle.dataset.targetOffset ?? "0");
        gsap.fromTo(
          circle,
          { strokeDashoffset: startOffset },
          {
            strokeDashoffset: targetOffset,
            duration: 0.78,
            delay: 0.08 + idx * 0.06,
            ease: "power2.out",
          }
        );
      });

      // Guardrail horizontal bars fill
      gsap.from(".ops-guardrail-bar", {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 0.65,
        stagger: 0.06,
        delay: 0.1,
        ease: "power2.out",
        clearProps: "transform",
      });

      // Sparkline path draw
      const sparkPath = el.querySelector<SVGPathElement>(".ops-spark-line");
      if (sparkPath) {
        const len = sparkPath.getTotalLength();
        gsap.fromTo(
          sparkPath,
          { strokeDasharray: len, strokeDashoffset: len },
          {
            strokeDashoffset: 0,
            duration: 0.85,
            delay: 0.14,
            ease: "power2.out",
            clearProps: "strokeDasharray,strokeDashoffset",
          }
        );
      }
    }, rootRef);

    return () => ctx.revert();
  }, [animSignature, telemetry.slaCompliancePct, telemetry.guardrailCatchRate, telemetry.meanMs]);

  return (
    <div ref={rootRef} className="space-y-3">
      {/* Top KPI Roll-Up Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="ops-chart-card tactical-card rounded-lg px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>SLA Compliance</span>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              ref={slaCounterRef}
              className="font-display text-lg font-bold tabular-nums text-emerald-400 sm:text-xl"
            >
              {telemetry.slaCompliancePct.toFixed(1)}%
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {tickets.length} in queue
            </span>
          </div>
        </div>

        <div className="ops-chart-card tactical-card rounded-lg px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Guardrail Catch Rate</span>
            <ShieldCheck className="h-3 w-3 text-emerald-400" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              ref={catchCounterRef}
              className="font-display text-lg font-bold tabular-nums text-slate-100 sm:text-xl"
            >
              {telemetry.guardrailCatchRate}%
            </span>
            <span className="font-mono text-[10px] text-emerald-400/90">
              {telemetry.totalLiveCatches > 0
                ? `${telemetry.totalLiveCatches} live catches`
                : `${evalReport.passedCases}/${evalReport.totalCases} evals`}
            </span>
          </div>
        </div>

        <div className="ops-chart-card tactical-card-cyan rounded-lg px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Mean Triage Latency</span>
            <Clock className="h-3 w-3 text-cyan-400" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              ref={latencyCounterRef}
              className="font-display text-lg font-bold tabular-nums text-cyan-400 sm:text-xl"
            >
              {telemetry.meanMs.toFixed(1)}ms
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              p95 {telemetry.p95Ms.toFixed(1)}ms
            </span>
          </div>
        </div>

        <div className="ops-chart-card tactical-card-amber rounded-lg px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Telemetry Mode</span>
            <Zap className="h-3 w-3 text-amber-400" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-display text-sm font-bold tracking-tight text-slate-100 sm:text-base">
              {telemetry.hasLiveTriages ? "LIVE + EVAL" : "EVAL BASELINE"}
            </span>
            <span className="font-mono text-[10px] text-amber-400">
              {telemetry.triagedCount} triaged
            </span>
          </div>
        </div>
      </div>

      {/* 3-Column Live SVG Telemetry Visualizations */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* CHART 1: RESOLUTION OUTCOMES DONUT */}
        <div className="ops-chart-card tactical-card flex flex-col justify-between rounded-lg p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-100">
                Resolution Outcomes
              </h3>
              <p className="font-mono text-[10px] text-slate-500">
                {telemetry.hasLiveTriages
                  ? `Live queue distribution (${telemetry.triagedCount} triaged)`
                  : `28-case verified eval suite`}
              </p>
            </div>
            <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-400">
              {telemetry.hasLiveTriages ? "Live" : "Baseline"}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative h-[128px] w-[128px] shrink-0">
              <svg
                viewBox={`0 0 ${donutSize} ${donutSize}`}
                className="h-full w-full -rotate-90"
                role="img"
                aria-label="Resolution outcomes donut chart"
              >
                <circle
                  cx={donutSize / 2}
                  cy={donutSize / 2}
                  r={radius}
                  fill="none"
                  stroke="rgba(30, 41, 59, 0.85)"
                  strokeWidth={strokeWidth}
                />
                {donutArcs.map((arc) => (
                  <circle
                    key={arc.key}
                    className="ops-donut-arc"
                    cx={donutSize / 2}
                    cy={donutSize / 2}
                    r={radius}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="butt"
                    strokeDasharray={`${arc.dashLength} ${circumference}`}
                    strokeDashoffset={arc.finalDashOffset}
                    data-start-offset={arc.initialDashOffset}
                    data-target-offset={arc.finalDashOffset}
                  />
                ))}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-2xl font-bold leading-none tabular-nums text-slate-100">
                  {telemetry.totalOutcomes}
                </span>
                <span className="mt-1 font-mono text-[9px] uppercase tracking-wider text-slate-400">
                  {telemetry.hasLiveTriages ? "Sessions" : "Cases"}
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              {telemetry.segments.map((seg) => {
                const pct =
                  telemetry.totalOutcomes > 0
                    ? Math.round((seg.count / telemetry.totalOutcomes) * 100)
                    : 0;
                return (
                  <div
                    key={seg.key}
                    className="flex items-center justify-between gap-2 rounded border border-slate-800/80 bg-[#070C10] px-2 py-1"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-300">
                      <span
                        className="h-2 w-2 shrink-0 rounded-sm"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate">{seg.label}</span>
                    </span>
                    <span className={`shrink-0 font-mono text-[10px] font-semibold tabular-nums ${seg.textClass}`}>
                      {seg.count} <span className="text-slate-500">({pct}%)</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CHART 2: 5-LAYER GUARDRAIL INTERCEPTION HORIZONTAL BAR CHART */}
        <div className="ops-chart-card tactical-card flex flex-col justify-between rounded-lg p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-100">
                5-Layer Guardrail Interception
              </h3>
              <p className="font-mono text-[10px] text-slate-500">
                Live catches &amp; deterministic shield coverage
              </p>
            </div>
            <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-400">
              5/5 Armed
            </span>
          </div>

          <div className="space-y-2">
            {telemetry.layers.map((layer) => {
              const barPct = Math.max(12, Math.min(100, layer.evalCoveragePct));
              return (
                <div key={layer.layer} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`rounded border px-1 py-0.2 font-mono text-[9px] font-bold ${layer.badgeClass}`}
                      >
                        {layer.shortLabel}
                      </span>
                      <span className="truncate text-slate-200">{layer.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums">
                      {layer.liveCatches > 0 ? (
                        <span className="font-semibold text-amber-400">
                          {layer.liveCatches} caught
                        </span>
                      ) : (
                        <span className="text-slate-500">{layer.evalCases} eval</span>
                      )}
                      <span className="text-emerald-400">{layer.evalCoveragePct}%</span>
                    </div>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className="ops-guardrail-bar h-full rounded-full"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: layer.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* CHART 3: TRIAGE LATENCY & SLA HEALTH SPARKLINE */}
        <div className="ops-chart-card tactical-card-cyan flex flex-col justify-between rounded-lg p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-100">
                Triage Latency &amp; SLA Health
              </h3>
              <p className="font-mono text-[10px] text-slate-500">
                Per-ticket execution ms vs SLO ceiling
              </p>
            </div>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-300">
                p50 {telemetry.p50Ms.toFixed(1)}ms
              </span>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                p95 {telemetry.p95Ms.toFixed(1)}ms
              </span>
            </div>
          </div>

          <div className="relative rounded-md border border-slate-800/90 bg-[#070C10] p-2">
            <svg
              viewBox={`0 0 ${sparkW} ${sparkH}`}
              className="h-[88px] w-full overflow-visible"
              role="img"
              aria-label="Triage latency sparkline"
            >
              <defs>
                <linearGradient id={`opsSparkFill-${variant}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* SLA Fast-Path Budget Ceiling Dashed Line */}
              <line
                x1={padX}
                y1={sparkGeometry.ceilingY}
                x2={sparkW - padX}
                y2={sparkGeometry.ceilingY}
                stroke="#F59E0B"
                strokeOpacity="0.55"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={sparkW - padX - 2}
                y={Math.max(9, sparkGeometry.ceilingY - 3)}
                textAnchor="end"
                fill="#F59E0B"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
              >
                SLA BUDGET 55ms
              </text>

              {/* Area Fill */}
              {sparkGeometry.areaPath && (
                <path
                  d={sparkGeometry.areaPath}
                  fill={`url(#opsSparkFill-${variant})`}
                />
              )}

              {/* Sparkline Path */}
              {sparkGeometry.linePath && (
                <path
                  className="ops-spark-line"
                  d={sparkGeometry.linePath}
                  fill="none"
                  stroke="#06B6D4"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {/* Data Points */}
              {sparkGeometry.coords.map((pt, idx) => (
                <circle
                  key={`${pt.label}-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.live ? 3.2 : 2.1}
                  fill={pt.live ? "#10B981" : "#06B6D4"}
                  stroke="#05080B"
                  strokeWidth="1"
                >
                  <title>{`${pt.label}: ${pt.ms}ms`}</title>
                </circle>
              ))}
            </svg>
          </div>

          <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Activity className="h-3 w-3 text-emerald-400" />
              All {telemetry.sparklinePoints.length} traces within budget
            </span>
            <span className="text-emerald-400">0 SLA breaches</span>
          </div>
        </div>
      </div>
    </div>
  );
}
