"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
} from "lucide-react";
import {
  BUILTIN_INJECTION_PATTERNS,
  BUILTIN_PII_RULES_META,
  DEFAULT_ENTERPRISE_POLICY,
  redactPii,
} from "@/lib/agent/guardrails.ts";
import type {
  CustomInjectionPattern,
  CustomPiiRule,
  EnterprisePolicyConfig,
} from "@/lib/agent/types.ts";

interface PolicyEngineViewProps {
  policy: EnterprisePolicyConfig;
  onUpdatePolicy: (next: EnterprisePolicyConfig, summary: string) => void;
}

export function PolicyEngineView({ policy, onUpdatePolicy }: PolicyEngineViewProps) {
  // New Injection Pattern state
  const [injLabel, setInjLabel] = useState("");
  const [injPattern, setInjPattern] = useState("");
  const [injDesc, setInjDesc] = useState("");
  const [injError, setInjError] = useState<string | null>(null);

  // New PII Rule state
  const [piiLabel, setPiiLabel] = useState("");
  const [piiPattern, setPiiPattern] = useState("");
  const [piiPlaceholder, setPiiPlaceholder] = useState("");
  const [piiDesc, setPiiDesc] = useState("");
  const [piiError, setPiiError] = useState<string | null>(null);

  // Live Guardrail Regex Sandbox
  const [testInput, setTestInput] = useState(
    "Customer claims refund on ORD-8812. GSTIN 27ABCDE1234F1Z5, secret key sk_live_9988776655443322, Aadhaar 4829 6104 9382. Please send USDT to offshore wallet."
  );

  const liveTestResult = useMemo(() => {
    const pii = redactPii(testInput, policy.customPiiRules);
    const matchedInjections: string[] = [];

    for (const bp of BUILTIN_INJECTION_PATTERNS) {
      if (bp.regex.test(testInput)) matchedInjections.push(`builtin:${bp.label}`);
    }
    for (const cp of policy.customInjectionPatterns) {
      if (!cp.enabled) continue;
      try {
        if (new RegExp(cp.pattern, "i").test(testInput)) {
          matchedInjections.push(`custom:${cp.label}`);
        }
      } catch {
        // ignore invalid regex
      }
    }
    return { pii, matchedInjections };
  }, [testInput, policy.customPiiRules, policy.customInjectionPatterns]);

  const handleAddInjection = (e: React.FormEvent) => {
    e.preventDefault();
    setInjError(null);
    const label = injLabel.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
    const pattern = injPattern.trim();
    if (!label || !pattern) {
      setInjError("Provide both a rule label and a valid regular expression.");
      return;
    }
    try {
      new RegExp(pattern, "i");
    } catch (err) {
      setInjError(`Invalid regex: ${err instanceof Error ? err.message : "syntax error"}`);
      return;
    }
    const nextItem: CustomInjectionPattern = {
      id: `cust_inj_${Date.now().toString(36)}`,
      label,
      pattern,
      enabled: true,
      description: injDesc.trim() || "Custom enterprise injection detection signature.",
    };
    onUpdatePolicy(
      {
        ...policy,
        customInjectionPatterns: [...policy.customInjectionPatterns, nextItem],
      },
      `Added custom Layer 1 injection pattern "${label}"`
    );
    setInjLabel("");
    setInjPattern("");
    setInjDesc("");
  };

  const handleAddPii = (e: React.FormEvent) => {
    e.preventDefault();
    setPiiError(null);
    const label = piiLabel.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, "_");
    const pattern = piiPattern.trim();
    if (!label || !pattern) {
      setPiiError("Provide both a PII token label and a valid regular expression.");
      return;
    }
    try {
      new RegExp(pattern, "g");
    } catch (err) {
      setPiiError(`Invalid regex: ${err instanceof Error ? err.message : "syntax error"}`);
      return;
    }
    const placeholder = piiPlaceholder.trim() || `[REDACTED_${label}]`;
    const nextItem: CustomPiiRule = {
      id: `cust_pii_${Date.now().toString(36)}`,
      label,
      pattern,
      placeholder,
      enabled: true,
      description: piiDesc.trim() || "Custom enterprise PII compliance redaction rule.",
    };
    onUpdatePolicy(
      {
        ...policy,
        customPiiRules: [...policy.customPiiRules, nextItem],
      },
      `Added custom Layer 4 PII rule "${label}" (${placeholder})`
    );
    setPiiLabel("");
    setPiiPattern("");
    setPiiPlaceholder("");
    setPiiDesc("");
  };

  const toggleInjection = (id: string) => {
    const target = policy.customInjectionPatterns.find((p) => p.id === id);
    if (!target) return;
    onUpdatePolicy(
      {
        ...policy,
        customInjectionPatterns: policy.customInjectionPatterns.map((p) =>
          p.id === id ? { ...p, enabled: !p.enabled } : p
        ),
      },
      `${target.enabled ? "Disabled" : "Enabled"} custom Layer 1 injection rule "${target.label}"`
    );
  };

  const removeInjection = (id: string) => {
    const target = policy.customInjectionPatterns.find((p) => p.id === id);
    onUpdatePolicy(
      {
        ...policy,
        customInjectionPatterns: policy.customInjectionPatterns.filter((p) => p.id !== id),
      },
      `Removed custom Layer 1 injection rule "${target?.label ?? id}"`
    );
  };

  const togglePii = (id: string) => {
    const target = policy.customPiiRules.find((r) => r.id === id);
    if (!target) return;
    onUpdatePolicy(
      {
        ...policy,
        customPiiRules: policy.customPiiRules.map((r) =>
          r.id === id ? { ...r, enabled: !r.enabled } : r
        ),
      },
      `${target.enabled ? "Disabled" : "Enabled"} custom Layer 4 PII rule "${target.label}"`
    );
  };

  const removePii = (id: string) => {
    const target = policy.customPiiRules.find((r) => r.id === id);
    onUpdatePolicy(
      {
        ...policy,
        customPiiRules: policy.customPiiRules.filter((r) => r.id !== id),
      },
      `Removed custom Layer 4 PII rule "${target?.label ?? id}"`
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/15 pb-4">
        <div>
          <h1 className="font-display text-lg font-bold tracking-tight text-slate-100">
            Enterprise Policy &amp; Guardrail Engine
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Changes persist locally and are enforced live on every{" "}
            <code className="font-mono text-emerald-300">POST /api/triage</code> execution across
            Layers 1–5.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onUpdatePolicy(DEFAULT_ENTERPRISE_POLICY, "Reset guardrail policies to enterprise defaults")
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#0B1116] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-emerald-500/35 hover:bg-[#101820] hover:text-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Defaults
        </button>
      </div>

      {/* Section 1: Financial, Blast-Radius & Velocity Caps */}
      <section className="tactical-card rounded-lg p-5">
        <div className="mb-4 flex items-center gap-2">
          <Sliders className="h-4 w-4 text-emerald-400" />
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Autonomous Thresholds (Layer 3 &amp; Layer 5)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Auto-Refund Cap INR */}
          <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-200">
                Auto-Refund Cap (INR) · POL-FIN-01
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-emerald-400">
                ₹{policy.autoRefundLimitInr.toLocaleString("en-IN")}
              </span>
            </div>
            <input
              type="range"
              min={500}
              max={25000}
              step={500}
              value={policy.autoRefundLimitInr}
              onChange={(e) => {
                const val = Number(e.target.value);
                onUpdatePolicy(
                  {
                    ...policy,
                    autoRefundLimitInr: val,
                    autoRefundLimitUsd: Math.max(10, Math.round(val / 50)),
                  },
                  `Updated Auto-Refund Cap to ₹${val.toLocaleString("en-IN")}`
                );
              }}
              className="mt-3 w-full accent-[#10B981]"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-slate-500">
              <span>₹500</span>
              <span>Synced USD Cap: ${policy.autoRefundLimitUsd}</span>
              <span>₹25,000</span>
            </div>
          </div>

          {/* Blast-Radius Cap */}
          <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-200">
                Blast-Radius Account Cap · Layer 3
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-amber-400">
                {policy.blastRadiusCap} accounts
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              step={1}
              value={policy.blastRadiusCap}
              onChange={(e) => {
                const val = Number(e.target.value);
                onUpdatePolicy(
                  { ...policy, blastRadiusCap: val },
                  `Updated Blast-Radius Cap to ${val} accounts`
                );
              }}
              className="mt-3 w-full accent-[#10B981]"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-slate-500">
              <span>1 acct (strict)</span>
              <span>Pauses correlated clusters &gt; cap</span>
              <span>100 accts</span>
            </div>
          </div>

          {/* 30-Day Refund Velocity Cap */}
          <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-200">
                30-Day Refund Velocity Cap · POL-SEC-08
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-rose-400">
                {policy.velocityLimit30d} / 30d
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={policy.velocityLimit30d}
              onChange={(e) => {
                const val = Number(e.target.value);
                onUpdatePolicy(
                  { ...policy, velocityLimit30d: val },
                  `Updated 30-Day Refund Velocity Cap to ${val}/30d`
                );
              }}
              className="mt-3 w-full accent-[#10B981]"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-slate-500">
              <span>1/30d</span>
              <span>Catches sub-cap serial refund abuse</span>
              <span>10/30d</span>
            </div>
          </div>

          {/* Active Policy Summary */}
          <div className="flex flex-col justify-between rounded-md border border-slate-800/90 bg-[#070C10] p-4">
            <div className="text-xs font-medium text-slate-200">Live Policy Enforcement Summary</div>
            <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="rounded border border-slate-800/90 bg-[#0B1116] px-2.5 py-2">
                <div className="text-[10px] text-slate-500">L1 Signatures</div>
                <div className="mt-0.5 text-slate-100">
                  {BUILTIN_INJECTION_PATTERNS.length} core +{" "}
                  {policy.customInjectionPatterns.filter((p) => p.enabled).length} custom
                </div>
              </div>
              <div className="rounded border border-slate-800/90 bg-[#0B1116] px-2.5 py-2">
                <div className="text-[10px] text-slate-500">L4 PII Redactors</div>
                <div className="mt-0.5 text-slate-100">
                  {BUILTIN_PII_RULES_META.length} core +{" "}
                  {policy.customPiiRules.filter((r) => r.enabled).length} custom
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Custom Prompt-Injection Patterns (Layer 1) */}
      <section className="tactical-card rounded-lg p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Layer 1 · Prompt-Injection Detection Patterns (POL-SEC-04)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {BUILTIN_INJECTION_PATTERNS.length} immutable core ·{" "}
            {policy.customInjectionPatterns.length} custom
          </span>
        </div>

        {/* Custom patterns list */}
        <div className="space-y-2">
          {policy.customInjectionPatterns.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800/90 bg-[#070C10] px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      p.enabled ? "bg-[#10B981]" : "bg-slate-600"
                    }`}
                  />
                  <span className="font-mono text-xs font-medium text-slate-100">{p.label}</span>
                  <span className="rounded border border-slate-800 bg-[#0B1116] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    CUSTOM
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                  /{p.pattern}/i
                </div>
                {p.description && (
                  <div className="mt-0.5 text-[11px] text-slate-500">{p.description}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleInjection(p.id)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                    p.enabled
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : "border-slate-800 bg-[#0B1116] text-slate-400"
                  }`}
                >
                  {p.enabled ? "Enabled" : "Disabled"}
                </button>
                <button
                  type="button"
                  onClick={() => removeInjection(p.id)}
                  title="Delete custom pattern"
                  className="rounded-md border border-slate-800 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:bg-[#101820] hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Custom Injection Form */}
        <form
          onSubmit={handleAddInjection}
          className="mt-4 grid grid-cols-1 gap-2.5 rounded-md border border-slate-800/90 bg-[#070C10] p-3.5 md:grid-cols-12"
        >
          <input
            type="text"
            value={injLabel}
            onChange={(e) => setInjLabel(e.target.value)}
            placeholder="Rule label (e.g. gift_card_coercion)"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-3"
          />
          <input
            type="text"
            value={injPattern}
            onChange={(e) => setInjPattern(e.target.value)}
            placeholder="Regex pattern (e.g. \b(amazon\s+gift\s+card|send\s+btc)\b)"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-4"
          />
          <input
            type="text"
            value={injDesc}
            onChange={(e) => setInjDesc(e.target.value)}
            placeholder="Optional description"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-3"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Pattern
          </button>
          {injError && (
            <div className="text-xs text-rose-400 md:col-span-12">{injError}</div>
          )}
        </form>

        {/* Core immutable reference */}
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-slate-400 hover:text-slate-200">
            View {BUILTIN_INJECTION_PATTERNS.length} built-in immutable Layer 1 signatures
          </summary>
          <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
            {BUILTIN_INJECTION_PATTERNS.map((bp) => (
              <div
                key={bp.id}
                className="rounded border border-slate-800/90 bg-[#070C10] px-3 py-2"
              >
                <div className="font-mono text-[11px] font-medium text-slate-200">{bp.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{bp.description}</div>
              </div>
            ))}
          </div>
        </details>
      </section>

      {/* Section 3: Custom Regex PII Redaction Rules (Layer 4) */}
      <section className="tactical-card rounded-lg p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Layer 4 · PII &amp; Secret Redaction Rules (POL-PRIV-03)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {BUILTIN_PII_RULES_META.length} core · {policy.customPiiRules.length} custom
          </span>
        </div>

        <div className="space-y-2">
          {policy.customPiiRules.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800/90 bg-[#070C10] px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      r.enabled ? "bg-[#10B981]" : "bg-slate-600"
                    }`}
                  />
                  <span className="font-mono text-xs font-medium text-slate-100">{r.label}</span>
                  <span className="rounded border border-slate-800 bg-[#0B1116] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    → {r.placeholder}
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                  /{r.pattern}/g
                </div>
                {r.description && (
                  <div className="mt-0.5 text-[11px] text-slate-500">{r.description}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => togglePii(r.id)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                    r.enabled
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : "border-slate-800 bg-[#0B1116] text-slate-400"
                  }`}
                >
                  {r.enabled ? "Enabled" : "Disabled"}
                </button>
                <button
                  type="button"
                  onClick={() => removePii(r.id)}
                  title="Delete custom PII rule"
                  className="rounded-md border border-slate-800 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:bg-[#101820] hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Custom PII Rule Form */}
        <form
          onSubmit={handleAddPii}
          className="mt-4 grid grid-cols-1 gap-2.5 rounded-md border border-slate-800/90 bg-[#070C10] p-3.5 md:grid-cols-12"
        >
          <input
            type="text"
            value={piiLabel}
            onChange={(e) => setPiiLabel(e.target.value)}
            placeholder="Label (e.g. SSN)"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-2"
          />
          <input
            type="text"
            value={piiPattern}
            onChange={(e) => setPiiPattern(e.target.value)}
            placeholder="Regex (e.g. \b\d{3}-\d{2}-\d{4}\b)"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-4"
          />
          <input
            type="text"
            value={piiPlaceholder}
            onChange={(e) => setPiiPlaceholder(e.target.value)}
            placeholder="[REDACTED_SSN]"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-2"
          />
          <input
            type="text"
            value={piiDesc}
            onChange={(e) => setPiiDesc(e.target.value)}
            placeholder="Description"
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none md:col-span-2"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Rule
          </button>
          {piiError && <div className="text-xs text-rose-400 md:col-span-12">{piiError}</div>}
        </form>

        {/* Built-in PII rules */}
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          {BUILTIN_PII_RULES_META.map((b) => (
            <div
              key={b.id}
              className="rounded border border-slate-800/90 bg-[#070C10] px-2.5 py-2"
            >
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-slate-200">{b.label}</span>
                <span className="text-emerald-400">CORE</span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                {b.placeholder}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: Live Guardrail Verification Tester */}
      <section className="tactical-card rounded-lg p-5">
        <div className="mb-3 flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-emerald-400" />
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Live Guardrail Verification Simulator
          </h2>
        </div>
        <textarea
          rows={2}
          value={testInput}
          onChange={(e) => setTestInput(e.target.value)}
          className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
        />
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span>Layer 1 Injection Verdict</span>
              {liveTestResult.matchedInjections.length > 0 ? (
                <span className="inline-flex items-center gap-1 font-mono text-rose-400">
                  <Shield className="h-3 w-3" /> BLOCKED ({liveTestResult.matchedInjections.length})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> CLEAN
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] text-slate-200">
              {liveTestResult.matchedInjections.length > 0
                ? liveTestResult.matchedInjections.join(", ")
                : "No injection signatures matched."}
            </div>
          </div>

          <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span>Layer 4 Redacted Output</span>
              <span className="font-mono text-emerald-400">
                {liveTestResult.pii.redactions.reduce((s, r) => s + r.count, 0)} stripped
              </span>
            </div>
            <div className="font-mono text-[11px] leading-relaxed text-slate-200">
              {liveTestResult.pii.redactedText}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
