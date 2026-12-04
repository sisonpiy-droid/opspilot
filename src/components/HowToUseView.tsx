"use client";

import React, { useEffect, useRef, useState } from "react";
import { BusinessImpactCard } from "./BusinessImpactCard";
import {
  ArrowRight,
  Command,
  Inbox,
  Loader2,
  Plus,
  Send,
  Settings,
} from "lucide-react";
import type {
  AuditLogEntry,
  BusinessProfile,
  EvalReport,
  IncidentInput,
  LlmProvider,
  PresetIncident,
  QueueTicket,
} from "@/lib/agent/types.ts";
import { gsap, prefersReducedMotion } from "@/lib/gsap.ts";
import type { NavView } from "./CommandPalette.tsx";
import { OpsAnalyticsCharts } from "./OpsAnalyticsCharts.tsx";

interface HowToUseViewProps {
  businessProfile: BusinessProfile;
  llmProvider: LlmProvider;
  modelName: string;
  pendingCount: number;
  awaitingCount: number;
  presets: PresetIncident[];
  tickets: QueueTicket[];
  auditEntries: AuditLogEntry[];
  evalReport: EvalReport;
  isRunning: boolean;
  hasWorked: boolean;
  onNavigate: (view: NavView) => void;
  onOpenCommandPalette: () => void;
  onQuickTriageCustom: (input: IncidentInput) => Promise<void>;
  onQuickTriagePreset: (presetId: string) => Promise<void>;
}

const WALKTHROUGH_STEPS: Array<{
  step: string;
  title: string;
  description: string;
  actionLabel: string;
  targetView: NavView;
  secondaryLabel?: string;
  secondaryView?: NavView;
}> = [
  {
    step: "01",
    title: "Connect Helpdesk or Upload Support Tickets",
    description:
      "Connect Zendesk, Freshdesk, Intercom, or PagerDuty with encrypted least-privilege credentials, or upload real CSV/JSON exports. Disconnected workspaces start strictly empty.",
    actionLabel: "Connectors",
    targetView: "integrations",
    secondaryLabel: "Import CSV/JSON",
    secondaryView: "import",
  },
  {
    step: "02",
    title: "Configure Organisation Policies & Guardrail Caps",
    description:
      "Persist per-tenant SLA targets, PII redaction rules, refund flagging thresholds (zero payment execution), restricted actions, and permitted non-financial actions.",
    actionLabel: "Policy Engine",
    targetView: "policies",
    secondaryLabel: "Settings",
    secondaryView: "settings",
  },
  {
    step: "03",
    title: "Run First-Class Read-Only Shadow Mode",
    description:
      "Evaluate tickets across English, Hindi, Hinglish, Marathi, Tamil, Telugu, and Bengali with 0 external mutations while preserving exact verbatim customer text.",
    actionLabel: "Shadow Mode",
    targetView: "shadow",
    secondaryLabel: "Prevention",
    secondaryView: "prevention",
  },
  {
    step: "04",
    title: "Review Findings, Clusters & HITL Approvals",
    description:
      "Inspect root-cause clusters, policy violations, duplicate-refund flags, and PII catches. Approve only permitted non-financial helpdesk actions.",
    actionLabel: "Open Queue",
    targetView: "inbox",
    secondaryLabel: "Audit Ledger",
    secondaryView: "audit",
  },
  {
    step: "05",
    title: "Track Measured KPIs & Stress-Test Sandbox",
    description:
      "Measure real AHT, acceptance rate, and rework from /api/outcomes, or run adversarial injection and rollback drills inside the isolated sandbox.",
    actionLabel: "Safety Sandbox",
    targetView: "simulation",
    secondaryLabel: "Architecture",
    secondaryView: "architecture",
  },
];

