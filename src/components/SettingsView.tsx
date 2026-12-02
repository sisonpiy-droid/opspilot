"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Cpu,
  Download,
  KeyRound,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
  XCircle,
} from "lucide-react";
import { DEFAULT_PROVIDER_MODELS } from "@/lib/agent/llm.ts";
import type {
  BusinessProfile,
  EngineMode,
  EnterprisePolicyConfig,
  LlmProvider,
  ReplyTone,
  SupportedCurrency,
} from "@/lib/agent/types.ts";
import {
  BUSINESS_STARTER_TEMPLATES,
  type BusinessStarterTemplate,
} from "@/lib/client/storage.ts";

interface SettingsViewProps {
  businessProfile: BusinessProfile;
  policy: EnterprisePolicyConfig;
  onSaveBusinessProfile: (next: BusinessProfile, summary?: string) => void;
  onApplyStarterTemplate: (template: BusinessStarterTemplate) => void;
  onExportWorkspaceConfig: () => void;
  onImportWorkspaceConfig: (rawJson: string) => { ok: boolean; message: string };
  onResetDefaults: () => void;
  onResetOnboarding: () => void;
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

const CURRENCIES: Array<{ id: SupportedCurrency; label: string; symbol: string }> = [
  { id: "INR", label: "INR · Indian Rupee", symbol: "₹" },
  { id: "USD", label: "USD · US Dollar", symbol: "$" },
  { id: "EUR", label: "EUR · Euro", symbol: "€" },
  { id: "GBP", label: "GBP · British Pound", symbol: "£" },
];

const REPLY_TONES: Array<{ id: ReplyTone; label: string; hint: string }> = [
  { id: "empathetic", label: "Empathetic", hint: "Warm, reassuring customer tone" },
  { id: "concise", label: "Concise", hint: "Direct status update, minimal fluff" },
  { id: "enterprise", label: "Enterprise", hint: "Formal SLA & executive desk tone" },
];

export function SettingsView({
  businessProfile,
  policy,
  onSaveBusinessProfile,
  onApplyStarterTemplate,
  onExportWorkspaceConfig,
  onImportWorkspaceConfig,
  onResetDefaults,
  onResetOnboarding,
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

  // Business Profile state synced with workspace prop
  const [companyName, setCompanyName] = useState(businessProfile.companyName);
  const [supportTeamName, setSupportTeamName] = useState(businessProfile.supportTeamName);
  const [defaultCurrency, setDefaultCurrency] = useState<SupportedCurrency>(
    businessProfile.defaultCurrency
  );
  const [replyTone, setReplyTone] = useState<ReplyTone>(businessProfile.replyTone);
  const [customPolicyNote, setCustomPolicyNote] = useState(businessProfile.customPolicyNote);
  const [bizToast, setBizToast] = useState<string | null>(null);
  const [configStatus, setConfigStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCompanyName(businessProfile.companyName);
    setSupportTeamName(businessProfile.supportTeamName);
    setDefaultCurrency(businessProfile.defaultCurrency);
    setReplyTone(businessProfile.replyTone);
    setCustomPolicyNote(businessProfile.customPolicyNote);
  }, [businessProfile]);

  const showBizToast = (msg: string) => {
    setBizToast(msg);
    setTimeout(() => setBizToast(null), 2600);
  };

  const handleSaveBusiness = () => {
    const next: BusinessProfile = {
      companyName: companyName.trim() || "OpsPilot",
      supportTeamName: supportTeamName.trim() || `${companyName.trim() || "OpsPilot"} Support Desk`,
      defaultCurrency,
      replyTone,
      customPolicyNote: customPolicyNote.trim(),
    };
    onSaveBusinessProfile(next);
    showBizToast("Business profile saved — applied to all new triages & post-mortems");
  };

  const handlePickTemplate = (tpl: BusinessStarterTemplate) => {
    onApplyStarterTemplate(tpl);
    showBizToast(`Applied "${tpl.name}" starter template (${tpl.profile.defaultCurrency})`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const res = onImportWorkspaceConfig(raw);
      setConfigStatus(res);
    } catch {
      setConfigStatus({ ok: false, message: "Could not read selected JSON file." });
    } finally {
      e.target.value = "";
    }
  };

  const handleReset = () => {
    onResetDefaults();
    setConfigStatus({ ok: true, message: "Workspace business profile & policy caps reset to defaults." });
  };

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
    <div className="mx-auto max-w-4xl space-y-8 p-6">
      {/* ===================================================================
          SECTION 1: YOUR BUSINESS SETUP (SELF-SERVE CUSTOMIZATION)
         =================================================================== */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#10b981]">
              <Building2 className="h-3.5 w-3.5" />
              <span>Self-Serve Workspace Customization</span>
            </div>
            <h1 className="mt-1 text-lg font-semibold tracking-tight text-[#f7f8f8]">
              Your Business Setup
            </h1>
            <p className="mt-1 text-xs text-[#8a8f98]">
              Personalize OpsPilot for your own company. Customer replies, post-mortem headers,
              sign-offs, and currency symbols update automatically on every triage run.
            </p>
          </div>

          {/* Export / Import / Reset Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportWorkspaceConfig}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1.5 text-[11px] font-medium text-[#d0d6e0] transition hover:bg-[#222428] hover:text-[#f7f8f8]"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-2.5 py-1.5 text-[11px] font-medium text-[#d0d6e0] transition hover:bg-[#222428] hover:text-[#f7f8f8]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <input
              ref={importFileRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={onResetOnboarding}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 transition hover:bg-cyan-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Onboarding
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-rose-500/40 hover:text-rose-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
          </div>
        </div>

        {configStatus && (
          <div
            className={`flex items-center justify-between rounded-md border px-3.5 py-2 font-mono text-xs ${
              configStatus.ok
                ? "border-[#10b981]/30 bg-[#10b981]/10 text-[#10b981]"
                : "border-[#ef4444]/30 bg-[#ef4444]/10 text-[#ef4444]"
            }`}
          >
            <span>{configStatus.message}</span>
            <button
              type="button"
              onClick={() => setConfigStatus(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 1-Click Starter Templates */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#d0d6e0]">
              1-Click Industry Starter Templates
            </span>
            <span className="font-mono text-[10px] text-[#62666d]">
              Sets brand, currency, tone &amp; recommended caps
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {BUSINESS_STARTER_TEMPLATES.map((tpl) => {
              const isActive =
                companyName.trim().toLowerCase() === tpl.profile.companyName.toLowerCase();
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handlePickTemplate(tpl)}
                  className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition ${
                    isActive
                      ? "border-[#10b981]/50 bg-[#191a1b]"
                      : "border-white/[0.08] bg-[#0f1011] hover:border-white/[0.15] hover:bg-[#191a1b]/70"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#f7f8f8]">{tpl.name}</span>
                      <span className="rounded bg-[#10b981]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#10b981]">
                        {tpl.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#8a8f98]">
                      {tpl.tagline}
                    </p>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 font-mono text-[10px] text-[#62666d]">
                    <span>{tpl.profile.companyName}</span>
                    <span className="text-[#10b981]">{isActive ? "Active" : "Apply →"}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Business Profile Form */}
        <div className="space-y-4 rounded-lg border border-white/[0.08] bg-[#0f1011] p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Company / Brand Name
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme FinTech"
                className="w-full rounded-md border border-white/[0.08] bg-[#08090a] px-3 py-2 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Support Team Sign-Off
              </label>
              <input
                type="text"
                value={supportTeamName}
                onChange={(e) => setSupportTeamName(e.target.value)}
                placeholder="e.g. Acme Payments Reliability Team"
                className="w-full rounded-md border border-white/[0.08] bg-[#08090a] px-3 py-2 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Default Currency
              </label>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value as SupportedCurrency)}
                className="w-full rounded-md border border-white/[0.08] bg-[#08090a] px-3 py-2 font-mono text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.symbol} — {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Customer Reply Tone
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {REPLY_TONES.map((t) => {
                  const active = replyTone === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      title={t.hint}
                      onClick={() => setReplyTone(t.id)}
                      className={`rounded-md border px-2 py-2 text-center text-xs font-medium transition ${
                        active
                          ? "border-[#10b981]/50 bg-[#10b981]/10 text-[#10b981]"
                          : "border-white/[0.08] bg-[#08090a] text-[#8a8f98] hover:text-[#f7f8f8]"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#d0d6e0]">
              <span>Custom SLA / Refund Policy Note (Appended to Customer Replies &amp; Post-Mortems)</span>
              <span className="font-mono text-[10px] text-[#62666d]">Optional</span>
            </label>
            <textarea
              rows={2}
              value={customPolicyNote}
              onChange={(e) => setCustomPolicyNote(e.target.value)}
              placeholder="e.g. Refunds settle in 2–4 business days; enterprise SLA credits apply to next invoice."
              className="w-full rounded-md border border-white/[0.08] bg-[#08090a] px-3 py-2 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
            <div className="font-mono text-[11px] text-[#62666d]">
              Active Caps: ₹{policy.autoRefundLimitInr.toLocaleString("en-IN")} / $
              {policy.autoRefundLimitUsd} · Blast ≤{policy.blastRadiusCap} · Velocity ≤
              {policy.velocityLimit30d}/30d
            </div>
            <div className="flex items-center gap-3">
              {bizToast && <span className="font-mono text-xs text-[#10b981]">{bizToast}</span>}
              <button
                type="button"
                onClick={handleSaveBusiness}
                className="rounded-md bg-[#10b981] px-4 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399]"
              >
                Save Business Setup
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          SECTION 2: INFERENCE & MODEL PROVIDERS
         =================================================================== */}
      <div className="border-b border-white/[0.07] pb-4">
        <h2 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
          Inference &amp; Model Providers
        </h2>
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
