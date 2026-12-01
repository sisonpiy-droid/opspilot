"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  FastForward,
  GitBranch,
  RotateCcw,
  ShieldAlert,
  Terminal,
  X,
} from "lucide-react";
import type { DagNodeId, NodeTelemetry, TriageSession } from "@/lib/agent/types.ts";

interface RemediationDagV3Props {
  session: TriageSession;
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
      stroke: "rgba(255,255,255,0.08)",
      fill: "#0f1011",
      text: "#62666d",
      sub: "#62666d",
      dot: "#62666d",
    };
  }
  if (isActiveAnim) {
    return {
      stroke: "#10b981",
      fill: "#191a1b",
      text: "#f7f8f8",
      sub: "#34d399",
      dot: "#10b981",
    };
  }
  switch (node.status) {
    case "BLOCKED_RETRIED":
      return {
        stroke: "rgba(239, 68, 68, 0.55)",
        fill: "#191a1b",
        text: "#f7f8f8",
        sub: "#ef4444",
        dot: "#ef4444",
      };
    case "AWAITING_APPROVAL":
      return {
        stroke: "rgba(245, 158, 11, 0.55)",
        fill: "#191a1b",
        text: "#f7f8f8",
        sub: "#f59e0b",
        dot: "#f59e0b",
      };
    case "ROLLED_BACK":
      return {
        stroke: "rgba(245, 158, 11, 0.45)",
        fill: "#191a1b",
        text: "#f7f8f8",
        sub: "#f59e0b",
        dot: "#f59e0b",
      };
    case "PENDING":
      return {
        stroke: "rgba(255,255,255,0.12)",
        fill: "#141517",
        text: "#d0d6e0",
        sub: "#8a8f98",
        dot: "#8a8f98",
      };
    default:
      return {
        stroke: "rgba(16, 185, 129, 0.45)",
        fill: "#191a1b",
        text: "#f7f8f8",
        sub: "#10b981",
        dot: "#10b981",
      };
  }
}

