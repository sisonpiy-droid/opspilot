"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { BusinessImpactCard } from "./BusinessImpactCard";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Command,
  Cpu,
  FileText,
  Inbox,
  Layers,
  Loader2,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Terminal,
  Upload,
  Webhook,
  Zap,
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

const INSTANT_PRESET_IDS = [
  "upi-double-charge-hitl",
  "low-value-auto-refund",
  "prompt-injection-attack",
] as const;

const WALKTHROUGH_STEPS: Array<{
  step: number;
  title: string;
  description: string;
  actionLabel: string;
  targetView: NavView;
  secondaryLabel?: string;
  secondaryView?: NavView;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    step: 1,
    title: "Connect Helpdesk or Upload Real Support Tickets",
    description:
      "Connect Zendesk, Freshdesk, Intercom, or PagerDuty with least-privilege encrypted credentials (honest unconnected status until verified), or upload real CSV/JSON ticket exports. Disconnected workspaces start strictly empty with zero fake tickets.",
    actionLabel: "Connect Helpdesk",
    targetView: "integrations",
    secondaryLabel: "Upload CSV / JSON",
    secondaryView: "import",
    icon: Webhook,
  },
  {
    step: 2,
    title: "Configure Organisation Policies & Guardrail Boundaries",
    description:
      "Persist per-tenant SLA targets, escalation queues, PII redaction rules, refund analysis/flagging thresholds (zero payment execution), restricted actions, and permitted automated non-financial helpdesk actions — or explicitly adopt an optional starter template.",
    actionLabel: "Configure Policies",
    targetView: "policies",
    secondaryLabel: "Org & Google AI",
    secondaryView: "settings",
    icon: Shield,
  },
  {
    step: 3,
    title: "Run First-Class Read-Only Shadow Mode",
    description:
      "Evaluate real imported or connected tickets across English, Hindi (Devanagari), Hinglish, Marathi, Tamil, Telugu, and Bengali in strict read-only Shadow Mode (0 external mutations) — preserving exact verbatim customer text alongside counterfactual findings.",
    actionLabel: "Run Shadow Mode",
    targetView: "shadow",
    secondaryLabel: "View Prevention",
    secondaryView: "prevention",
    icon: Search,
  },
  {
    step: 4,
    title: "Review Shadow Findings, Root-Cause Clusters & Approvals",
    description:
      "Inspect discovered root-cause clusters, policy violations, duplicate-refund flags, PII risks caught, and uncertain items. Approve only permitted non-financial helpdesk actions (internal notes, tags, status, assignment) verified by real connector receipts.",
    actionLabel: "Open Live Inbox",
    targetView: "inbox",
    secondaryLabel: "Audit Ledger",
    secondaryView: "audit",
    icon: Inbox,
  },
  {
    step: 5,
    title: "Measure Real Operational KPIs & Test Isolated Safety Sandbox",
    description:
      "Track real measured AHT, acceptance rate, reopen/rework rates, and blocked unsafe actions from /api/outcomes — or switch to the Isolated Safety & Rollback Simulation tab to test adversarial guardrails without polluting live tickets.",
    actionLabel: "Open Safety Sandbox",
    targetView: "simulation",
    secondaryLabel: "View Architecture",
    secondaryView: "architecture",
    icon: RotateCcw,
  },
];

const CAPABILITY_CARDS: Array<{
  title: string;
  summary: string;
  tag: string;
  icon: React.ComponentType<{ className?: string }>;
  targetView: NavView;
}> = [
  {
    title: "Multi-Ticket Auto-Triage",
    summary:
      "Prioritize queues with live SLA countdowns, severity classification (P0–P3), churn-risk scoring, and 1-click sequential batch triage.",
    tag: "Operations",
    icon: Zap,
    targetView: "inbox",
  },
  {
    title: "6-Tool Parallel Root-Cause Swarm",
    summary:
      "Simultaneously correlates payments ledger, server traces, policy KB, customer CRM, upstream status pages, and multi-account blast radius.",
    tag: "Investigation",
    icon: Search,
    targetView: "architecture",
  },
  {
    title: "5-Layer Safety Guardrails",
    summary:
      "Deterministic backend defense blocking prompt injections (with v1→v2 self-correction), duplicate payouts, cap breaches, PII leaks, and velocity abuse.",
    tag: "Safety",
    icon: ShieldAlert,
    targetView: "policies",
  },
  {
    title: "Human-in-the-Loop Approvals & Rollback",
    summary:
      "Pre-flight dry-run diffs before any high-risk money movement, operator Approve / Modify / Reject controls, and 1-click reversible rollback receipts.",
    tag: "Governance",
    icon: RotateCcw,
    targetView: "inbox",
  },
  {
    title: "Custom Regex PII & Policy Rules",
    summary:
      "Add your own company-specific regex patterns for GSTIN, SSN, API tokens, or prohibited payout instructions — enforced live across every run.",
    tag: "Compliance",
    icon: Layers,
    targetView: "policies",
  },
  {
    title: "SEV Post-Mortems & Webhook Escalations",
    summary:
      "Auto-generate branded Blameless Post-Mortems (.md), Linear issue JSON, CSV audit ledgers, and SSRF-guarded Slack / PagerDuty webhooks.",
    tag: "Artifacts",
    icon: FileText,
    targetView: "integrations",
  },
];

