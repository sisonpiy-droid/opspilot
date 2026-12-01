"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Coins,
  FastForward,
  GitBranch,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import type { DagNodeId, NodeTelemetry, TriageSession } from "@/lib/agent/types.ts";

interface RemediationDagPanelProps {
  session: TriageSession;
  deepTelemetry: boolean;
}

const NODE_POSITIONS: Array<{ id: DagNodeId; x: number; y: number }> = [
  { id: "intake_classifier", x: 24, y: 78 },
  { id: "investigation_swarm", x: 174, y: 78 },
  { id: "causal_correlator", x: 324, y: 78 },
  { id: "remediation_planner", x: 474, y: 78 },
  { id: "guardrail_engine", x: 624, y: 78 },
  { id: "execution_hitl", x: 774, y: 78 },
  { id: "postmortem_publisher", x: 924, y: 78 },
];

const NODE_W = 124;
const NODE_H = 74;

function nodeColors(node: NodeTelemetry, isVisible: boolean, isActiveAnim: boolean) {
  if (!isVisible) {
    return {
      stroke: "#1e293b",
      fill: "rgba(15, 23, 42, 0.55)",
      text: "#64748b",
      sub: "#475569",
    };
  }
  if (isActiveAnim) {
    return {
      stroke: "#22d3ee",
      fill: "rgba(8, 51, 68, 0.7)",
      text: "#ffffff",
      sub: "#67e8f9",
    };
  }
  switch (node.status) {
    case "BLOCKED_RETRIED":
      return {
        stroke: "#fb7185",
        fill: "rgba(136, 19, 55, 0.45)",
        text: "#ffffff",
        sub: "#fda4af",
      };
    case "AWAITING_APPROVAL":
      return {
        stroke: "#fbbf24",
        fill: "rgba(120, 53, 15, 0.45)",
        text: "#ffffff",
        sub: "#fde68a",
      };
    case "ROLLED_BACK":
      return {
        stroke: "#a78bfa",
        fill: "rgba(76, 29, 149, 0.45)",
        text: "#ffffff",
        sub: "#ddd6fe",
      };
    case "PENDING":
      return {
        stroke: "#475569",
        fill: "rgba(30, 41, 59, 0.5)",
        text: "#cbd5e1",
        sub: "#94a3b8",
      };
    default:
      return {
        stroke: "#34d399",
        fill: "rgba(6, 78, 59, 0.42)",
        text: "#ffffff",
        sub: "#6ee7b7",
      };
  }
}

