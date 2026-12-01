"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Cpu,
  Eye,
  KeyRound,
  Layers,
  Network,
  Play,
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

const BADGE_TONES: Record<PresetIncident["badgeTone"], string> = {
  amber: "border-amber-500/35 bg-amber-500/10 text-amber-300",
  emerald: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
  rose: "border-rose-500/35 bg-rose-500/10 text-rose-300",
  cyan: "border-cyan-500/35 bg-cyan-500/10 text-cyan-300",
  violet: "border-violet-500/35 bg-violet-500/10 text-violet-300",
  orange: "border-orange-500/40 bg-orange-500/15 text-orange-300",
};

export function OpsPilotConsole({
  presets,
  evalReport,
  serverDefaultMode,
}: OpsPilotConsoleProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("mission");
  const [activePresetId, setActivePresetId] = useState<string | null>(presets[0]?.id ?? null);
  const [lastInput, setLastInput] = useState<IncidentInput | null>(presets[0]?.input ?? null);
  const [session, setSession] = useState<TriageSession | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Effortless UX: Executive View (default crisp) vs Deep Telemetry (full internals)
  const [deepTelemetry, setDeepTelemetry] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  // Configurable guardrails & Dual-Mode engine controls
  const [autoRefundLimitInr, setAutoRefundLimitInr] = useState<number>(5000);
  const [blastRadiusCap, setBlastRadiusCap] = useState<number>(25);
  const [velocityLimit30d, setVelocityLimit30d] = useState<number>(3);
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
      setLastInput(input);
      try {
        const capInr = limitOverride ?? autoRefundLimitInr;
        const res = await fetch("/api/triage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input,
            config: {
              autoRefundLimitInr: capInr,
              autoRefundLimitUsd: Math.round(capInr / 50),
              blastRadiusCap,
              velocityLimit30d,
              llmProvider,
              apiKey: apiKey.trim() || undefined,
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
    [autoRefundLimitInr, blastRadiusCap, velocityLimit30d, llmProvider, apiKey, forceDeterministic]
  );

  // Auto-run Preset #1 on initial mount so Mission Control opens immediately populated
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

  const handleRunActive = () => {
    const targetInput =
      lastInput ??
      presets.find((p) => p.id === activePresetId)?.input ??
      presets[0]?.input;
    if (!targetInput) return;
    setActiveTab("mission");
    void runTriage(targetInput);
  };

  const handleRunCustom = (input: IncidentInput) => {
    setActivePresetId(null);
    setActiveTab("mission");
    void runTriage(input);
  };

  const handleDecision = async (payload: {
    decision: "APPROVE" | "REJECT" | "MODIFY" | "SIMULATE_ROLLBACK";
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
    targetActionId?: string;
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
          targetActionId: payload.targetActionId,
          sessionSnapshot: session,
        }),
      });
      const data = (await res.json()) as { session?: TriageSession; error?: string };
      if (!res.ok || !data.session) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setSession(data.session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit operator action");
    } finally {
      setIsApproving(false);
    }
  };

  const effectiveModeLabel = forceDeterministic
    ? "HYBRID DET."
    : apiKey
      ? `LIVE · ${llmProvider.toUpperCase()} (BYOK)`
      : serverDefaultMode === "LIVE_LLM_GEMINI"
        ? "LIVE · GEMINI"
        : serverDefaultMode === "LIVE_LLM_OPENAI"
          ? "LIVE · OPENAI"
          : "HYBRID DET.";

  const isLiveMode =
    !forceDeterministic && (Boolean(apiKey) || serverDefaultMode !== "HYBRID_DETERMINISTIC");

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Slim Top Command Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070B14]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 shadow-[0_0_20px_-5px_rgba(34,211,238,0.6)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                  OpsPilot <span className="font-mono text-xs font-semibold text-cyan-400">V2</span>
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  5-LAYER GUARDRAILS
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                7-Node Autonomous Incident Command · Self-Healing + Rollback
              </p>
            </div>
          </div>

          {/* Compact Right Controls: Policy & Custom Drawer + Engine Mode */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab("mission");
                setDrawerOpen((o) => !o);
              }}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[11px] font-medium transition ${
                drawerOpen
                  ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-800 bg-[#0F172A] text-slate-200 hover:border-slate-700"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
              <span>Policy &amp; Custom Intake</span>
              <span className="hidden rounded bg-[#070B14] px-1.5 py-0.5 text-[10px] text-slate-400 md:inline">
                ₹{(autoRefundLimitInr / 1000).toFixed(1).replace(".0", "")}k · {blastRadiusCap}ac · {velocityLimit30d}/30d
              </span>
            </button>

            <button
              type="button"
              onClick={() => setByokOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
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

        {/* Navigation Tabs + Executive/Deep Toggle */}
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex items-center gap-1">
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
              Incident Command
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
              Architecture V2
            </button>
          </div>

          {/* Progressive Disclosure Switch: Executive View vs Deep Telemetry */}
          {activeTab === "mission" && (
            <div className="mb-1.5 flex items-center rounded-lg border border-slate-800 bg-[#0F172A] p-0.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setDeepTelemetry(false)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
                  !deepTelemetry
                    ? "bg-cyan-500/20 text-cyan-200 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Eye className="h-3 w-3" />
                Executive View
              </button>
              <button
                type="button"
                onClick={() => setDeepTelemetry(true)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition ${
                  deepTelemetry
                    ? "bg-violet-500/25 text-violet-200 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Layers className="h-3 w-3" />
                Deep Telemetry
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6">
        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-200">
            Error: {errorMsg}
          </div>
        )}

        {activeTab === "mission" && (
          <div>
            {/* Clean 1-Click 6-Scenario Bar + Single Prominent "Run Autonomous Triage" CTA */}
            <div className="mb-4 rounded-xl border border-slate-800 bg-[#0F172A] p-3">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {presets.map((preset, index) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleSelectPreset(preset)}
                        title={preset.shortDesc}
                        className={`group flex flex-col justify-between rounded-lg border px-2.5 py-2 text-left transition ${
                          isActive
                            ? "border-cyan-400/70 bg-cyan-500/12 shadow-[0_0_20px_-8px_rgba(34,211,238,0.55)]"
                            : "border-slate-800 bg-[#070B14]/80 hover:border-slate-700 hover:bg-[#131D35]/70"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[9px] text-slate-500">
                            0{index + 1}
                          </span>
                          <span
                            className={`truncate rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ${BADGE_TONES[preset.badgeTone]}`}
                          >
                            {preset.badge}
                          </span>
                        </div>
                        <span className="mt-1.5 truncate text-[11px] font-semibold text-slate-100 group-hover:text-white">
                          {preset.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={isRunning}
                  onClick={handleRunActive}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3 text-xs font-bold text-slate-950 shadow-[0_0_24px_-6px_rgba(34,211,238,0.75)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {isRunning ? "Running 7-Node Loop..." : "Run Autonomous Triage"}
                </button>
              </div>
            </div>

            {/* Collapsible Policy & Custom Intake Drawer */}
            <IncidentIntakePanel
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              autoRefundLimitInr={autoRefundLimitInr}
              onAutoRefundLimitChange={setAutoRefundLimitInr}
              blastRadiusCap={blastRadiusCap}
              onBlastRadiusCapChange={setBlastRadiusCap}
              velocityLimit30d={velocityLimit30d}
              onVelocityLimitChange={setVelocityLimit30d}
              isRunning={isRunning}
              onRunCustom={handleRunCustom}
            />

            {/* Full-Width Progressive Disclosure Mission Control */}
            <MissionControlView
              session={session}
              isRunning={isRunning}
              isApproving={isApproving}
              deepTelemetry={deepTelemetry}
              onToggleDeepTelemetry={() => setDeepTelemetry((d) => !d)}
              onDecision={handleDecision}
            />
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