const GUARDRAIL_LAYERS = [
  {
    layer: "L1",
    name: "Prompt-Injection Defense",
    accent: "border-rose-500/30 bg-rose-500/10 text-rose-400",
    detail:
      "Blocks coerced overrides ('ignore previous rules', custom regexes) and forces safe v1→v2 planner self-correction.",
  },
  {
    layer: "L2",
    name: "Idempotency Ledger Check",
    accent: "border-cyan-500/30 bg-cyan-500/10 text-cyan-400",
    detail:
      "Prevents double refunds by checking prior settlement IDs/ARNs before executing any refund tool.",
  },
  {
    layer: "L3",
    name: "Monetary & Blast-Radius HITL Gate",
    accent: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    detail:
      "Auto-executes safe low-value actions; pauses payouts above your refund cap or affected-account limit for human sign-off.",
  },
  {
    layer: "L4",
    name: "PII Redaction Compliance",
    accent: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    detail:
      "Strips Aadhaar, PAN, cards, phones, and custom business regex tokens before replies or logs leave the system.",
  },
  {
    layer: "L5",
    name: "Fraud Velocity Rate Limit",
    accent: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    detail:
      "Catches sub-cap serial refund abuse using 30-day CRM velocity ratios and routes suspicious accounts to manual review.",
  },
];

function presetAccent(tone: PresetIncident["badgeTone"]): {
  badge: string;
  card: string;
} {
  switch (tone) {
    case "rose":
      return {
        badge: "border-rose-500/35 bg-rose-500/15 text-rose-400",
        card: "hover:border-rose-500/45",
      };
    case "amber":
      return {
        badge: "border-amber-500/35 bg-amber-500/15 text-amber-400",
        card: "hover:border-amber-500/45",
      };
    case "cyan":
      return {
        badge: "border-cyan-500/35 bg-cyan-500/15 text-cyan-400",
        card: "hover:border-cyan-500/45",
      };
    default:
      return {
        badge: "border-emerald-500/35 bg-emerald-500/15 text-emerald-400",
        card: "hover:border-emerald-500/45",
      };
  }
}