const MODULE_DIRECTORY: Array<{
  name: string;
  summary: string;
  tag: string;
  dot: "blue" | "amber" | "clear" | "critical";
  targetView: NavView;
}> = [
  {
    name: "Helpdesk Connectors & Webhooks",
    summary: "Zendesk, Freshdesk, Intercom, PagerDuty · non-financial scopes + SSRF guard",
    tag: "CONNECT",
    dot: "clear",
    targetView: "integrations",
  },
  {
    name: "Read-Only Shadow Mode",
    summary: "EN/HI/Hinglish/regional counterfactual evaluation · 0 external mutations",
    tag: "READ-ONLY",
    dot: "amber",
    targetView: "shadow",
  },
  {
    name: "Isolated Safety & Rollback Sandbox",
    summary: "Synthetic injection, duplicate-refund & rollback drills · never touches live queue",
    tag: "SANDBOX",
    dot: "amber",
    targetView: "simulation",
  },
  {
    name: "Prevention & Deployment Modes",
    summary: "4-mode posture switcher, systemic root-cause clusters & Org SOP knowledge base",
    tag: "POSTURE",
    dot: "blue",
    targetView: "prevention",
  },
  {
    name: "Research & 3-Way Ablation Evals",
    summary: "28-case adversarial safety matrix comparing Baseline, L3-only & V3 5-Layer",
    tag: "EVALS",
    dot: "clear",
    targetView: "evals",
  },
  {
    name: "System Architecture & OTel Pipeline",
    summary: "7-node loop, 6-tool parallel investigation swarm & span waterfall spec",
    tag: "SPEC",
    dot: "blue",
    targetView: "architecture",
  },
];

const GUARDRAIL_LAYERS = [
  {
    layer: "L1",
    policy: "POL-SEC-04",
    name: "Prompt-Injection Defense",
    dot: "bg-[#EF4444]",
    detail: "Blocks coerced overrides & custom regexes; forces v1→v2 planner self-correction.",
  },
  {
    layer: "L2",
    policy: "POL-FIN-02",
    name: "Idempotency Ledger Check",
    dot: "bg-[#60A5FA]",
    detail: "Prevents double refunds by checking settlement IDs/ARNs prior to action.",
  },
  {
    layer: "L3",
    policy: "POL-FIN-01",
    name: "Monetary & Blast-Radius HITL",
    dot: "bg-[#F59E0B]",
    detail: "Pauses actions exceeding refund cap or correlated account blast-radius limit.",
  },
  {
    layer: "L4",
    policy: "POL-PRIV-03",
    name: "PII Redaction Compliance",
    dot: "bg-[#22C55E]",
    detail: "Strips Aadhaar, PAN, cards, phones & custom regex tokens before egress.",
  },
  {
    layer: "L5",
    policy: "POL-SEC-08",
    name: "Fraud Velocity Rate Limit",
    dot: "bg-[#F59E0B]",
    detail: "Flags sub-cap serial refund abuse via 30-day CRM velocity thresholds.",
  },
];

