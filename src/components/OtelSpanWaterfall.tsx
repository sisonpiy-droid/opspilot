"use client";

import React, { useMemo, useState } from "react";
import { Activity, ChevronRight } from "lucide-react";
import type { OtelSpan, TriageSession } from "@/lib/agent/types.ts";

interface OtelSpanWaterfallProps {
  session: TriageSession;
}

function spanBarColor(span: OtelSpan): string {
  if (span.status === "ERROR") return "bg-[#EF4444]";
  if (span.status === "PAUSED") return "bg-[#F59E0B]";
  if (span.status === "WARN") return "bg-[#F59E0B]";
  if (span.kind === "CLIENT") return "bg-[#60A5FA]";
  return "bg-[#2563EB]";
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
    <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#60A5FA]" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
            OpenTelemetry Span Waterfall
          </h3>
          <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
            trace_id: {session.traceId}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-[#A1A8B3]">
          <span>{spans.length} spans</span>
          <span>{totalDuration.toFixed(1)}ms trace</span>
          <span>{session.metrics.totalTokens.toLocaleString()} tok</span>
          <span>${session.metrics.estimatedCostUsd.toFixed(5)}</span>
        </div>
      </div>

      {/* Span Rows */}
      <div className="overflow-x-auto rounded-[4px] border border-[#242934] bg-[#090B0E]">
        <div className="min-w-[640px] divide-y divide-[#242934]">
          {/* Ruler Header */}
          <div className="grid grid-cols-12 items-center px-3 py-1.5 font-mono text-[10px] text-[#6E7685]">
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
                className={`grid w-full grid-cols-12 items-center px-3 py-1.5 text-left transition-colors ${
                  isSelected ? "bg-[#1A1F28]" : "hover:bg-[#1A1F28]/60"
                }`}
              >
                <div
                  className="col-span-5 flex min-w-0 items-center gap-1.5 pr-2"
                  style={{ paddingLeft: isRoot ? 0 : isToolChild ? 26 : 12 }}
                >
                  <ChevronRight
                    className={`h-3 w-3 shrink-0 text-[#6E7685] transition ${
                      isSelected ? "rotate-90 text-[#60A5FA]" : ""
                    }`}
                  />
                  <span className="truncate font-mono text-[11px] text-[#F3F4F6]">
                    {span.name}
                  </span>
                  <span className="hidden shrink-0 rounded-[3px] border border-[#242934] bg-[#13161C] px-1 py-0.5 font-mono text-[9px] text-[#6E7685] sm:inline">
                    {span.service.replace("opspilot-", "")}
                  </span>
                </div>

                <div className="col-span-5 px-2">
                  <div className="relative h-2 w-full rounded-[2px] bg-[#242934]">
                    <div
                      className={`absolute top-0 h-2 rounded-[2px] ${spanBarColor(span)}`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                  </div>
                </div>

                <div className="col-span-2 flex items-center justify-end gap-2 font-mono text-[11px]">
                  <span
                    className={`text-[9px] ${
                      span.status === "ERROR"
                        ? "text-[#F87171]"
                        : span.status === "PAUSED" || span.status === "WARN"
                          ? "text-[#FBBF24]"
                          : "text-[#6E7685]"
                    }`}
                  >
                    {span.status}
                  </span>
                  <span className="text-[#F3F4F6]">{span.durationMs.toFixed(1)}ms</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Span Attributes */}
      {selectedSpan && (
        <div className="mt-3 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#F3F4F6]">
              {selectedSpan.name}{" "}
              <span className="text-[#6E7685]">({selectedSpan.spanId})</span>
            </span>
            <span className="text-[#A1A8B3]">
              start +{selectedSpan.startMs}ms · dur {selectedSpan.durationMs}ms
            </span>
          </div>
          <pre className="overflow-x-auto font-mono text-[10px] text-[#A1A8B3]">
            {JSON.stringify(selectedSpan.attributes, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
