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
  ShieldCheck,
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
    name: "Local Deterministic Policy Engine",
    defaultModel: DEFAULT_PROVIDER_MODELS.local,
    subtitle: "Built-in deterministic reasoning engine · zero external API dependency · full 5-layer guardrails",
    requiresKey: false,
  },
  {
    id: "gemini",
    name: "Google Gemini via OpenRouter (Google-Only)",
    defaultModel: DEFAULT_PROVIDER_MODELS.gemini,
    subtitle: "Pinned exclusively to google/* models on google-vertex / google-ai-studio (allow_fallbacks: false) via OPENROUTER_API_KEY",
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
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      {/* ===================================================================
          SECTION 1: YOUR BUSINESS SETUP (SELF-SERVE CUSTOMIZATION)
         =================================================================== */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 border-b border-[#242934] pb-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#60A5FA]">
              <Building2 className="h-3.5 w-3.5" />
              <span>Workspace Customization</span>
            </div>
            <h1 className="mt-1 text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Business Setup &amp; Models
            </h1>
            <p className="mt-1 text-xs text-[#A1A8B3]">
              Personalize OpsPilot for your organization. Customer replies, post-mortem headers,
              sign-offs, and currency symbols update automatically on every triage run.
            </p>
          </div>

          {/* Export / Import / Reset Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onExportWorkspaceConfig}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-[11px] font-medium text-[#F3F4F6] transition-colors hover:border-[#323946] hover:bg-[#1A1F28]"
            >
              <Download className="h-3.5 w-3.5 text-[#A1A8B3]" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-[11px] font-medium text-[#F3F4F6] transition-colors hover:border-[#323946] hover:bg-[#1A1F28]"
            >
              <Upload className="h-3.5 w-3.5 text-[#A1A8B3]" />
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
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-[11px] font-medium text-[#60A5FA] transition-colors hover:border-[#323946] hover:bg-[#1A1F28]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Onboarding
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 text-[11px] font-medium text-[#A1A8B3] transition-colors hover:border-[#EF4444]/40 hover:text-[#F87171]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
          </div>
        </div>

        {configStatus && (
          <div
            className={`flex items-center justify-between rounded-[4px] border px-3.5 py-2 font-mono text-xs ${
              configStatus.ok
                ? "border-[#22C55E]/35 bg-[#13161C] text-[#4ADE80]"
                : "border-[#EF4444]/35 bg-[#13161C] text-[#F87171]"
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

        {/* 1-Click Starter Templates (Compact Tabular List) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#F3F4F6]">
              1-Click Industry Starter Templates
            </span>
            <span className="font-mono text-[10px] text-[#6E7685]">
              Sets brand, currency, tone &amp; recommended caps
            </span>
          </div>
          <div className="divide-y divide-[#242934] rounded-[6px] border border-[#242934] bg-[#13161C]">
            {BUSINESS_STARTER_TEMPLATES.map((tpl) => {
              const isActive =
                companyName.trim().toLowerCase() === tpl.profile.companyName.toLowerCase();
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handlePickTemplate(tpl)}
                  className={`flex w-full flex-col justify-between gap-2 px-3.5 py-2.5 text-left transition-colors sm:flex-row sm:items-center ${
                    isActive ? "bg-[#1A1F28]" : "hover:bg-[#1A1F28]/60"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#F3F4F6]">{tpl.name}</span>
                      <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#60A5FA]">
                        {tpl.badge}
                      </span>
                      <span className="font-mono text-[10px] text-[#6E7685]">
                        {tpl.profile.companyName}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#A1A8B3]">{tpl.tagline}</p>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-[10px] font-medium ${
                      isActive ? "text-[#4ADE80]" : "text-[#60A5FA]"
                    }`}
                  >
                    {isActive ? "ACTIVE" : "Apply"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Business Profile Form */}
        <div className="space-y-4 rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                Company / Brand Name
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme FinTech"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                Support Team Sign-Off
              </label>
              <input
                type="text"
                value={supportTeamName}
                onChange={(e) => setSupportTeamName(e.target.value)}
                placeholder="e.g. Acme Payments Reliability Team"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                Default Currency
              </label>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value as SupportedCurrency)}
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.symbol} — {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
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
                      className={`rounded-[4px] border px-2 py-2 text-center text-xs font-medium transition-colors ${
                        active
                          ? "border-[#2563EB] bg-[#2563EB]/15 text-[#F3F4F6]"
                          : "border-[#242934] bg-[#090B0E] text-[#A1A8B3] hover:text-[#F3F4F6]"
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
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#F3F4F6]">
              <span>Custom SLA / Refund Policy Note (Appended to Customer Replies &amp; Post-Mortems)</span>
              <span className="font-mono text-[10px] text-[#6E7685]">Optional</span>
            </label>
            <textarea
              rows={2}
              value={customPolicyNote}
              onChange={(e) => setCustomPolicyNote(e.target.value)}
              placeholder="e.g. Refunds settle in 2–4 business days; enterprise SLA credits apply to next invoice."
              className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#242934] pt-3">
            <div className="font-mono text-[11px] text-[#6E7685]">
              Active Caps: ₹{policy.autoRefundLimitInr.toLocaleString("en-IN")} / $
              {policy.autoRefundLimitUsd} · Blast ≤{policy.blastRadiusCap} · Velocity ≤
              {policy.velocityLimit30d}/30d
            </div>
            <div className="flex items-center gap-3">
              {bizToast && <span className="font-mono text-xs text-[#4ADE80]">{bizToast}</span>}
              <button
                type="button"
                onClick={handleSaveBusiness}
                className="rounded-[4px] bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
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
      <div className="border-b border-[#242934] pb-4">
        <h2 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
          Inference &amp; Model Providers
        </h2>
        <p className="mt-1 text-xs text-[#A1A8B3]">
          Configure the synthesis provider for Node 3 (Causal Correlator) &amp; Node 4 (Planner).
          All 5 guardrail layers always run deterministically on the backend regardless of model choice.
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
              className={`rounded-[6px] border p-4 text-left transition-colors ${
                isSelected
                  ? "border-[#2563EB] bg-[#1A1F28]"
                  : "border-[#242934] bg-[#13161C] hover:border-[#323946]"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {p.id === "local" ? (
                    <Cpu className="h-4 w-4 text-[#60A5FA]" />
                  ) : (
                    <ShieldCheck
                      className={`h-4 w-4 ${isSelected ? "text-[#60A5FA]" : "text-[#A1A8B3]"}`}
                    />
                  )}
                  <span className="text-sm font-medium text-[#F3F4F6]">{p.name}</span>
                </div>
                <span
                  className={`h-2 w-2 rounded-full ${
                    isSelected ? "bg-[#2563EB]" : "bg-[#323946]"
                  }`}
                />
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-[#A1A8B3]">{p.defaultModel}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#6E7685]">{p.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Configuration Panel */}
      <div className="space-y-4 rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-[#F3F4F6]">
            {activeMeta.name} Configuration
          </span>
          <span className="font-mono text-[11px] text-[#A1A8B3]">
            Server Env Default: {serverDefaultMode}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">Model ID</label>
            <input
              type="text"
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              disabled={selectedProvider === "local"}
              className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#F3F4F6]">
              <span>API Key (BYOK · Session Memory Only)</span>
              <KeyRound className="h-3 w-3 text-[#6E7685]" />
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
              className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none disabled:opacity-50"
            />
          </div>
        </div>

        {testResult && (
          <div
            className={`flex items-center justify-between rounded-[4px] border px-3.5 py-2.5 font-mono text-xs ${
              testResult.ok
                ? "border-[#22C55E]/35 bg-[#090B0E] text-[#4ADE80]"
                : "border-[#EF4444]/35 bg-[#090B0E] text-[#F87171]"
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
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3.5 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] disabled:opacity-50"
          >
            {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test Connectivity (POST /api/test-model)
          </button>

          <div className="flex items-center gap-3">
            {savedToast && (
              <span className="font-mono text-xs text-[#4ADE80]">Configuration applied</span>
            )}
            <button
              type="button"
              onClick={handleSave}
              className="rounded-[4px] bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
            >
              Save Model Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