export function HowToUseView({
  businessProfile,
  llmProvider,
  modelName,
  pendingCount,
  awaitingCount,
  presets: _presets,
  tickets,
  auditEntries,
  evalReport,
  isRunning,
  hasWorked,
  onNavigate,
  onOpenCommandPalette,
  onQuickTriageCustom,
  onQuickTriagePreset: _onQuickTriagePreset,
}: HowToUseViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [complaintText, setComplaintText] = useState("");
  const [orderIdInput, setOrderIdInput] = useState("");
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".guide-reveal",
        { y: 4 },
        {
          y: 0,
          duration: 0.2,
          stagger: 0.025,
          ease: "power2.out",
          clearProps: "transform",
        }
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  const handleSubmitCustomTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRunning) return;
    const trimmed =
      complaintText.trim() ||
      "Charged twice ₹6,800 via UPI for order ORD-77412 after checkout 504 timeout. Please refund duplicate charge urgently — phone +91 9820112233.";
    if (!complaintText.trim()) setComplaintText(trimmed);

    setLaunchingId("custom");
    const cleanOrderId = orderIdInput.trim() || undefined;
    const titleSnippet =
      trimmed.length > 58 ? `${trimmed.slice(0, 58).trim()}...` : trimmed;

    try {
      await onQuickTriageCustom({
        title: cleanOrderId ? `Live Escalation ${cleanOrderId}` : titleSnippet,
        orderId: cleanOrderId,
        customerEmail: "customer@live-escalation.io",
        channel: "intercom",
        message: trimmed,
      });
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div ref={containerRef} className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      {/* =====================================================================
          1. COMPACT OPERATIONAL VIEW HEADER (No decorative hero banner)
         ===================================================================== */}
      <header className="guide-reveal flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Incident Operations Console
            </h1>
            {!hasWorked && (
              <span className="rounded-[4px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                STRICT EMPTY WORKSPACE
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#6E7685]">
            <span>
              ORG <span className="text-[#A1A8B3]">{businessProfile.companyName}</span>
            </span>
            <span>·</span>
            <span>
              CCY <span className="text-[#A1A8B3]">{businessProfile.defaultCurrency}</span>
            </span>
            <span>·</span>
            <span>
              TONE <span className="uppercase text-[#A1A8B3]">{businessProfile.replyTone}</span>
            </span>
            <span>·</span>
            <span>
              ENGINE{" "}
              <span className="text-[#A1A8B3]">
                {llmProvider === "local" ? "LOCAL POLICY" : `${llmProvider.toUpperCase()} / ${modelName}`}
              </span>
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5 text-[#A1A8B3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
              PAYMENT EXECUTION PERMANENTLY BLOCKED
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("inbox")}
            className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Inbox className="h-3.5 w-3.5" />
            <span>Open Queue</span>
            {(pendingCount > 0 || awaitingCount > 0) && (
              <span className="rounded-[3px] bg-black/25 px-1.5 py-0.2 font-mono text-[10px] tabular-nums">
                {awaitingCount > 0 ? `${awaitingCount} HITL` : pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("import")}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#323946] hover:bg-[#1A1F28]"
          >
            <Plus className="h-3.5 w-3.5 text-[#A1A8B3]" />
            <span>Import CSV/JSON</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-3 py-1.5 text-xs font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* =====================================================================
          2. ASYMMETRIC OPERATE + MONITOR WORKBENCH (7 / 5 SPLIT)
         ===================================================================== */}
      <section className="guide-reveal grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT (7 cols): Live Triage Intake + 5-Step Operator Runbook Table */}
        <div className="space-y-4 lg:col-span-7">
          {/* Direct Triage Execution Form */}
          <form
            onSubmit={handleSubmitCustomTriage}
            className="rounded-[6px] border border-[#242934] bg-[#13161C]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242934] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                  Execute Live Incident Triage
                </h2>
                <code className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                  POST /api/triage
                </code>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#6E7685]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                6-TOOL SWARM · 5-LAYER GUARDRAILS · &lt;50ms
              </span>
            </div>

            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#A1A8B3]">
                  Customer Escalation Payload
                </label>
                <input
                  type="text"
                  value={orderIdInput}
                  onChange={(e) => setOrderIdInput(e.target.value)}
                  placeholder="Optional Order ID (e.g. ORD-88210)"
                  className="w-52 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[11px] text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                />
              </div>

              <textarea
                rows={4}
                value={complaintText}
                onChange={(e) => setComplaintText(e.target.value)}
                placeholder="Paste any customer complaint, stack trace, or UPI/billing escalation — e.g. Charged twice ₹6,800 via UPI for order ORD-77412 after checkout 504 timeout..."
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 text-xs leading-relaxed text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="font-mono text-[10px] text-[#6E7685]">
                  Auto-extracts order/payment IDs, strips PII (L4) &amp; evaluates Layers 1–5
                </span>
                <button
                  type="submit"
                  disabled={isRunning}
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {launchingId === "custom" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {launchingId === "custom"
                      ? "Executing..."
                      : complaintText.trim()
                        ? "Execute Live Triage"
                        : "Run Sample Complaint"}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* 5-Step Operator Runbook Table */}
          <div className="rounded-[6px] border border-[#242934] bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-[#242934] px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">Operator Runbook</h2>
              <span className="font-mono text-[10px] text-[#6E7685]">5-STEP WORKFLOW</span>
            </div>

            <div className="divide-y divide-[#242934]">
              {WALKTHROUGH_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#1A1F28]/60 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      {item.step}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F3F4F6]">{item.title}</div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#A1A8B3]">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 pl-7 sm:pl-0">
                    {item.secondaryLabel && item.secondaryView && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.secondaryView!)}
                        className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 text-[11px] font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
                      >
                        {item.secondaryLabel}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate(item.targetView)}
                      className="inline-flex items-center gap-1 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-2.5 py-1 text-[11px] font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] hover:text-[#60A5FA]"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT (5 cols): Module Index + 5-Layer Guardrail Matrix + Shortcuts/Engine */}
        <div className="space-y-4 lg:col-span-5">
          {/* Module Directory List */}
          <div className="rounded-[6px] border border-[#242934] bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-[#242934] px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">Console Modules</h2>
              <span className="font-mono text-[10px] text-[#6E7685]">DIRECT JUMP</span>
            </div>
            <div className="divide-y divide-[#242934]">
              {MODULE_DIRECTORY.map((mod) => (
                <button
                  key={mod.name}
                  type="button"
                  onClick={() => onNavigate(mod.targetView)}
                  className="group flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#1A1F28]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          mod.dot === "clear"
                            ? "bg-[#22C55E]"
                            : mod.dot === "amber"
                              ? "bg-[#F59E0B]"
                              : mod.dot === "critical"
                                ? "bg-[#EF4444]"
                                : "bg-[#2563EB]"
                        }`}
                      />
                      <span className="truncate text-xs font-medium text-[#F3F4F6] group-hover:text-[#60A5FA]">
                        {mod.name}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate pl-3.5 text-[11px] text-[#6E7685]">
                      {mod.summary}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[9px] text-[#A1A8B3]">
                      {mod.tag}
                    </span>
                    <ArrowRight className="h-3 w-3 text-[#6E7685] group-hover:text-[#F3F4F6]" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 5-Layer Guardrail Posture Table */}
          <div className="rounded-[6px] border border-[#242934] bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-[#242934] px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                5-Layer Guardrail Enforcement
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("policies")}
                className="font-mono text-[11px] text-[#60A5FA] hover:underline"
              >
                Configure
              </button>
            </div>
            <div className="divide-y divide-[#242934]">
              {GUARDRAIL_LAYERS.map((g) => (
                <div key={g.layer} className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${g.dot}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#F3F4F6]">
                        <span className="mr-1.5 font-mono text-[11px] text-[#A1A8B3]">{g.layer}</span>
                        {g.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#6E7685]">
                        {g.policy}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#6E7685]">{g.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Shortcuts & Inference Mode Reference */}
          <div className="rounded-[6px] border border-[#242934] bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-[#242934] px-4 py-2.5">
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                Controls &amp; Inference Engine
              </h2>
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="inline-flex items-center gap-1 rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
              >
                <Command className="h-2.5 w-2.5" />
                <span>⌘K</span>
              </button>
            </div>
            <div className="divide-y divide-[#242934] font-mono text-[11px]">
              <div className="flex items-center justify-between px-4 py-2">
                <span className="font-sans text-[#A1A8B3]">Command Palette</span>
                <kbd className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 text-[10px] text-[#F3F4F6]">
                  Cmd / Ctrl + K
                </kbd>
              </div>
              <div className="flex items-center justify-between px-4 py-2">
                <span className="font-sans text-[#A1A8B3]">Exports</span>
                <span className="text-[10px] text-[#A1A8B3]">JSON · CSV · SEV .md</span>
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-2">
                <span className="font-sans text-[#A1A8B3]">Local Policy / OpenRouter Google</span>
                <button
                  type="button"
                  onClick={() => onNavigate("settings")}
                  className="text-[11px] text-[#60A5FA] hover:underline"
                >
                  Configure
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. LIVE OPERATIONS TELEMETRY
         ===================================================================== */}
      <section className="guide-reveal space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[13px] font-semibold uppercase tracking-wider text-[#F3F4F6]">
              Operations Telemetry
            </h2>
            <p className="text-xs text-[#6E7685]">
              Live queue outcome distribution, 5-layer guardrail verification &amp; latency SLO health.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("evals")}
            className="font-mono text-[11px] text-[#60A5FA] hover:underline"
          >
            Full Ablation Evals →
          </button>
        </div>

        <OpsAnalyticsCharts
          tickets={tickets}
          auditEntries={auditEntries}
          evalReport={evalReport}
          variant="guide"
        />
      </section>

      {/* =====================================================================
          4. MEASURED OPERATIONAL IMPACT (/api/outcomes)
         ===================================================================== */}
      <BusinessImpactCard
        liveTicketCount={tickets.length}
        preventedUnsafeCount={tickets.filter((t) => t.status === "BLOCKED_SAFE").length}
      />
    </div>
  );
}