export function RemediationDagPanel({ session, deepTelemetry }: RemediationDagPanelProps) {
  const [revealedCount, setRevealedCount] = useState<number>(7);
  const [animRunId, setAnimRunId] = useState<number>(0);
  const [selectedNodeId, setSelectedNodeId] = useState<DagNodeId | null>(null);
  const [showWaterfallLocal, setShowWaterfallLocal] = useState<boolean>(false);

  const nodes = session.nodeTelemetry ?? [];

  // Animate progressive execution (~2.45s across 7 nodes: 350ms per step) on new session or Replay
  useEffect(() => {
    setRevealedCount(1);
    setSelectedNodeId(null);

    let current = 1;
    const interval = setInterval(() => {
      current += 1;
      setRevealedCount(current);
      if (current >= 7) {
        clearInterval(interval);
      }
    }, 350);

    return () => clearInterval(interval);
  }, [session.sessionId, animRunId]);

  const isAnimating = revealedCount < 7;
  const hasRetryEdge = session.plannerRetries > 0;
  const retryEdgeVisible = hasRetryEdge && revealedCount >= 5;

  const selectedNode = useMemo(
    () => nodes.find((n) => n.nodeId === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const totalWaterfallMs = useMemo(() => {
    if (nodes.length === 0) return 1;
    const last = nodes[nodes.length - 1];
    return Math.max(1, last.startOffsetMs + last.latencyMs);
  }, [nodes]);

  const showWaterfall = deepTelemetry || showWaterfallLocal;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
      {/* Header Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-cyan-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            7-Node Autonomous Command DAG
          </h3>
          {hasRetryEdge && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
              <ShieldAlert className="h-3 w-3" />
              SELF-CORRECTION v1 → v2
            </span>
          )}
          <span className="hidden font-mono text-[10px] text-slate-500 sm:inline">
            Click any node to inspect raw JSON &amp; tokens
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isAnimating ? (
            <button
              type="button"
              onClick={() => setRevealedCount(7)}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
            >
              <FastForward className="h-3 w-3" />
              Skip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAnimRunId((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#070B14] px-2 py-1 font-mono text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              Replay
            </button>
          )}

          {!deepTelemetry && (
            <button
              type="button"
              onClick={() => setShowWaterfallLocal((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] font-medium transition ${
                showWaterfallLocal
                  ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-700 bg-[#070B14] text-slate-300 hover:border-slate-600"
              }`}
            >
              <Activity className="h-3 w-3" />
              {showWaterfallLocal ? "Hide Waterfall" : "Waterfall"}
            </button>
          )}
        </div>
      </div>

      {/* Interactive SVG DAG */}
      <div className="overflow-x-auto rounded-lg border border-slate-800/90 bg-[#040812] p-2.5">
        <svg
          viewBox="0 0 1072 195"
          className="mx-auto block w-full min-w-[780px] font-mono select-none"
          role="img"
          aria-label="7-Node OpsPilot Autonomous Incident Resolution DAG"
        >
          <defs>
            <pattern id="dag-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1e293b" strokeWidth="0.45" />
            </pattern>
            <filter id="rose-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="cyan-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <marker id="dag-arrow-done" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#34d399" />
            </marker>
            <marker id="dag-arrow-idle" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#334155" />
            </marker>
            <marker id="dag-arrow-rose" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#fb7185" />
            </marker>
          </defs>

          <rect width="100%" height="100%" fill="url(#dag-grid)" />

          {/* Forward Edges between Nodes 1..7 */}
          {NODE_POSITIONS.slice(0, -1).map((pos, idx) => {
            const next = NODE_POSITIONS[idx + 1];
            const active = revealedCount > idx + 1;
            return (
              <line
                key={`${pos.id}-edge`}
                x1={pos.x + NODE_W}
                y1={pos.y + NODE_H / 2}
                x2={next.x - 2}
                y2={next.y + NODE_H / 2}
                stroke={active ? "#34d399" : "#334155"}
                strokeWidth={active ? 1.8 : 1.2}
                markerEnd={active ? "url(#dag-arrow-done)" : "url(#dag-arrow-idle)"}
              />
            );
          })}

          {/* Glowing Rose Retry Loop: Guardrail (Node 5) -> Remediation Planner (Node 4) */}
          {retryEdgeVisible && (
            <g filter="url(#rose-glow)">
              <path
                d="M 686 76 C 686 24, 536 24, 536 74"
                fill="none"
                stroke="#fb7185"
                strokeWidth="2.4"
                strokeDasharray="6,4"
                markerEnd="url(#dag-arrow-rose)"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="20"
                  to="0"
                  dur="1.1s"
                  repeatCount="indefinite"
                />
              </path>
              <rect
                x="555"
                y="12"
                width="112"
                height="18"
                rx="4"
                fill="#4c0519"
                stroke="#fb7185"
                strokeWidth="1"
              />
              <text x="611" y="24" fill="#fecdd3" fontSize="8.5" fontWeight="700" textAnchor="middle">
                BLOCKED → RETRY v2
              </text>
            </g>
          )}

          {/* Render 7 Clickable Nodes */}
          {NODE_POSITIONS.map((pos, idx) => {
            const node = nodes[idx];
            if (!node) return null;
            const isVisible = idx < revealedCount;
            const isActiveAnim = isAnimating && idx === revealedCount - 1;
            const isSelected = selectedNodeId === node.nodeId;
            const style = nodeColors(node, isVisible, isActiveAnim);

            return (
              <g
                key={node.nodeId}
                onClick={() =>
                  setSelectedNodeId((prev) => (prev === node.nodeId ? null : node.nodeId))
                }
                style={{ cursor: "pointer" }}
                filter={isActiveAnim || isSelected ? "url(#cyan-glow)" : undefined}
              >
                <rect x={pos.x} y={pos.y} width={NODE_W} height={NODE_H} rx="7" fill="#070B14" />
                <rect
                  x={pos.x}
                  y={pos.y}
                  width={NODE_W}
                  height={NODE_H}
                  rx="7"
                  fill={style.fill}
                  stroke={isSelected ? "#22d3ee" : style.stroke}
                  strokeWidth={isSelected ? 2.4 : 1.5}
                />

                {/* Step badge */}
                <text x={pos.x + 10} y={pos.y + 17} fill={style.sub} fontSize="8" fontWeight="700">
                  0{node.step}
                </text>
                <text
                  x={pos.x + NODE_W - 10}
                  y={pos.y + 17}
                  fill="#94a3b8"
                  fontSize="8"
                  textAnchor="end"
                >
                  {isVisible ? `${node.latencyMs}ms` : "..."}
                </text>

                {/* Short Label */}
                <text
                  x={pos.x + NODE_W / 2}
                  y={pos.y + 40}
                  fill={style.text}
                  fontSize="10.5"
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {node.shortLabel}
                </text>

                {/* Bottom metric */}
                <text
                  x={pos.x + NODE_W / 2}
                  y={pos.y + 58}
                  fill={style.sub}
                  fontSize="8"
                  textAnchor="middle"
                >
                  {isVisible ? `${node.totalTokens} tok` : "queued"}
                </text>
              </g>
            );
          })}

          {/* Progress caption at bottom */}
          <text x="24" y="178" fill="#64748b" fontSize="8.5">
            {isAnimating
              ? `Executing node ${revealedCount}/7...`
              : `Pipeline completed: ${session.metrics.totalLatencyMs}ms · ${session.metrics.totalTokens.toLocaleString()} tokens · $${session.metrics.estimatedCostUsd.toFixed(5)} est. cost`}
          </text>
          <text x="1048" y="178" fill="#22d3ee" fontSize="8.5" textAnchor="end">
            {selectedNode ? `Inspecting Node 0${selectedNode.step}` : "Click any node to inspect payload"}
          </text>
        </svg>
      </div>

      {/* Inline Clickable Node Inspector Drawer */}
      {selectedNode && (
        <div className="mt-3 rounded-lg border border-cyan-500/40 bg-[#070B14] p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-cyan-400" />
                <span className="font-mono text-xs font-bold text-white">
                  {selectedNode.label}
                </span>
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                  {selectedNode.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">{selectedNode.summary}</p>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px]">
              <span className="rounded border border-slate-800 bg-[#0F172A] px-2 py-1 text-cyan-300">
                {selectedNode.latencyMs}ms
              </span>
              <span className="rounded border border-slate-800 bg-[#0F172A] px-2 py-1 text-violet-300">
                {selectedNode.promptTokens}p + {selectedNode.completionTokens}c = {selectedNode.totalTokens} tok
              </span>
              <span className="rounded border border-slate-800 bg-[#0F172A] px-2 py-1 text-emerald-300">
                ${selectedNode.estimatedCostUsd.toFixed(5)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close node inspector"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <pre className="mt-2.5 max-h-56 overflow-auto rounded border border-slate-800 bg-[#040812] p-2.5 font-mono text-[10px] leading-relaxed text-emerald-200">
            {JSON.stringify(selectedNode.payload, null, 2)}
          </pre>
        </div>
      )}

      {/* Latency & Token/Cost Waterfall (shown in Deep Telemetry or when toggled) */}
      {showWaterfall && (
        <div className="mt-3 rounded-lg border border-slate-800 bg-[#070B14] p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              Node Latency, Token &amp; Cost Waterfall
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <CheckCircle2 className="h-3 w-3" /> {totalWaterfallMs.toFixed(1)}ms trace
              </span>
              <span className="inline-flex items-center gap-1 text-violet-300">
                {session.metrics.totalTokens.toLocaleString()} tokens
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Coins className="h-3 w-3" /> ${session.metrics.estimatedCostUsd.toFixed(5)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            {nodes.map((n) => {
              const leftPct = Math.min(92, (n.startOffsetMs / totalWaterfallMs) * 100);
              const widthPct = Math.max(4, (n.latencyMs / totalWaterfallMs) * 100);
              const barColor =
                n.status === "BLOCKED_RETRIED"
                  ? "bg-rose-500"
                  : n.status === "AWAITING_APPROVAL"
                    ? "bg-amber-400"
                    : n.status === "ROLLED_BACK"
                      ? "bg-violet-400"
                      : "bg-gradient-to-r from-cyan-400 to-emerald-400";
              return (
                <button
                  key={n.nodeId}
                  type="button"
                  onClick={() => setSelectedNodeId(n.nodeId)}
                  className="grid w-full grid-cols-12 items-center gap-2 rounded px-1.5 py-1 text-left transition hover:bg-slate-800/40"
                >
                  <span className="col-span-4 truncate font-mono text-[10px] text-slate-300 sm:col-span-3">
                    {n.label}
                  </span>
                  <div className="col-span-5 relative h-2.5 overflow-hidden rounded-full bg-slate-800/90 sm:col-span-6">
                    <div
                      className={`absolute top-0 h-full rounded-full ${barColor}`}
                      style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                    />
                  </div>
                  <span className="col-span-3 text-right font-mono text-[10px] text-slate-400">
                    <span className="text-cyan-300">{n.latencyMs}ms</span> · {n.totalTokens}t
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
