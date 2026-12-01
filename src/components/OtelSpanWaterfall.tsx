"use client";

import React, { useMemo, useState } from "react";
import { Activity, ChevronRight } from "lucide-react";
import type { OtelSpan, TriageSession } from "@/lib/agent/types.ts";

interface OtelSpanWaterfallProps {
  session: TriageSession;
}

function spanBarColor(span: OtelSpan): string {
  if (span.status === "ERROR") return "bg-[#ef4444]";
  if (span.status === "PAUSED") return "bg-[#f59e0b]";
  if (span.status === "WARN") return "bg-[#f59e0b]/85";
  if (span.kind === "CLIENT") return "bg-[#34d399]/75";
  return "bg-[#10b981]";
}

export function OtelSpanWaterfall({ session }: OtelSpanWaterfallProps) {
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);
  const spans = session.otelSpans ?? [];

  const totalDuration = useMemo(() => {
    if (spans.length === 0) return 1;
    return Math.max(
      1,
      ...spans.map((s) => s.startMs + s.durationMs)
    );
  }, [spans]);

  const selectedSpan = useMemo(
    () => spans.find((s) => s.spanId === selectedSpanId) ?? null,
    [spans, selectedSpanId]
  );

  if (spans.length === 0) return null;

  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#10b981]" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d0d6e0]">
            OpenTelemetry Span Waterfall
          </h3>
          <span className="rounded border border-white/[0.07] bg-[#08090a] px-2 py-0.5 font-mono text-[10px] text-[#8a8f98]">
            trace_id: {session.traceId}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-[#8a8f98]">
          <span>{spans.length} spans</span>
          <span>{totalDuration.toFixed(1)}ms trace</span>
          <span>{session.metrics.totalTokens.toLocaleString()} tok</span>
          <span>${session.metrics.estimatedCostUsd.toFixed(5)}</span>
        </div>
      </div>

      {/* Span Rows */}
      <div className="overflow-x-auto rounded-md border border-white/[0.05] bg-[#08090a]">
        <div className="min-w-[640px] divide-y divide-white/[0.04]">
          {/* Ruler Header */}
          <div className="grid grid-cols-12 items-center px-3 py-1.5 font-mono text-[10px] text-[#62666d]">
            <div className="col-span-5">Service &amp; Span Operation</div>
            <div className="col-span-5 flex justify-between px-2">
              <span>0ms</span>
              <span>{(totalDuration * 0.5).toFixed(1)}ms</span>
              <span>{totalDuration.toFixed(1)}ms</span>
            </div>
            <div className="col-span-2 text-right">Duration</div>
          </div>

          {spans.map((span) => {
            const isRoot = span.parentSpanId === null;
            const isToolChild = span.kind === "CLIENT";
            const leftPct = Math.min(96, (span.startMs / totalDuration) * 100);
            const widthPct = Math.max(2.2, Math.min(100 - leftPct, (span.durationMs / totalDuration) * 100));
            const isSelected = selectedSpanId === span.spanId;

            return (
              <button
                key={span.spanId}
                type="button"
                onClick={() => setSelectedSpanId(isSelected ? null : span.spanId)}
                className={`grid w-full grid-cols-12 items-center px-3 py-1.5 text-left transition ${
                  isSelected ? "bg-[#222428]" : "hover:bg-[#191a1b]"
                }`}
              >
                <div
                  className="col-span-5 flex min-w-0 items-center gap-1.5 pr-2"
                  style={{ paddingLeft: isRoot ? 0 : isToolChild ? 26 : 12 }}
                >
                  <ChevronRight
                    className={`h-3 w-3 shrink-0 text-[#62666d] transition ${
                      isSelected ? "rotate-90 text-[#10b981]" : ""
                    }`}
                  />
                  <span className="truncate font-mono text-[11px] text-[#f7f8f8]">
                    {span.name}
                  </span>
                  <span className="hidden shrink-0 rounded bg-[#191a1b] px-1 py-0.5 font-mono text-[9px] text-[#62666d] sm:inline">
                    {span.service.replace("opspilot-", "")}
                  </span>
                </div>

                <div className="col-span-5 px-2">
                  <div className="relative h-2.5 w-full rounded-sm bg-white/[0.04]">
                    <div
                      className={`absolute top-0 h-2.5 rounded-sm ${spanBarColor(span)}`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                  </div>
                </div>

                <div className="col-span-2 flex items-center justify-end gap-2 font-mono text-[11px]">
                  <span
                    className={`text-[9px] ${
                      span.status === "PAUSED" || span.status === "WARN"
                        ? "text-[#f59e0b]"
                        : "text-[#8a8f98]"
                    }`}
                  >
                    {span.status}
                  </span>
                  <span className="text-[#d0d6e0]">{span.durationMs.toFixed(1)}ms</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Span Attributes */}
      {selectedSpan && (
        <div className="mt-3 rounded-md border border-white/[0.07] bg-[#191a1b] p-3">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#f7f8f8]">
              {selectedSpan.name}{" "}
              <span className="text-[#62666d]">({selectedSpan.spanId})</span>
            </span>
            <span className="text-[#8a8f98]">
              start +{selectedSpan.startMs}ms · dur {selectedSpan.durationMs}ms
            </span>
          </div>
          <pre className="overflow-x-auto font-mono text-[10px] text-[#8a8f98]">
            {JSON.stringify(selectedSpan.attributes, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