export function RemediationDagV3({ session }: RemediationDagV3Props) {
  const [revealedCount, setRevealedCount] = useState<number>(7);
  const [animRunId, setAnimRunId] = useState<number>(0);
  const [selectedNodeId, setSelectedNodeId] = useState<DagNodeId | null>(null);

  const nodes = session.nodeTelemetry ?? [];

  useEffect(() => {
    setRevealedCount(7);
    setSelectedNodeId(null);
  }, [session.sessionId]);

  useEffect(() => {
    if (animRunId === 0) return;
    setRevealedCount(1);
    let current = 1;
    const interval = setInterval(() => {
      current += 1;
      setRevealedCount(current);
      if (current >= 7) clearInterval(interval);
    }, 320);
    return () => clearInterval(interval);
  }, [animRunId]);

  const isAnimating = revealedCount < 7;
  const hasRetryEdge = session.plannerRetries > 0;
  const retryEdgeVisible = hasRetryEdge && revealedCount >= 5;

  const selectedNode = useMemo(
    () => nodes.find((n) => n.nodeId === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const v1Actions = session.actions.filter((a) => a.planVersion === 1);
  const v2Actions = session.actions.filter((a) => a.planVersion === 2);

  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#10b981]" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d0d6e0]">
            7-Node Interactive Remediation DAG
          </h3>
          {hasRetryEdge && (
            <span className="inline-flex items-center gap-1 rounded border border-[#ef4444]/35 bg-[#ef4444]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#ef4444]">
              <ShieldAlert className="h-3 w-3" />
              SELF-CORRECTION v1 → v2
            </span>
          )}
          <span className="hidden font-mono text-[10px] text-[#62666d] sm:inline">
            Click any node to inspect raw telemetry JSON
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isAnimating ? (
            <button
              type="button"
              onClick={() => setRevealedCount(7)}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1 font-mono text-[10px] text-[#d0d6e0] hover:bg-[#222428]"
            >
              <FastForward className="h-3 w-3" />
              Skip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAnimRunId((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1 font-mono text-[10px] text-[#d0d6e0] hover:bg-[#222428]"
            >
              <RotateCcw className="h-3 w-3" />
              Replay Flow
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border border-white/[0.05] bg-[#08090a] p-2.5">
        <svg
          viewBox="0 0 1072 190"
          className="mx-auto block w-full min-w-[780px] select-none font-mono"
          role="img"
          aria-label="7-Node OpsPilot Autonomous Incident Resolution DAG"
        >
          <defs>
            <pattern id="dag-grid-v3" width="32" height="32" patternUnits="userSpaceOnUse">
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="rgba(255,255,255,0.03)"
                strokeWidth="0.6"
              />
            </pattern>
            <marker id="dag-arrow-em" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#10b981" />
            </marker>
            <marker id="dag-arrow-muted" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#3f434a" />
            </marker>
            <marker id="dag-arrow-red" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#ef4444" />
            </marker>
          </defs>

          <rect width="100%" height="100%" fill="url(#dag-grid-v3)" />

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
                stroke={active ? "#10b981" : "#2d3036"}
                strokeWidth={active ? 1.5 : 1}
                markerEnd={active ? "url(#dag-arrow-em)" : "url(#dag-arrow-muted)"}
              />
            );
          })}

          {retryEdgeVisible && (
            <g>
              <path
                d="M 686 78 C 686 24, 536 24, 536 74"
                fill="none"
                stroke="#ef4444"
                strokeWidth="1.6"
                strokeDasharray="4,3"
                markerEnd="url(#dag-arrow-red)"
              />
              <rect
                x="550"
                y="14"
                width="124"
                height="20"
                rx="4"
                fill="#191a1b"
                stroke="rgba(239,68,68,0.45)"
                strokeWidth="1"
              />
              <text
                x="612"
                y="27.5"
                fill="#ef4444"
                fontSize="8.5"
                fontWeight="600"
                textAnchor="middle"
              >
                BLOCKED → RETRY v2
              </text>
            </g>
          )}

          {NODE_POSITIONS.map((pos, idx) => {
            const node = nodes[idx];
            if (!node) return null;
            const visible = revealedCount >= idx + 1;
            const isActiveAnim = isAnimating && revealedCount === idx + 1;
            const isSelected = selectedNodeId === node.nodeId;
            const palette = nodeColors(node, visible, isActiveAnim);

            return (
              <g
                key={node.nodeId}
                onClick={() => setSelectedNodeId(isSelected ? null : node.nodeId)}
                className="cursor-pointer"
              >
                <rect
                  x={pos.x}
                  y={pos.y}
                  width={NODE_W}
                  height={NODE_H}
                  rx="6"
                  fill={palette.fill}
                  stroke={isSelected ? "#f7f8f8" : palette.stroke}
                  strokeWidth={isSelected ? 1.6 : 1.1}
                />
                <circle cx={pos.x + 12} cy={pos.y + 16} r="3" fill={palette.dot} />
                <text x={pos.x + 21} y={pos.y + 19} fill="#8a8f98" fontSize="8.5">
                  0{node.step}
                </text>
                <text
                  x={pos.x + NODE_W - 10}
                  y={pos.y + 19}
                  fill="#62666d"
                  fontSize="8"
                  textAnchor="end"
                >
                  {visible ? `${node.latencyMs}ms` : "—"}
                </text>
                <text
                  x={pos.x + 10}
                  y={pos.y + 40}
                  fill={palette.text}
                  fontSize="10"
                  fontWeight="600"
                >
                  {node.shortLabel}
                </text>
                <text x={pos.x + 10} y={pos.y + 57} fill={palette.sub} fontSize="8">
                  {visible ? `${node.totalTokens} tok` : "pending"}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hasRetryEdge && (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-md border border-[#ef4444]/25 bg-[#08090a] p-3">
            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[#ef4444]">
              Plan v1 · Blocked by Guardrail
            </div>
            {v1Actions.map((a) => (
              <div key={a.id} className="font-mono text-[11px] text-[#8a8f98]">
                - {a.tool} ({a.title}) — <span className="text-[#ef4444]">{a.status}</span>
              </div>
            ))}
          </div>
          <div className="rounded-md border border-[#10b981]/25 bg-[#08090a] p-3">
            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[#10b981]">
              Plan v2 · Self-Corrected Safe Fallback
            </div>
            {v2Actions.map((a) => (
              <div key={a.id} className="font-mono text-[11px] text-[#d0d6e0]">
                + {a.tool} ({a.title}) — <span className="text-[#10b981]">{a.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedNode && (
        <div className="mt-3 rounded-md border border-white/[0.08] bg-[#191a1b] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-xs text-[#f7f8f8]">
              <Terminal className="h-3.5 w-3.5 text-[#10b981]" />
              <span>{selectedNode.label}</span>
              <span className="text-[11px] text-[#8a8f98]">
                ({selectedNode.latencyMs}ms · {selectedNode.totalTokens} tok · $
                {selectedNode.estimatedCostUsd.toFixed(5)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="rounded p-1 text-[#8a8f98] hover:bg-[#222428] hover:text-[#f7f8f8]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2 text-xs text-[#8a8f98]">{selectedNode.summary}</p>
          <pre className="max-h-56 overflow-auto rounded border border-white/[0.05] bg-[#08090a] p-2.5 font-mono text-[11px] text-[#d0d6e0]">
            {JSON.stringify(selectedNode.payload, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
