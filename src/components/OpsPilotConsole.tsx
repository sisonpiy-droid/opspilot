"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Cpu,
  KeyRound,
  Network,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type {
  EngineMode,
  EvalReport,
  IncidentInput,
  LlmProvider,
  PresetIncident,
  TriageSession,
} from "@/lib/agent/types.ts";
import { ArchitectureView } from "./ArchitectureView.tsx";
import { ByokModal } from "./ByokModal.tsx";
import { EvalsDashboard } from "./EvalsDashboard.tsx";
import { IncidentIntakePanel } from "./IncidentIntakePanel.tsx";
import { MissionControlView } from "./MissionControlView.tsx";

interface OpsPilotConsoleProps {
  presets: PresetIncident[];
  evalReport: EvalReport;
  serverDefaultMode: EngineMode;
}

type ActiveTab = "mission" | "evals" | "architecture";

export function OpsPilotConsole({
  presets,
  evalReport,
  serverDefaultMode,
}: OpsPilotConsoleProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("mission");
  const [activePresetId, setActivePresetId] = useState<string | null>(presets[0]?.id ?? null);
  const [session, setSession] = useState<TriageSession | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Configurable guardrails & Dual-Mode engine controls
  const [autoRefundLimitInr, setAutoRefundLimitInr] = useState<number>(5000);
  const [byokOpen, setByokOpen] = useState<boolean>(false);
  const [llmProvider, setLlmProvider] = useState<LlmProvider>("gemini");
  const [apiKey, setApiKey] = useState<string>("");
  const [forceDeterministic, setForceDeterministic] = useState<boolean>(
    serverDefaultMode === "HYBRID_DETERMINISTIC"
  );

  const runTriage = useCallback(
    async (input: IncidentInput, limitOverride?: number) => {
      setIsRunning(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/triage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input,
            config: {
              autoRefundLimitInr: limitOverride ?? autoRefundLimitInr,
              autoRefundLimitUsd: Math.round((limitOverride ?? autoRefundLimitInr) / 50),
              llmProvider,
              apiKey: apiKey || undefined,
              forceDeterministic,
            },
          }),
        });
        const data = (await res.json()) as { session?: TriageSession; error?: string };
        if (!res.ok || !data.session) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setSession(data.session);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to run triage loop");
      } finally {
        setIsRunning(false);
      }
    },
    [autoRefundLimitInr, llmProvider, apiKey, forceDeterministic]
  );

  // Auto-run Preset #1 on initial mount so Mission Control opens populated
  useEffect(() => {
    if (presets[0]) {
      void runTriage(presets[0].input, 5000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectPreset = (preset: PresetIncident) => {
    setActivePresetId(preset.id);
    setActiveTab("mission");
    void runTriage(preset.input);
  };

  const handleRunCustom = (input: IncidentInput) => {
    setActivePresetId(null);
    setActiveTab("mission");
    void runTriage(input);
  };

  const handleDecision = async (payload: {
    decision: "APPROVE" | "REJECT" | "MODIFY";
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
  }) => {
    if (!session) return;
    setIsApproving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session.sessionId,
          decision: payload.decision,
          operatorName: payload.operatorName,
          operatorNote: payload.operatorNote,
          modifiedAmount: payload.modifiedAmount,
          sessionSnapshot: session,
        }),
      });
      const data = (await res.json()) as { session?: TriageSession; error?: string };
      if (!res.ok || !data.session) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setSession(data.session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit approval");
    } finally {
      setIsApproving(false);
    }
  };

  const effectiveModeLabel = forceDeterministic
    ? "HYBRID DETERMINISTIC"
    : apiKey
      ? `LIVE LLM · ${llmProvider.toUpperCase()} (BYOK)`
      : serverDefaultMode === "LIVE_LLM_GEMINI"
        ? "LIVE LLM · GEMINI"
        : serverDefaultMode === "LIVE_LLM_OPENAI"
          ? "LIVE LLM · OPENAI"
          : "HYBRID DETERMINISTIC";

  const isLiveMode = !forceDeterministic && (Boolean(apiKey) || serverDefaultMode !== "HYBRID_DETERMINISTIC");

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Top Mission Control Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070B14]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 shadow-[0_0_20px_-5px_rgba(34,211,238,0.6)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                  OpsPilot
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  GUARDRAILS ARMED
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Self-Healing Support &amp; Incident Resolution Agentic Loop
              </p>
            </div>
          </div>

          {/* Right Controls: Auto-Refund Slider + Engine Mode Badge */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-[#0F172A] px-3 py-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-3 font-mono text-[10px]">
                  <span className="text-slate-400">AUTO-REFUND CAP</span>
                  <span className="font-semibold text-amber-300">
                    ₹{autoRefundLimitInr.toLocaleString("en-IN")}
                  </span>
                </div>
                <input
                  type="range"
                  min={1000}
                  max={25000}
                  step={500}
                  value={autoRefundLimitInr}
                  onChange={(e) => setAutoRefundLimitInr(Number(e.target.value))}
                  aria-label="Auto-refund limit in INR"
                  className="mt-0.5 h-1.5 w-32 cursor-pointer accent-cyan-400"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setByokOpen(true)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-[11px] font-semibold transition ${
                isLiveMode
                  ? "border-violet-500/50 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25"
                  : "border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
              }`}
            >
              {isLiveMode ? (
                <Sparkles className="h-3.5 w-3.5 text-violet-300" />
              ) : (
                <Cpu className="h-3.5 w-3.5 text-cyan-300" />
              )}
              <span>{effectiveModeLabel}</span>
              <KeyRound className="h-3 w-3 opacity-70" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-[1440px] items-center gap-1 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab("mission")}
            className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
              activeTab === "mission"
                ? "border-cyan-400 text-cyan-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Live Mission Control
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("evals")}
            className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
              activeTab === "evals"
                ? "border-cyan-400 text-cyan-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Evals &amp; Benchmarks
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
              {evalReport.passedCases}/{evalReport.totalCases}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("architecture")}
            className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition ${
              activeTab === "architecture"
                ? "border-cyan-400 text-cyan-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            Architecture
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-200">
            Error: {errorMsg}
          </div>
        )}

        {activeTab === "mission" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <IncidentIntakePanel
                presets={presets}
                activePresetId={activePresetId}
                isRunning={isRunning}
                onSelectPreset={handleSelectPreset}
                onRunCustom={handleRunCustom}
              />
            </div>
            <div className="lg:col-span-8">
              <MissionControlView
                session={session}
                isRunning={isRunning}
                isApproving={isApproving}
                onDecision={handleDecision}
              />
            </div>
          </div>
        )}

        {activeTab === "evals" && <EvalsDashboard report={evalReport} />}

        {activeTab === "architecture" && <ArchitectureView />}
      </main>

      <ByokModal
        open={byokOpen}
        onClose={() => setByokOpen(false)}
        provider={llmProvider}
        apiKey={apiKey}
        forceDeterministic={forceDeterministic}
        serverDefaultMode={serverDefaultMode}
        onSave={(next) => {
          setLlmProvider(next.provider);
          setApiKey(next.apiKey);
          setForceDeterministic(next.forceDeterministic);
        }}
      />
    </div>
  );
}
