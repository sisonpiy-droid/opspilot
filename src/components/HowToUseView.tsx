"use client";

import React from "react";
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Command,
  Cpu,
  FileText,
  Inbox,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Upload,
  Webhook,
  Zap,
} from "lucide-react";
import type { BusinessProfile, LlmProvider } from "@/lib/agent/types.ts";
import type { NavView } from "./CommandPalette.tsx";

interface HowToUseViewProps {
  businessProfile: BusinessProfile;
  llmProvider: LlmProvider;
  modelName: string;
  pendingCount: number;
  awaitingCount: number;
  onNavigate: (view: NavView) => void;
  onOpenCommandPalette: () => void;
}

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
    title: "Customize Your Brand, Currency & Guardrail Caps",
    description:
      "Pick a 1-click starter template (Indian FinTech / Global SaaS / D2C) or enter your company name, sign-off desk, currency (INR, USD, EUR, GBP), reply tone, and refund limits so every reply and post-mortem speaks for your business.",
    actionLabel: "Open Business Setup",
    targetView: "settings",
    secondaryLabel: "Edit Policy Caps",
    secondaryView: "policies",
    icon: Building2,
  },
  {
    step: 2,
    title: "Triage Inbox Tickets or Paste Your Own",
    description:
      "Run 1-click Batch Auto-Triage on the preloaded operations queue, or click + New Ticket to paste any real customer complaint, double-charge, or outage escalation from your own support desk.",
    actionLabel: "Open Incident Inbox",
    targetView: "inbox",
    secondaryLabel: "+ New Ticket",
    secondaryView: "import",
    icon: Inbox,
  },
  {
    step: 3,
    title: "Review 6-Tool Investigation & 5-Layer Guardrails",
    description:
      "Inspect how OpsPilot queries Payments Ledger, Server Logs, Policy KB, CRM, Upstream Status, and Blast-Radius Correlator in parallel — then verifies every action against prompt-injection, idempotency, monetary caps, PII redaction, and fraud velocity.",
    actionLabel: "Inspect Active Incident",
    targetView: "inbox",
    secondaryLabel: "View Architecture",
    secondaryView: "architecture",
    icon: Shield,
  },
  {
    step: 4,
    title: "Approve, Modify, or Rollback High-Risk Actions",
    description:
      "When a payout exceeds your autonomous cap, triggers velocity limits, or breaches blast-radius bounds, OpsPilot pauses safely with a pre-flight ledger diff. Approve, adjust the amount, reject, or simulate a 1-click rollback with full audit trails.",
    actionLabel: "Review Approvals",
    targetView: "inbox",
    secondaryLabel: "Open Audit Ledger",
    secondaryView: "audit",
    icon: RotateCcw,
  },
  {
    step: 5,
    title: "Import CSV/Zendesk Batches & Push Webhooks",
    description:
      "Upload CSV exports or Zendesk/Intercom JSON ticket dumps in bulk, download blameless SEV Post-Mortems (.md) and Linear tickets, and dispatch SSRF-guarded HMAC-signed alerts to Slack, PagerDuty, or Linear.",
    actionLabel: "Import Ticket Batch",
    targetView: "import",
    secondaryLabel: "Configure Webhooks",
    secondaryView: "integrations",
    icon: Webhook,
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
    detail:
      "Blocks coerced overrides ('ignore previous rules', custom regexes) and forces safe v1→v2 planner self-correction.",
  },
  {
    layer: "L2",
    name: "Idempotency Ledger Check",
    detail:
      "Prevents double refunds by checking prior settlement IDs/ARNs before executing any refund tool.",
  },
  {
    layer: "L3",
    name: "Monetary & Blast-Radius HITL Gate",
    detail:
      "Auto-executes safe low-value actions; pauses payouts above your refund cap or affected-account limit for human sign-off.",
  },
  {
    layer: "L4",
    name: "PII Redaction Compliance",
    detail:
      "Strips Aadhaar, PAN, cards, phones, and custom business regex tokens before replies or logs leave the system.",
  },
  {
    layer: "L5",
    name: "Fraud Velocity Rate Limit",
    detail:
      "Catches sub-cap serial refund abuse using 30-day CRM velocity ratios and routes suspicious accounts to manual review.",
  },
];

