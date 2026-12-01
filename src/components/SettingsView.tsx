"use client";

import React, { useState } from "react";
import { CheckCircle2, Cpu, KeyRound, Loader2, Sparkles, XCircle } from "lucide-react";
import { DEFAULT_PROVIDER_MODELS } from "@/lib/agent/llm.ts";
import type { EngineMode, LlmProvider } from "@/lib/agent/types.ts";

interface SettingsViewProps {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  serverDefaultMode: EngineMode;
  onSaveModelConfig: (next: { provider: LlmProvider; model: string; apiKey: string }) => void;
}

const PROVIDERS: Array<{
  id: LlmProvider;
  name: string;
  defaultModel: string;
  subtitle: string;
  requiresKey: boolean;
}> = [
  {
    id: "local",
    name: "Local Policy Engine",
    defaultModel: DEFAULT_PROVIDER_MODELS.local,
    subtitle: "Built-in deterministic reasoning engine · zero external latency · full 5-layer guardrails",
    requiresKey: false,
  },
  {
    id: "gemini",
    name: "Google Gemini",
    defaultModel: DEFAULT_PROVIDER_MODELS.gemini,
    subtitle: "Fast structured JSON synthesis for root-cause briefs & customer drafts",
    requiresKey: true,
  },
  {
    id: "openai",
    name: "OpenAI",
    defaultModel: DEFAULT_PROVIDER_MODELS.openai,
    subtitle: "Structured JSON output synthesis via Chat Completions API",
    requiresKey: true,
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    defaultModel: DEFAULT_PROVIDER_MODELS.anthropic,
    subtitle: "Low-latency Messages API synthesis with strict prompt-injection isolation",
    requiresKey: true,
  },
];

export function SettingsView({
  provider,
  model,
  apiKey,
  serverDefaultMode,
  onSaveModelConfig,
}: SettingsViewProps) {
  const [selectedProvider, setSelectedProvider] = useState<LlmProvider>(provider);
  const [modelInput, setModelInput] = useState<string>(model);
  const [keyInput, setKeyInput] = useState<string>(apiKey);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs: number;
  } | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const activeMeta = PROVIDERS.find((p) => p.id === selectedProvider) ?? PROVIDERS[0];

  const handleSelectProvider = (next: LlmProvider) => {
    setSelectedProvider(next);
    setModelInput(DEFAULT_PROVIDER_MODELS[next]);
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/test-model", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: selectedProvider,
          model: modelInput.trim() || DEFAULT_PROVIDER_MODELS[selectedProvider],
          apiKey: keyInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message: string;
        latencyMs: number;
      };
      setTestResult(data);
    } catch {
      setTestResult({
        ok: false,
        message: "Connectivity check failed to reach /api/test-model.",
        latencyMs: 0,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    onSaveModelConfig({
      provider: selectedProvider,
      model: modelInput.trim() || DEFAULT_PROVIDER_MODELS[selectedProvider],
      apiKey: keyInput.trim(),
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="border-b border-white/[0.07] pb-4">
        <h1 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
          Settings · Inference &amp; Model Providers
        </h1>
        <p className="mt-1 text-xs text-[#8a8f98]">
          Configure the synthesis provider for Node 3 (Causal Correlator) &amp; Node 4 (Planner).
          All 5 guardrail layers always run deterministically on the backend regardless of model
          choice.
        </p>
      </div>

      {/* Provider Selector Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {PROVIDERS.map((p) => {
          const isSelected = selectedProvider === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectProvider(p.id)}
              className={`rounded-lg border p-4 text-left transition ${
                isSelected
                  ? "border-[#10b981]/50 bg-[#191a1b]"
                  : "border-white/[0.07] bg-[#0f1011] hover:bg-[#191a1b]/70"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {p.id === "local" ? (
                    <Cpu className="h-4 w-4 text-[#10b981]" />
                  ) : (
                    <Sparkles
                      className={`h-4 w-4 ${isSelected ? "text-[#10b981]" : "text-[#8a8f98]"}`}
                    />
                  )}
                  <span className="text-sm font-medium text-[#f7f8f8]">{p.name}</span>
                </div>
                <span
                  className={`h-2 w-2 rounded-full ${
                    isSelected ? "bg-[#10b981]" : "bg-white/[0.12]"
                  }`}
                />
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-[#8a8f98]">{p.defaultModel}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#62666d]">{p.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Configuration Panel */}
      <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-[#f7f8f8]">
            {activeMeta.name} Configuration
          </span>
          <span className="font-mono text-[11px] text-[#8a8f98]">
            Server Env Default: {serverDefaultMode}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">Model ID</label>
            <input
              type="text"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              disabled={selectedProvider === "local"}
              className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 font-mono text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#d0d6e0]">
              <span>API Key (BYOK · Session Memory Only)</span>
              <KeyRound className="h-3 w-3 text-[#62666d]" />
            </label>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              disabled={!activeMeta.requiresKey}
              placeholder={
                activeMeta.requiresKey
                  ? `Paste ${activeMeta.name} API key (never written to localStorage)...`
                  : "Not required for Local Policy Engine"
              }
              className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 font-mono text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none disabled:opacity-50"
            />
          </div>
        </div>

        {testResult && (
          <div
            className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 font-mono text-xs ${
              testResult.ok
                ? "border-[#10b981]/30 bg-[#10b981]/10 text-[#10b981]"
                : "border-[#ef4444]/30 bg-[#ef4444]/10 text-[#ef4444]"
            }`}
          >
            <div className="flex items-center gap-2">
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
            <span className="shrink-0 opacity-80">{testResult.latencyMs}ms</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-3.5 py-2 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428] hover:text-[#f7f8f8] disabled:opacity-50"
          >
            {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test Connectivity (POST /api/test-model)
          </button>

          <div className="flex items-center gap-3">
            {savedToast && (
              <span className="font-mono text-xs text-[#10b981]">Configuration applied</span>
            )}
            <button
              type="button"
              onClick={handleSave}
              className="rounded-md bg-[#10b981] px-4 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399]"
            >
              Save Model Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
