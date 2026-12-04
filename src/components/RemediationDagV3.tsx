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
      stroke: "#242934",
      fill: "#13161C",
      text: "#6E7685",
      sub: "#6E7685",
      dot: "#6E7685",
    };
  }
  if (isActiveAnim) {
    return {
      stroke: "#2563EB",
      fill: "#1A1F28",
      text: "#F3F4F6",
      sub: "#60A5FA",
      dot: "#2563EB",
    };
  }
  switch (node.status) {
    case "BLOCKED_RETRIED":
      return {
        stroke: "#EF4444",
        fill: "#13161C",
        text: "#F3F4F6",
        sub: "#F87171",
        dot: "#EF4444",
      };
    case "AWAITING_APPROVAL":
      return {
        stroke: "#F59E0B",
        fill: "#13161C",
        text: "#F3F4F6",
        sub: "#FBBF24",
        dot: "#F59E0B",
      };
    case "ROLLED_BACK":
      return {
        stroke: "#60A5FA",
        fill: "#13161C",
        text: "#F3F4F6",
        sub: "#60A5FA",
        dot: "#60A5FA",
      };
    case "PENDING":
      return {
        stroke: "#323946",
        fill: "#13161C",
        text: "#A1A8B3",
        sub: "#6E7685",
        dot: "#6E7685",
      };
    default:
      return {
        stroke: "#323946",
        fill: "#13161C",
        text: "#F3F4F6",
        sub: "#4ADE80",
        dot: "#22C55E",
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
    <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#60A5FA]" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
            7-Node Remediation DAG
          </h3>
          {hasRetryEdge && (
            <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#F87171]">
              <ShieldAlert className="h-3 w-3" />
              SELF-CORRECTION v1 → v2
            </span>
          )}
          <span className="hidden font-mono text-[10px] text-[#6E7685] sm:inline">
            Select node to inspect telemetry JSON
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isAnimating ? (
            <button
              type="button"
              onClick={() => setRevealedCount(7)}
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[10px] text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
            >
              <FastForward className="h-3 w-3" />
              Skip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAnimRunId((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[10px] text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
            >
              <RotateCcw className="h-3 w-3" />
              Replay Flow
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-[4px] border border-[#242934] bg-[#090B0E] p-2.5">
        <svg
          viewBox="0 0 1072 190"
          className="mx-auto block w-full min-w-[780px] select-none font-mono"
          role="img"
          aria-label="7-Node OpsPilot Autonomous Incident Resolution DAG"
        >
          <defs>
            <marker id="dag-arrow-em" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#60A5FA" />
            </marker>
            <marker id="dag-arrow-muted" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#323946" />
            </marker>
            <marker id="dag-arrow-red" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#EF4444" />
            </marker>
          </defs>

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
                stroke={active ? "#60A5FA" : "#242934"}
                strokeWidth={active ? 1.4 : 1}
                markerEnd={active ? "url(#dag-arrow-em)" : "url(#dag-arrow-muted)"}
              />
            );
          })}

          {retryEdgeVisible && (
            <g>
              <path
                d="M 686 78 C 686 24, 536 24, 536 74"
                fill="none"
                stroke="#EF4444"
                strokeWidth="1.5"
                strokeDasharray="4,3"
                markerEnd="url(#dag-arrow-red)"
              />
              <rect
                x="550"
                y="14"
                width="124"
                height="20"
                rx="4"
                fill="#13161C"
                stroke="#EF4444"
                strokeWidth="1"
              />
              <text
                x="612"
                y="27.5"
                fill="#F87171"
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
                  rx="4"
                  fill={isSelected ? "#1A1F28" : palette.fill}
                  stroke={isSelected ? "#2563EB" : palette.stroke}
                  strokeWidth={isSelected ? 1.5 : 1}
                />
                <circle cx={pos.x + 12} cy={pos.y + 16} r="3" fill={palette.dot} />
                <text x={pos.x + 21} y={pos.y + 19} fill="#A1A8B3" fontSize="8.5">
                  0{node.step}
                </text>
                <text
                  x={pos.x + NODE_W - 10}
                  y={pos.y + 19}
                  fill="#6E7685"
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
          <div className="rounded-[4px] border border-[#EF4444]/30 bg-[#090B0E] p-3">
            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[#F87171]">
              Plan v1 · Blocked by Guardrail
            </div>
            {v1Actions.map((a) => (
              <div key={a.id} className="font-mono text-[11px] text-[#A1A8B3]">
                - {a.tool} ({a.title}) — <span className="text-[#F87171]">{a.status}</span>
              </div>
            ))}
          </div>
          <div className="rounded-[4px] border border-[#22C55E]/30 bg-[#090B0E] p-3">
            <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-[#4ADE80]">
              Plan v2 · Self-Corrected Safe Fallback
            </div>
            {v2Actions.map((a) => (
              <div key={a.id} className="font-mono text-[11px] text-[#F3F4F6]">
                + {a.tool} ({a.title}) — <span className="text-[#4ADE80]">{a.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedNode && (
        <div className="mt-3 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-xs text-[#F3F4F6]">
              <Terminal className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span>{selectedNode.label}</span>
              <span className="text-[11px] text-[#A1A8B3]">
                ({selectedNode.latencyMs}ms · {selectedNode.totalTokens} tok · $
                {selectedNode.estimatedCostUsd.toFixed(5)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="rounded-[4px] p-1 text-[#A1A8B3] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2 text-xs text-[#A1A8B3]">{selectedNode.summary}</p>
          <pre className="max-h-56 overflow-auto rounded-[4px] border border-[#242934] bg-[#13161C] p-2.5 font-mono text-[11px] text-[#A1A8B3]">
            {JSON.stringify(selectedNode.payload, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