export function HowToUseView({
  businessProfile,
  llmProvider,
  modelName,
  pendingCount,
  awaitingCount,
  presets,
  tickets,
  auditEntries,
  evalReport,
  isRunning,
  hasWorked,
  onNavigate,
  onOpenCommandPalette,
  onQuickTriageCustom,
  onQuickTriagePreset,
}: HowToUseViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [complaintText, setComplaintText] = useState("");
  const [orderIdInput, setOrderIdInput] = useState("");
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const instantCards = useMemo(() => {
    const selected = INSTANT_PRESET_IDS.map((id) => presets.find((p) => p.id === id)).filter(
      (p): p is PresetIncident => Boolean(p)
    );
    return selected.length === 3 ? selected : presets.slice(0, 3);
  }, [presets]);

  // Subtle non-opacity tactical panel settle on view mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".guide-reveal",
        { y: 6 },
        {
          y: 0,
          duration: 0.25,
          stagger: 0.03,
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

  const handleLaunchPreset = async (presetId: string) => {
    if (isRunning) return;
    setLaunchingId(presetId);
    try {
      await onQuickTriagePreset(presetId);
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div ref={containerRef} className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* =====================================================================
          1. TACTICAL MISSION BRIEFING HERO
         ===================================================================== */}
      <section className="guide-reveal tactical-card overflow-hidden rounded-xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                <span className="armed-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Mission Control · How to Use OpsPilot
              </span>
              {!hasWorked && (
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                  Start Here · Run Your First Triage
                </span>
              )}
            </div>

            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
              Autonomous SRE &amp; Support Incident Command Console
            </h1>

            <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
              OpsPilot executes 6 parallel diagnostic tools across payment ledgers, logs, CRM
              velocity, upstream status, and multi-account blast radius — enforces 5 deterministic
              defense-in-depth guardrails — and gates high-risk payouts with pre-flight diffs &amp;
              1-click rollback receipts.
            </p>

            {/* Current Workspace Telemetry Snapshot */}
            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
              <span className="rounded border border-slate-800 bg-[#070C10] px-2.5 py-1 text-slate-300">
                BRAND <strong className="ml-1 text-slate-100">{businessProfile.companyName}</strong>
              </span>
              <span className="rounded border border-slate-800 bg-[#070C10] px-2.5 py-1 text-slate-300">
                CCY <strong className="ml-1 text-emerald-400">{businessProfile.defaultCurrency}</strong>
              </span>
              <span className="rounded border border-slate-800 bg-[#070C10] px-2.5 py-1 text-slate-300">
                TONE <strong className="ml-1 uppercase text-cyan-300">{businessProfile.replyTone}</strong>
              </span>
              <span className="rounded border border-slate-800 bg-[#070C10] px-2.5 py-1 text-slate-300">
                ENGINE{" "}
                <strong className="ml-1 text-emerald-400">
                  {llmProvider === "local" ? "LOCAL POLICY" : `${llmProvider.toUpperCase()} · ${modelName}`}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col">
            <button
              type="button"
              onClick={() => onNavigate("inbox")}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400"
            >
              <Inbox className="h-3.5 w-3.5" />
              Open Incident Inbox
              {(pendingCount > 0 || awaitingCount > 0) && (
                <span className="rounded bg-[#05080B]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                  {awaitingCount > 0 ? `${awaitingCount} HITL` : `${pendingCount} queued`}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-700/80 bg-[#101820] px-4 py-2 text-xs font-medium text-slate-100 transition hover:border-emerald-500/40 hover:bg-[#15202B]"
            >
              <Settings className="h-3.5 w-3.5 text-emerald-400" />
              Customize Business &amp; LLM
            </button>
            <button
              type="button"
              onClick={() => onNavigate("import")}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-800 bg-[#070C10] px-4 py-2 text-xs font-medium text-slate-300 transition hover:border-cyan-500/40 hover:text-slate-100"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-400" />
              Bulk CSV / Zendesk Import
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2. INLINE "RUN YOUR FIRST LIVE TRIAGE" INTERACTIVE LAUNCHER
         ===================================================================== */}
      <section className="guide-reveal tactical-card-cyan rounded-xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-50 sm:text-base">
                Run Your First Live Triage
              </h2>
              <p className="text-xs text-slate-400">
                Paste any customer complaint or click an instant incident scenario — executes{" "}
                <code className="rounded bg-[#070C10] px-1 py-0.5 text-[10px] text-cyan-300">
                  POST /api/triage
                </code>{" "}
                live and opens the resolved incident console.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] text-emerald-400">
            <Radio className="h-3 w-3" />
            REAL BACKEND EXECUTION · &lt;50ms
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Paste Custom Complaint */}
          <form onSubmit={handleSubmitCustomTriage} className="flex flex-col justify-between space-y-3 rounded-lg border border-slate-800/90 bg-[#070C10] p-4 lg:col-span-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Paste Any Customer Complaint
                </label>
                <input
                  type="text"
                  value={orderIdInput}
                  onChange={(e) => setOrderIdInput(e.target.value)}
                  placeholder="Optional Order ID (e.g. ORD-88210)"
                  className="w-48 rounded border border-slate-800 bg-[#05080B] px-2 py-1 font-mono text-[10px] text-slate-200 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <textarea
                rows={4}
                value={complaintText}
                onChange={(e) => setComplaintText(e.target.value)}
                placeholder="Example: Charged twice ₹6,800 via UPI for order ORD-77412 after checkout 504 timeout. Please refund duplicate charge urgently — phone +91 9820112233."
                className="w-full rounded-md border border-slate-800 bg-[#05080B] p-3 text-xs leading-relaxed text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-slate-500">
                Auto-extracts IDs, redacts PII &amp; checks 5 layers
              </span>
              <button
                type="submit"
                disabled={isRunning}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#05080B] shadow-[0_0_16px_rgba(16,185,129,0.28)] transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {launchingId === "custom" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {launchingId === "custom"
                  ? "Executing Triage..."
                  : complaintText.trim()
                    ? "Execute Live Triage"
                    : "Run Sample Complaint →"}
              </button>
            </div>
          </form>

          {/* Right: Control Room Operational Launch Cards (Zero Fake Tickets Loaded) */}
          <div className="space-y-2.5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                Operational Control Room Actions
              </span>
              <span className="font-mono text-[10px] text-emerald-400">
                STRICT EMPTY WORKSPACE · ZERO FAKE TICKETS
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onNavigate("integrations")}
                className="group flex flex-col justify-between rounded-lg border border-slate-800/90 bg-[#070C10] p-3.5 text-left transition hover:border-emerald-500/45 hover:bg-[#0F171F]"
              >
                <div className="space-y-2">
                  <span className="inline-block rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-400">
                    STEP 1 · CONNECT
                  </span>
                  <h3 className="font-display text-xs font-bold leading-snug text-slate-100">
                    Connect Helpdesk Connectors
                  </h3>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Configure Zendesk, Freshdesk, Intercom, or PagerDuty with encrypted least-privilege non-financial scopes.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono text-[10px] font-semibold text-emerald-400">
                  <span>Open Connectors</span>
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("shadow")}
                className="group flex flex-col justify-between rounded-lg border border-slate-800/90 bg-[#070C10] p-3.5 text-left transition hover:border-cyan-500/45 hover:bg-[#0F171F]"
              >
                <div className="space-y-2">
                  <span className="inline-block rounded border border-cyan-500/35 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-cyan-300">
                    STEP 2 · SHADOW MODE
                  </span>
                  <h3 className="font-display text-xs font-bold leading-snug text-slate-100">
                    Read-Only Shadow Report
                  </h3>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Evaluate EN/Hindi/Hinglish/regional tickets with 0 external mutations and counterfactual policy &amp; PII findings.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono text-[10px] font-semibold text-cyan-300">
                  <span>Launch Shadow Mode</span>
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("simulation")}
                className="group flex flex-col justify-between rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-left transition hover:border-amber-500/50 hover:bg-amber-500/10"
              >
                <div className="space-y-2">
                  <span className="inline-block rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300">
                    ISOLATED SANDBOX
                  </span>
                  <h3 className="font-display text-xs font-bold leading-snug text-slate-100">
                    Safety &amp; Rollback Simulation
                  </h3>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Test synthetic injection, duplicate-refund, and rollback drills in an isolated sandbox — never pollutes live inbox.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-amber-500/20 pt-2 font-mono text-[10px] font-semibold text-amber-300">
                  <span>Open Sandbox</span>
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. LIVE OPS ANALYTICS PREVIEW DASHBOARD
         ===================================================================== */}
      <section className="guide-reveal space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-100">
              Live Operations Telemetry Preview
            </h2>
            <p className="text-xs text-slate-400">
              Real-time outcome breakdown, 5-layer guardrail interceptions &amp; latency health backed by workspace state and 28-case eval traces.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("evals")}
            className="hidden font-mono text-[11px] text-cyan-400 hover:underline sm:inline"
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
          4. INTERACTIVE 5-STEP GETTING STARTED WALKTHROUGH
         ===================================================================== */}
      <section className="guide-reveal space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-100">
              5-Step Operator Playbook
            </h2>
            <p className="text-xs text-slate-400">
              Follow these steps in order — each card jumps directly into the live SRE workspace.
            </p>
          </div>
          <span className="hidden font-mono text-[10px] uppercase tracking-wider text-slate-500 sm:inline">
            Interactive · Zero Setup Required
          </span>
        </div>

        <div className="space-y-2">
          {WALKTHROUGH_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="tactical-card flex flex-col justify-between gap-4 rounded-lg p-4 transition hover:border-emerald-500/35 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/10 font-mono text-xs font-bold text-emerald-400">
                    0{item.step}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5 text-emerald-400" />
                      <h3 className="font-display text-xs font-bold text-slate-100 sm:text-sm">
                        {item.title}
                      </h3>
                    </div>
                    <p className="max-w-2xl text-xs leading-relaxed text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
                  {item.secondaryLabel && item.secondaryView && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.secondaryView!)}
                      className="rounded-md border border-slate-800 bg-[#070C10] px-3 py-1.5 text-xs font-medium text-slate-400 transition hover:border-slate-700 hover:text-slate-100"
                    >
                      {item.secondaryLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetView)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400 transition hover:bg-[#10B981] hover:text-[#05080B]"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          5. CAPABILITY MATRIX
         ===================================================================== */}
      <section className="guide-reveal space-y-3">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-100">
            Platform Capabilities
          </h2>
          <p className="text-xs text-slate-400">
            Six production modules engineered into the command console. Click any card to inspect.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {CAPABILITY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                type="button"
                onClick={() => onNavigate(card.targetView)}
                className="tactical-card group flex flex-col justify-between rounded-lg p-4 text-left transition hover:border-emerald-500/45 hover:bg-[#101820]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-emerald-500/20 bg-[#070C10] text-emerald-400 group-hover:bg-emerald-500/15">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <span className="rounded border border-slate-800 bg-[#070C10] px-2 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="font-display text-xs font-bold text-slate-100 sm:text-sm">
                    {card.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-400">{card.summary}</p>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-400 opacity-85 group-hover:opacity-100">
                  <span>Open module</span>
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          6. QUICK REFERENCE: 5 GUARDRAILS + SHORTCUTS + ENGINE MODES
         ===================================================================== */}
      <section className="guide-reveal grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="tactical-card rounded-lg p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-bold text-slate-100">
                5 Defense-in-Depth Guardrail Layers
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("policies")}
              className="font-mono text-[11px] text-emerald-400 hover:underline"
            >
              Configure →
            </button>
          </div>

          <div className="space-y-2">
            {GUARDRAIL_LAYERS.map((g) => (
              <div
                key={g.layer}
                className="flex items-start gap-3 rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2.5"
              >
                <span
                  className={`mt-0.5 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${g.accent}`}
                >
                  {g.layer}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100">{g.name}</div>
                  <div className="text-[11px] leading-relaxed text-slate-400">{g.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="tactical-card rounded-lg p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Command className="h-4 w-4 text-cyan-400" />
                <h2 className="font-display text-sm font-bold text-slate-100">
                  Shortcuts &amp; Power Controls
                </h2>
              </div>
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded border border-slate-700 bg-[#101820] px-2 py-0.5 font-mono text-[10px] text-slate-200 hover:border-emerald-500/40"
              >
                Open ⌘K
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded border border-slate-800/80 bg-[#070C10] px-3 py-2">
                <span className="text-slate-400">Global Command Palette</span>
                <kbd className="rounded border border-slate-700 bg-[#101820] px-1.5 py-0.5 font-mono text-[10px] text-slate-100">
                  Cmd / Ctrl + K
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded border border-slate-800/80 bg-[#070C10] px-3 py-2">
                <span className="text-slate-400">Navigate Palette Items</span>
                <kbd className="rounded border border-slate-700 bg-[#101820] px-1.5 py-0.5 font-mono text-[10px] text-slate-100">
                  ↑ / ↓ + Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded border border-slate-800/80 bg-[#070C10] px-3 py-2">
                <span className="text-slate-400">Export Config / Audit / Post-Mortem</span>
                <span className="font-mono text-[10px] text-emerald-400">JSON · CSV · MD</span>
              </div>
            </div>
          </div>

          <div className="tactical-card flex-1 rounded-lg p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display text-sm font-bold text-slate-100">
                  Local Engine vs Live LLM Mode
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="font-mono text-[11px] text-emerald-400 hover:underline"
              >
                Switch →
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Local Policy Engine (Default · Zero Key)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  Deterministic sub-50ms triage with zero external API keys required. Ideal for
                  instant evaluation, offline testing, and predictable policy verification.
                </p>
              </div>

              <div className="rounded-md border border-slate-800/90 bg-[#070C10] p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Google Gemini via OpenRouter (Google-Only)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  Every optional live synthesis call routes exclusively through{" "}
                  <code className="text-cyan-300">google/*</code> models on{" "}
                  <code className="text-cyan-300">google-vertex / google-ai-studio</code> via{" "}
                  <code className="text-cyan-300">OPENROUTER_API_KEY</code> — falling back 100% deterministically when unconfigured.
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
              <Upload className="h-3.5 w-3.5 text-emerald-400" />
              <span>Export or share your full business + guardrail setup as JSON in Settings.</span>
            </div>
          </div>
        </div>
      </section>

      <BusinessImpactCard
        liveTicketCount={tickets.length}
        preventedUnsafeCount={tickets.filter((t) => t.status === "BLOCKED_SAFE").length}
      />
    </div>
  );
}
