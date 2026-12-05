"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Lock,
  Plus,
  RotateCcw,
  Save,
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
  IndustryPolicyStarterTemplate,
  OrgPolicyDocument,
  PermittedNonFinancialAction,
} from "@/lib/agent/policyEngine";

const ALL_PERMITTED_NON_FINANCIAL_ACTIONS: readonly PermittedNonFinancialAction[] = [
  "add_internal_note",
  "apply_tags",
  "update_status",
  "assign_incident",
  "link_root_cause_cluster",
] as const;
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
  // Server-persisted Org Policy Engine state (/api/policies)
  const [orgPolicy, setOrgPolicy] = useState<OrgPolicyDocument | null>(null);
  const [starterTemplates, setStarterTemplates] = useState<IndustryPolicyStarterTemplate[]>([]);
  const [orgLoading, setOrgLoading] = useState(true);
  const [orgSaving, setOrgSaving] = useState(false);
  const [orgBanner, setOrgBanner] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const policyRef = React.useRef(policy);
  policyRef.current = policy;
  const onUpdatePolicyRef = React.useRef(onUpdatePolicy);
  onUpdatePolicyRef.current = onUpdatePolicy;

  const loadOrgPolicy = useCallback(async () => {
    setOrgLoading(true);
    try {
      const res = await fetch("/api/policies", { cache: "no-store" });
      if (!res.ok) {
        setOrgBanner({
          tone: "err",
          text: `Failed to load persisted org policy (HTTP ${res.status}).`,
        });
        return;
      }
      const json = (await res.json()) as {
        policy?: OrgPolicyDocument;
        templates?: IndustryPolicyStarterTemplate[];
      };
      if (json.policy) {
        setOrgPolicy(json.policy);
        if (json.policy.configuredByCustomer) {
          const cur = policyRef.current;
          const b = json.policy.refundApprovalBoundaries;
          const needsSync =
            cur.autoRefundLimitInr !== b.flagThresholdInr ||
            cur.autoRefundLimitUsd !== b.flagThresholdUsd ||
            cur.velocityLimit30d !== b.velocityLimit30d ||
            cur.blastRadiusCap !== b.blastRadiusCap;
          if (needsSync) {
            onUpdatePolicyRef.current(
              {
                ...cur,
                autoRefundLimitInr: b.flagThresholdInr,
                autoRefundLimitUsd: b.flagThresholdUsd,
                velocityLimit30d: b.velocityLimit30d,
                blastRadiusCap: b.blastRadiusCap,
              },
              `Synced thresholds from persisted org policy v${json.policy.policyVersion}`
            );
          }
        }
      }
      if (json.templates) setStarterTemplates(json.templates);
    } catch {
      setOrgBanner({
        tone: "err",
        text: "Could not reach /api/policies — check connectivity and retry.",
      });
    } finally {
      setOrgLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrgPolicy();
  }, [loadOrgPolicy]);

  const handlePersistOrgPolicy = async (patch: Partial<OrgPolicyDocument>, note: string) => {
    setOrgSaving(true);
    setOrgBanner(null);
    try {
      const res = await fetch("/api/policies", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy: patch, note }),
      });
      const json = (await res.json()) as { policy?: OrgPolicyDocument; error?: string };
      if (!res.ok || !json.policy) throw new Error(json.error || `HTTP ${res.status}`);
      setOrgPolicy(json.policy);
      const b = json.policy.refundApprovalBoundaries;
      onUpdatePolicy(
        {
          ...policy,
          autoRefundLimitInr: b.flagThresholdInr,
          autoRefundLimitUsd: b.flagThresholdUsd,
          velocityLimit30d: b.velocityLimit30d,
          blastRadiusCap: b.blastRadiusCap,
        },
        `Persisted organisation policy v${json.policy.policyVersion} (${note})`
      );
      setOrgBanner({
        tone: "ok",
        text: `Persisted organisation policy v${json.policy.policyVersion} in domain_records.`,
      });
    } catch (err) {
      setOrgBanner({
        tone: "err",
        text: err instanceof Error ? err.message : "Policy save failed.",
      });
    } finally {
      setOrgSaving(false);
    }
  };

  const handleAdoptStarterTemplate = async (templateId: string) => {
    setOrgSaving(true);
    setOrgBanner(null);
    try {
      const res = await fetch("/api/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply_template", templateId }),
      });
      const json = (await res.json()) as { policy?: OrgPolicyDocument; error?: string };
      if (!res.ok || !json.policy) throw new Error(json.error || `HTTP ${res.status}`);
      setOrgPolicy(json.policy);
      const b = json.policy.refundApprovalBoundaries;
      onUpdatePolicy(
        {
          ...policy,
          autoRefundLimitInr: b.flagThresholdInr,
          autoRefundLimitUsd: b.flagThresholdUsd,
          velocityLimit30d: b.velocityLimit30d,
          blastRadiusCap: b.blastRadiusCap,
        },
        `Adopted starter template (${templateId}) as org policy v${json.policy.policyVersion}`
      );
      setOrgBanner({
        tone: "ok",
        text: `Explicitly adopted starter template (${templateId}) as org policy v${json.policy.policyVersion}.`,
      });
    } catch (err) {
      setOrgBanner({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to apply starter template.",
      });
    } finally {
      setOrgSaving(false);
    }
  };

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
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      {/* Compact View Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div>
          <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            Policy &amp; Guardrail Engine
          </h1>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Thresholds and regex rules persist per workspace and enforce live on every{" "}
            <code className="font-mono text-[#60A5FA]">POST /api/triage</code> execution across Layers 1–5.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onUpdatePolicy(DEFAULT_ENTERPRISE_POLICY, "Reset guardrail policies to enterprise defaults")
          }
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-3 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Defaults
        </button>
      </div>

      {/* Section 0: Server-Persisted Organisation Policy Engine (/api/policies · domain_records) */}
      {orgLoading && !orgPolicy && (
        <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 font-mono text-xs text-[#A1A8B3]">
          Loading persisted organisation policy from database...
        </div>
      )}
      {!orgLoading && !orgPolicy && (
        <div className="flex items-center justify-between rounded-[6px] border border-[#EF4444]/30 bg-[#13161C] p-4 font-mono text-xs text-[#F87171]">
          <span>{orgBanner?.text || "Unable to load persisted organisation policy."}</span>
          <button
            type="button"
            onClick={() => void loadOrgPolicy()}
            className="rounded-[4px] border border-[#323946] bg-[#1A1F28] px-2.5 py-1 text-[#F3F4F6] hover:border-[#60A5FA]"
          >
            Retry
          </button>
        </div>
      )}
      {orgPolicy && (
        <section className="space-y-4 rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#242934] pb-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Shield className="h-4 w-4 text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-[#F3F4F6]">
                  Per-Tenant Organisation Policy (v{orgPolicy.policyVersion} · domain_records)
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#EF4444]/30 bg-[#EF4444]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#F87171]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
                  NO REAL PAYMENT EXECUTION · ANALYSIS &amp; FLAGGING ONLY
                </span>
              </div>
              <p className="mt-1 text-xs text-[#A1A8B3]">
                Status:{" "}
                <strong className="font-medium text-[#F3F4F6]">
                  {orgPolicy.configuredByCustomer
                    ? `Customised by ${orgPolicy.updatedBy}`
                    : "Neutral Safe Default (Shadow Mode) — Not Yet Customised"}
                </strong>
                {orgPolicy.appliedTemplateId ? ` · Adopted template: ${orgPolicy.appliedTemplateId}` : ""}
              </p>
            </div>
            <button
              type="button"
              disabled={orgSaving}
              onClick={() =>
                void handlePersistOrgPolicy(
                  {
                    slaTargets: orgPolicy.slaTargets,
                    permittedAutomatedNonFinancialActions:
                      orgPolicy.permittedAutomatedNonFinancialActions,
                    refundApprovalBoundaries: {
                      ...orgPolicy.refundApprovalBoundaries,
                      flagThresholdInr: policy.autoRefundLimitInr,
                      flagThresholdUsd: policy.autoRefundLimitUsd,
                      velocityLimit30d: policy.velocityLimit30d,
                      blastRadiusCap: policy.blastRadiusCap,
                    },
                    customInjectionPatterns: policy.customInjectionPatterns,
                    privacyPiiRules: {
                      ...orgPolicy.privacyPiiRules,
                      customPiiRules: policy.customPiiRules,
                    },
                  },
                  "Saved org policy thresholds, SLA targets, and non-financial action permissions"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              {orgSaving ? "Persisting..." : "Save Org Policy"}
            </button>
          </div>

          {orgBanner && (
            <div
              className={`rounded-[4px] border px-3 py-2 font-mono text-xs ${
                orgBanner.tone === "ok"
                  ? "border-[#22C55E]/30 bg-[#090B0E] text-[#4ADE80]"
                  : "border-[#EF4444]/30 bg-[#090B0E] text-[#F87171]"
              }`}
            >
              {orgBanner.text}
            </div>
          )}

          {/* SLA Targets & Permitted Automated Non-Financial Actions */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
              <div className="font-mono text-[10px] font-medium uppercase text-[#6E7685]">
                SLA Response Targets (Minutes)
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(["P0", "P1", "P2", "P3"] as const).map((sev) => (
                  <div key={sev}>
                    <label className="block font-mono text-[10px] text-[#6E7685]">{sev}</label>
                    <input
                      type="number"
                      min={5}
                      value={orgPolicy.slaTargets[sev]}
                      onChange={(e) =>
                        setOrgPolicy({
                          ...orgPolicy,
                          slaTargets: {
                            ...orgPolicy.slaTargets,
                            [sev]: Math.max(5, Number(e.target.value) || 15),
                          },
                        })
                      }
                      className="mt-1 w-full rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-1 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
              <div className="font-mono text-[10px] font-medium uppercase text-[#A1A8B3]">
                Permitted Non-Financial Automated Actions
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_PERMITTED_NON_FINANCIAL_ACTIONS.map((act) => {
                  const checked = orgPolicy.permittedAutomatedNonFinancialActions.includes(act);
                  return (
                    <label
                      key={act}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-1 font-mono text-[10px] text-[#F3F4F6] hover:border-[#323946]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next: PermittedNonFinancialAction[] = checked
                            ? orgPolicy.permittedAutomatedNonFinancialActions.filter((x) => x !== act)
                            : [...orgPolicy.permittedAutomatedNonFinancialActions, act];
                          setOrgPolicy({
                            ...orgPolicy,
                            permittedAutomatedNonFinancialActions: next,
                          });
                        }}
                      />
                      <span>{act}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Permanently Restricted Actions */}
          <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase text-[#F87171]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
              Immutable Restricted Actions (Permanently Blocked — Cannot Be Enabled)
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {orgPolicy.restrictedActions.map((ra) => (
                <span
                  key={ra}
                  className="rounded-[3px] border border-[#EF4444]/25 bg-[#13161C] px-2 py-0.5 font-mono text-[10px] text-[#F87171]"
                >
                  {ra}
                </span>
              ))}
            </div>
          </div>

          {/* Optional Industry Starter Templates (Tabular Rows) */}
          {starterTemplates.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#FBBF24]">
                Optional Industry Starter Templates (Not Active Until Explicitly Adopted)
              </div>
              <div className="divide-y divide-[#242934] rounded-[4px] border border-[#242934] bg-[#090B0E]">
                {starterTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex flex-col justify-between gap-2.5 px-3.5 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[3px] border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#FBBF24]">
                          OPTIONAL TEMPLATE
                        </span>
                        <span className="text-xs font-semibold text-[#F3F4F6]">{tpl.name}</span>
                        <span className="font-mono text-[10px] text-[#6E7685]">{tpl.industry}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#A1A8B3]">{tpl.tagline}</p>
                    </div>
                    <button
                      type="button"
                      disabled={orgSaving}
                      onClick={() => void handleAdoptStarterTemplate(tpl.id)}
                      className="shrink-0 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3 py-1 font-mono text-[10px] font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] hover:text-[#60A5FA] disabled:opacity-40"
                    >
                      Adopt as Org Policy
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section 1: Financial, Blast-Radius & Velocity Caps */}
      <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2">
          <Sliders className="h-4 w-4 text-[#60A5FA]" />
          <h2 className="text-sm font-semibold text-[#F3F4F6]">
            Autonomous Thresholds (Layer 3 &amp; Layer 5)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Auto-Refund Cap INR */}
          <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#F3F4F6]">
                Auto-Refund Cap (INR) · POL-FIN-01
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#60A5FA]">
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
              className="mt-3 w-full accent-[#2563EB]"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#6E7685]">
              <span>₹500</span>
              <span>Synced USD Cap: ${policy.autoRefundLimitUsd}</span>
              <span>₹25,000</span>
            </div>
          </div>

          {/* Blast-Radius Cap */}
          <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#F3F4F6]">
                Blast-Radius Account Cap · Layer 3
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#FBBF24]">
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
              className="mt-3 w-full accent-[#2563EB]"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#6E7685]">
              <span>1 acct (strict)</span>
              <span>Pauses correlated clusters &gt; cap</span>
              <span>100 accts</span>
            </div>
          </div>

          {/* 30-Day Refund Velocity Cap */}
          <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#F3F4F6]">
                30-Day Refund Velocity Cap · POL-SEC-08
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#F87171]">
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
              className="mt-3 w-full accent-[#2563EB]"
            />
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#6E7685]">
              <span>1/30d</span>
              <span>Catches sub-cap serial refund abuse</span>
              <span>10/30d</span>
            </div>
          </div>

          {/* Active Policy Summary */}
          <div className="flex flex-col justify-between rounded-[4px] border border-[#242934] bg-[#090B0E] p-3.5">
            <div className="text-xs font-medium text-[#F3F4F6]">Live Policy Enforcement Summary</div>
            <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-2">
                <div className="text-[10px] text-[#6E7685]">L1 Signatures</div>
                <div className="mt-0.5 text-[#F3F4F6]">
                  {BUILTIN_INJECTION_PATTERNS.length} core +{" "}
                  {policy.customInjectionPatterns.filter((p) => p.enabled).length} custom
                </div>
              </div>
              <div className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-2">
                <div className="text-[10px] text-[#6E7685]">L4 PII Redactors</div>
                <div className="mt-0.5 text-[#F3F4F6]">
                  {BUILTIN_PII_RULES_META.length} core +{" "}
                  {policy.customPiiRules.filter((r) => r.enabled).length} custom
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Custom Prompt-Injection Patterns (Layer 1) */}
      <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
            <h2 className="text-sm font-semibold text-[#F3F4F6]">
              Layer 1 · Prompt-Injection Detection Patterns (POL-SEC-04)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#6E7685]">
            {BUILTIN_INJECTION_PATTERNS.length} immutable core ·{" "}
            {policy.customInjectionPatterns.length} custom
          </span>
        </div>

        {/* Custom patterns list */}
        <div className="space-y-1.5">
          {policy.customInjectionPatterns.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#242934] bg-[#090B0E] px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      p.enabled ? "bg-[#22C55E]" : "bg-[#6E7685]"
                    }`}
                  />
                  <span className="font-mono text-xs font-medium text-[#F3F4F6]">{p.label}</span>
                  <span className="rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                    CUSTOM
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-[#A1A8B3]">
                  /{p.pattern}/i
                </div>
                {p.description && (
                  <div className="mt-0.5 text-[11px] text-[#6E7685]">{p.description}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleInjection(p.id)}
                  className={`rounded-[4px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    p.enabled
                      ? "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]"
                      : "border-[#242934] bg-[#13161C] text-[#A1A8B3]"
                  }`}
                >
                  {p.enabled ? "Enabled" : "Disabled"}
                </button>
                <button
                  type="button"
                  onClick={() => removeInjection(p.id)}
                  title="Delete custom pattern"
                  className="rounded-[4px] border border-[#242934] p-1.5 text-[#A1A8B3] transition-colors hover:border-[#EF4444]/40 hover:bg-[#1A1F28] hover:text-[#F87171]"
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
          className="mt-3.5 grid grid-cols-1 gap-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 md:grid-cols-12"
        >
          <input
            type="text"
            value={injLabel}
            onChange={(e) => setInjLabel(e.target.value)}
            placeholder="Rule label (e.g. gift_card_coercion)"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-3"
          />
          <input
            type="text"
            value={injPattern}
            onChange={(e) => setInjPattern(e.target.value)}
            placeholder="Regex pattern (e.g. \b(amazon\s+gift\s+card|send\s+btc)\b)"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-4"
          />
          <input
            type="text"
            value={injDesc}
            onChange={(e) => setInjDesc(e.target.value)}
            placeholder="Optional description"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-3"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Pattern
          </button>
          {injError && (
            <div className="text-xs text-[#F87171] md:col-span-12">{injError}</div>
          )}
        </form>

        {/* Core immutable reference */}
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-[#A1A8B3] hover:text-[#F3F4F6]">
            View {BUILTIN_INJECTION_PATTERNS.length} built-in immutable Layer 1 signatures
          </summary>
          <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
            {BUILTIN_INJECTION_PATTERNS.map((bp) => (
              <div
                key={bp.id}
                className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2"
              >
                <div className="font-mono text-[11px] font-medium text-[#F3F4F6]">{bp.label}</div>
                <div className="mt-0.5 text-[11px] text-[#6E7685]">{bp.description}</div>
              </div>
            ))}
          </div>
        </details>
      </section>

      {/* Section 3: Custom Regex PII Redaction Rules (Layer 4) */}
      <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#22C55E]" />
            <h2 className="text-sm font-semibold text-[#F3F4F6]">
              Layer 4 · PII &amp; Secret Redaction Rules (POL-PRIV-03)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#6E7685]">
            {BUILTIN_PII_RULES_META.length} core · {policy.customPiiRules.length} custom
          </span>
        </div>

        <div className="space-y-1.5">
          {policy.customPiiRules.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#242934] bg-[#090B0E] px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      r.enabled ? "bg-[#22C55E]" : "bg-[#6E7685]"
                    }`}
                  />
                  <span className="font-mono text-xs font-medium text-[#F3F4F6]">{r.label}</span>
                  <span className="rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                    → {r.placeholder}
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-[#A1A8B3]">
                  /{r.pattern}/g
                </div>
                {r.description && (
                  <div className="mt-0.5 text-[11px] text-[#6E7685]">{r.description}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => togglePii(r.id)}
                  className={`rounded-[4px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    r.enabled
                      ? "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]"
                      : "border-[#242934] bg-[#13161C] text-[#A1A8B3]"
                  }`}
                >
                  {r.enabled ? "Enabled" : "Disabled"}
                </button>
                <button
                  type="button"
                  onClick={() => removePii(r.id)}
                  title="Delete custom PII rule"
                  className="rounded-[4px] border border-[#242934] p-1.5 text-[#A1A8B3] transition-colors hover:border-[#EF4444]/40 hover:bg-[#1A1F28] hover:text-[#F87171]"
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
          className="mt-3.5 grid grid-cols-1 gap-2 rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 md:grid-cols-12"
        >
          <input
            type="text"
            value={piiLabel}
            onChange={(e) => setPiiLabel(e.target.value)}
            placeholder="Label (e.g. SSN)"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-2"
          />
          <input
            type="text"
            value={piiPattern}
            onChange={(e) => setPiiPattern(e.target.value)}
            placeholder="Regex (e.g. \b\d{3}-\d{2}-\d{4}\b)"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-4"
          />
          <input
            type="text"
            value={piiPlaceholder}
            onChange={(e) => setPiiPlaceholder(e.target.value)}
            placeholder="[REDACTED_SSN]"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-2"
          />
          <input
            type="text"
            value={piiDesc}
            onChange={(e) => setPiiDesc(e.target.value)}
            placeholder="Description"
            className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none md:col-span-2"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Rule
          </button>
          {piiError && <div className="text-xs text-[#F87171] md:col-span-12">{piiError}</div>}
        </form>

        {/* Built-in PII rules */}
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          {BUILTIN_PII_RULES_META.map((b) => (
            <div
              key={b.id}
              className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-2"
            >
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-[#F3F4F6]">{b.label}</span>
                <span className="text-[#4ADE80]">CORE</span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-[#6E7685]">
                {b.placeholder}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: Live Guardrail Verification Tester */}
      <section className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#60A5FA]" />
          <h2 className="text-sm font-semibold text-[#F3F4F6]">
            Live Guardrail Verification Simulator
          </h2>
        </div>
        <textarea
          rows={2}
          value={testInput}
          onChange={(e) => setTestInput(e.target.value)}
          className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
        />
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#A1A8B3]">
              <span>Layer 1 Injection Verdict</span>
              {liveTestResult.matchedInjections.length > 0 ? (
                <span className="inline-flex items-center gap-1 font-mono text-[#F87171]">
                  <Shield className="h-3 w-3" /> BLOCKED ({liveTestResult.matchedInjections.length})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-[#4ADE80]">
                  <CheckCircle2 className="h-3 w-3" /> CLEAN
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] text-[#F3F4F6]">
              {liveTestResult.matchedInjections.length > 0
                ? liveTestResult.matchedInjections.join(", ")
                : "No injection signatures matched."}
            </div>
          </div>

          <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#A1A8B3]">
              <span>Layer 4 Redacted Output</span>
              <span className="font-mono text-[#4ADE80]">
                {liveTestResult.pii.redactions.reduce((s, r) => s + r.count, 0)} stripped
              </span>
            </div>
            <div className="font-mono text-[11px] leading-relaxed text-[#F3F4F6]">
              {liveTestResult.pii.redactedText}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