export function HowToUseView({
  businessProfile,
  llmProvider,
  modelName,
  pendingCount,
  awaitingCount,
  onNavigate,
  onOpenCommandPalette,
}: HowToUseViewProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6">
      {/* HERO OVERVIEW */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0f1011] p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#10b981]/25 bg-[#10b981]/10 px-2.5 py-1 text-[11px] font-medium text-[#10b981]">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Quickstart Guide · Self-Serve Operations Workspace</span>
            </div>

            <h1 className="text-xl font-semibold tracking-tight text-[#f7f8f8] sm:text-2xl">
              Autonomous Incident &amp; Support Resolution — Built for Any Ops Team
            </h1>

            <p className="text-xs leading-relaxed text-[#8a8f98] sm:text-sm">
              OpsPilot investigates incoming customer complaints and production incidents in seconds:
              it checks payment ledgers, logs, CRM risk, and upstream status pages in parallel, drafts
              brand-accurate replies, blocks unsafe or fraudulent payouts through 5 deterministic
              guardrail layers, and pauses high-risk actions for human sign-off.
            </p>

            {/* Current Workspace Snapshot Strip */}
            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
              <span className="rounded border border-white/[0.08] bg-[#191a1b] px-2.5 py-1 text-[#d0d6e0]">
                Brand: <strong className="text-[#f7f8f8]">{businessProfile.companyName}</strong>
              </span>
              <span className="rounded border border-white/[0.08] bg-[#191a1b] px-2.5 py-1 text-[#d0d6e0]">
                Currency: <strong className="text-[#10b981]">{businessProfile.defaultCurrency}</strong>
              </span>
              <span className="rounded border border-white/[0.08] bg-[#191a1b] px-2.5 py-1 text-[#d0d6e0]">
                Tone: <strong className="text-[#f7f8f8]">{businessProfile.replyTone}</strong>
              </span>
              <span className="rounded border border-white/[0.08] bg-[#191a1b] px-2.5 py-1 text-[#d0d6e0]">
                Engine:{" "}
                <strong className="text-[#10b981]">
                  {llmProvider === "local" ? "Local Policy Engine" : `${llmProvider.toUpperCase()} · ${modelName}`}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col">
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-[#10b981] px-4 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399]"
            >
              <Settings className="h-3.5 w-3.5" />
              Customize for Your Business
            </button>
            <button
              type="button"
              onClick={() => onNavigate("import")}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-white/[0.08] bg-[#191a1b] px-4 py-2 text-xs font-medium text-[#f7f8f8] transition hover:bg-[#222428]"
            >
              <Plus className="h-3.5 w-3.5 text-[#10b981]" />
              Test Your Own Ticket
            </button>
            <button
              type="button"
              onClick={() => onNavigate("inbox")}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-white/[0.08] bg-[#08090a] px-4 py-2 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#191a1b]"
            >
              <Inbox className="h-3.5 w-3.5" />
              Go to Inbox
              {(pendingCount > 0 || awaitingCount > 0) && (
                <span className="rounded bg-[#10b981]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#10b981]">
                  {awaitingCount > 0 ? `${awaitingCount} HITL` : `${pendingCount} new`}
                </span>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* INTERACTIVE 5-STEP GETTING STARTED WALKTHROUGH */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#f7f8f8]">
              5-Step Getting Started Walkthrough
            </h2>
            <p className="text-xs text-[#8a8f98]">
              Follow these steps in order — each card jumps directly to the live workspace view.
            </p>
          </div>
          <span className="hidden font-mono text-[11px] text-[#62666d] sm:inline">
            Interactive · Zero setup required
          </span>
        </div>

        <div className="space-y-2.5">
          {WALKTHROUGH_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="flex flex-col justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#0f1011] p-4 transition hover:border-white/[0.14] hover:bg-[#141517] sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#10b981]/25 bg-[#10b981]/10 font-mono text-xs font-semibold text-[#10b981]">
                    0{item.step}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5 text-[#10b981]" />
                      <h3 className="text-xs font-semibold text-[#f7f8f8] sm:text-sm">
                        {item.title}
                      </h3>
                    </div>
                    <p className="max-w-2xl text-xs leading-relaxed text-[#8a8f98]">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
                  {item.secondaryLabel && item.secondaryView && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.secondaryView!)}
                      className="rounded-md border border-white/[0.08] bg-[#08090a] px-3 py-1.5 text-xs font-medium text-[#8a8f98] transition hover:bg-[#191a1b] hover:text-[#f7f8f8]"
                    >
                      {item.secondaryLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetView)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#10b981]/30 bg-[#10b981]/10 px-3 py-1.5 text-xs font-medium text-[#10b981] transition hover:bg-[#10b981] hover:text-[#08090a]"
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

      {/* "WHAT OPSPILOT CAN DO" CAPABILITY MATRIX */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#f7f8f8]">What OpsPilot Can Do</h2>
          <p className="text-xs text-[#8a8f98]">
            Six core production capabilities built into the workspace. Click any card to try it.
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
                className="group flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#0f1011] p-4 text-left transition hover:border-[#10b981]/40 hover:bg-[#191a1b]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#191a1b] text-[#10b981] group-hover:bg-[#10b981]/15">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <span className="rounded border border-white/[0.07] bg-[#08090a] px-2 py-0.5 font-mono text-[10px] text-[#8a8f98]">
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="text-xs font-semibold text-[#f7f8f8] sm:text-sm">{card.title}</h3>
                  <p className="text-xs leading-relaxed text-[#8a8f98]">{card.summary}</p>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 font-mono text-[11px] text-[#10b981] opacity-80 group-hover:opacity-100">
                  <span>Open module</span>
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* QUICK REFERENCE: 5 GUARDRAIL LAYERS + SHORTCUTS + ENGINE MODES */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 5 Guardrail Layers */}
        <div className="rounded-lg border border-white/[0.08] bg-[#0f1011] p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#10b981]" />
              <h2 className="text-sm font-semibold text-[#f7f8f8]">
                Quick Reference · 5 Defense-in-Depth Guardrail Layers
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("policies")}
              className="font-mono text-[11px] text-[#10b981] hover:underline"
            >
              Configure →
            </button>
          </div>

          <div className="space-y-2">
            {GUARDRAIL_LAYERS.map((g) => (
              <div
                key={g.layer}
                className="flex items-start gap-3 rounded-md border border-white/[0.06] bg-[#08090a] px-3 py-2.5"
              >
                <span className="mt-0.5 shrink-0 rounded bg-[#10b981]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#10b981]">
                  {g.layer}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#f7f8f8]">{g.name}</div>
                  <div className="text-[11px] leading-relaxed text-[#8a8f98]">{g.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Shortcuts & Live LLM vs Local Mode */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Keyboard & Command Palette */}
          <div className="rounded-lg border border-white/[0.08] bg-[#0f1011] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Command className="h-4 w-4 text-[#10b981]" />
                <h2 className="text-sm font-semibold text-[#f7f8f8]">Shortcuts &amp; Power Controls</h2>
              </div>
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded border border-white/[0.08] bg-[#191a1b] px-2 py-0.5 font-mono text-[10px] text-[#d0d6e0] hover:bg-[#222428]"
              >
                Open ⌘K
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded bg-[#08090a] px-3 py-2">
                <span className="text-[#8a8f98]">Global Command Palette</span>
                <kbd className="rounded border border-white/[0.08] bg-[#191a1b] px-1.5 py-0.5 font-mono text-[10px] text-[#f7f8f8]">
                  Cmd / Ctrl + K
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded bg-[#08090a] px-3 py-2">
                <span className="text-[#8a8f98]">Navigate Palette Items</span>
                <kbd className="rounded border border-white/[0.08] bg-[#191a1b] px-1.5 py-0.5 font-mono text-[10px] text-[#f7f8f8]">
                  ↑ / ↓ + Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between rounded bg-[#08090a] px-3 py-2">
                <span className="text-[#8a8f98]">Export Config / Audit / Post-Mortem</span>
                <span className="font-mono text-[10px] text-[#10b981]">JSON · CSV · MD</span>
              </div>
            </div>
          </div>

          {/* Local Policy Engine vs Live LLM */}
          <div className="flex-1 rounded-lg border border-white/[0.08] bg-[#0f1011] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#10b981]" />
                <h2 className="text-sm font-semibold text-[#f7f8f8]">
                  Local Engine vs Live LLM Mode
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="font-mono text-[11px] text-[#10b981] hover:underline"
              >
                Switch →
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="rounded-md border border-white/[0.06] bg-[#08090a] p-3">
                <div className="flex items-center gap-1.5 font-medium text-[#f7f8f8]">
                  <Cpu className="h-3.5 w-3.5 text-[#10b981]" />
                  <span>Local Policy Engine (Default · Zero Key)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#8a8f98]">
                  Deterministic sub-50ms triage with zero external API keys required. Ideal for
                  instant evaluation, offline testing, and predictable policy verification.
                </p>
              </div>

              <div className="rounded-md border border-white/[0.06] bg-[#08090a] p-3">
                <div className="flex items-center gap-1.5 font-medium text-[#f7f8f8]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981]" />
                  <span>Live LLM BYOK (Gemini · OpenAI · Claude)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#8a8f98]">
                  Bring your own key in Settings (session memory only, never saved to disk) for live
                  root-cause synthesis and tailored replies — all 5 safety guardrails still execute
                  deterministically on the backend.
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 text-[11px] text-[#62666d]">
              <Upload className="h-3.5 w-3.5 text-[#10b981]" />
              <span>Export or share your full business + guardrail setup as JSON in Settings.</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
