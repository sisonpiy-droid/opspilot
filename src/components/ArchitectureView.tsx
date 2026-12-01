"use client";

import React from "react";
import { ShieldCheck, Cpu, GitBranch } from "lucide-react";

export function ArchitectureView() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            OpsPilot Self-Healing Agentic Loop & Safety Guardrail Architecture
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Standalone diagram artifact also exported at{" "}
            <code className="font-mono text-cyan-300">docs/architecture.html</code>
          </p>
        </div>
        <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-cyan-300">
          Zero-DB Serverless Ready
        </span>
      </div>

      {/* Inline Dark-Themed SVG Architecture Diagram */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#020617] p-4">
        <svg
          viewBox="0 0 1040 650"
          className="mx-auto block w-full min-w-[820px] font-mono"
          role="img"
          aria-label="OpsPilot System and Guardrail Loop Architecture"
        >
          <defs>
            <pattern id="arch-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" strokeWidth="0.6" />
            </pattern>
            <marker
              id="arrow-cyan"
              markerWidth="9"
              markerHeight="7"
              refX="8"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 9 3.5, 0 7" fill="#22d3ee" />
            </marker>
            <marker
              id="arrow-emerald"
              markerWidth="9"
              markerHeight="7"
              refX="8"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 9 3.5, 0 7" fill="#34d399" />
            </marker>
            <marker
              id="arrow-rose"
              markerWidth="9"
              markerHeight="7"
              refX="8"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 9 3.5, 0 7" fill="#fb7185" />
            </marker>
            <marker
              id="arrow-amber"
              markerWidth="9"
              markerHeight="7"
              refX="8"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 9 3.5, 0 7" fill="#fbbf24" />
            </marker>
            <marker
              id="arrow-violet"
              markerWidth="9"
              markerHeight="7"
              refX="8"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 9 3.5, 0 7" fill="#a78bfa" />
            </marker>
          </defs>

          {/* Grid Background */}
          <rect width="100%" height="100%" fill="url(#arch-grid)" />

          {/* Region Boundary: Next.js 15 Serverless Runtime */}
          <rect
            x="230"
            y="24"
            width="780"
            height="530"
            rx="12"
            fill="rgba(251, 191, 36, 0.03)"
            stroke="#fbbf24"
            strokeWidth="1"
            strokeDasharray="8,4"
          />
          <text x="246" y="44" fill="#fbbf24" fontSize="10" fontWeight="600">
            Next.js 15 App Router Serverless Runtime (POST /api/triage · POST /api/approve)
          </text>

          {/* Security Boundary around Guardrail Engine */}
          <rect
            x="490"
            y="218"
            width="245"
            height="195"
            rx="10"
            fill="rgba(136, 19, 55, 0.08)"
            stroke="#fb7185"
            strokeWidth="1.2"
            strokeDasharray="4,4"
          />
          <text x="502" y="234" fill="#fb7185" fontSize="9" fontWeight="600">
            Deterministic Safety Boundary
          </text>

          {/* ARROWS (drawn early behind component boxes) */}
          {/* UI -> Triage */}
          <line
            x1="190"
            y1="120"
            x2="262"
            y2="120"
            stroke="#22d3ee"
            strokeWidth="1.6"
            markerEnd="url(#arrow-cyan)"
          />
          <text x="226" y="112" fill="#94a3b8" fontSize="8" textAnchor="middle">
            Escalation
          </text>

          {/* Triage -> Investigation Tools */}
          <line
            x1="350"
            y1="158"
            x2="350"
            y2="232"
            stroke="#a78bfa"
            strokeWidth="1.6"
            markerEnd="url(#arrow-violet)"
          />
          <text x="394" y="198" fill="#94a3b8" fontSize="8" textAnchor="middle">
            4 Tool Calls
          </text>

          {/* Triage -> Planner */}
          <line
            x1="440"
            y1="120"
            x2="515"
            y2="120"
            stroke="#34d399"
            strokeWidth="1.6"
            markerEnd="url(#arrow-emerald)"
          />
          <text x="478" y="112" fill="#94a3b8" fontSize="8" textAnchor="middle">
            Evidence
          </text>

          {/* Dual-Mode LLM <-> Planner */}
          <line
            x1="785"
            y1="120"
            x2="708"
            y2="120"
            stroke="#fb923c"
            strokeWidth="1.4"
            strokeDasharray="4,3"
            markerEnd="url(#arrow-amber)"
          />
          <text x="746" y="112" fill="#fb923c" fontSize="8" textAnchor="middle">
            BYOK / Det.
          </text>

          {/* Planner -> Guardrail Loop */}
          <line
            x1="612"
            y1="158"
            x2="612"
            y2="248"
            stroke="#fb7185"
            strokeWidth="1.6"
            markerEnd="url(#arrow-rose)"
          />
          <text x="646" y="202" fill="#fb7185" fontSize="8" textAnchor="middle">
            Plan v1/v2
          </text>

          {/* Self-Correction Retry Loop: Guardrail -> Planner */}
          <path
            d="M 510 315 L 470 315 L 470 142 L 515 142"
            fill="none"
            stroke="#fb7185"
            strokeWidth="1.6"
            strokeDasharray="5,4"
            markerEnd="url(#arrow-rose)"
          />
          <text x="458" y="232" fill="#fb7185" fontSize="8" textAnchor="end">
            BLOCKED → RETRY
          </text>

          {/* Guardrail -> Auto-Executor (PASS) */}
          <line
            x1="715"
            y1="285"
            x2="788"
            y2="285"
            stroke="#34d399"
            strokeWidth="1.6"
            markerEnd="url(#arrow-emerald)"
          />
          <text x="752" y="277" fill="#34d399" fontSize="8" textAnchor="middle">
            PASS
          </text>

          {/* Guardrail -> HITL Gate (HITL_GATE) */}
          <path
            d="M 715 355 L 755 355 L 755 440 L 788 440"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.6"
            strokeDasharray="5,3"
            markerEnd="url(#arrow-amber)"
          />
          <text x="756" y="410" fill="#fbbf24" fontSize="8" textAnchor="middle">
            &gt; ₹5k
          </text>

          {/* HITL -> Mission Control Operator -> Approve */}
          <path
            d="M 885 480 L 885 524 L 110 524 L 110 164"
            fill="none"
            stroke="#22d3ee"
            strokeWidth="1.5"
            strokeDasharray="4,4"
            markerEnd="url(#arrow-cyan)"
          />
          <text x="495" y="516" fill="#22d3ee" fontSize="8" textAnchor="middle">
            Approve / Modify / Reject via POST /api/approve → Immutable Post-Mortem Closure
          </text>

          {/* Auto-Executor -> Post-Mortem */}
          <line
            x1="885"
            y1="322"
            x2="885"
            y2="398"
            stroke="#34d399"
            strokeWidth="1.4"
            markerEnd="url(#arrow-emerald)"
          />

          {/* COMPONENT BOXES (double-rect masking: opaque #0f172a then semi-transparent fill) */}
          {/* 1. Mission Control UI (Frontend) */}
          <rect x="30" y="80" width="160" height="80" rx="6" fill="#0f172a" />
          <rect
            x="30"
            y="80"
            width="160"
            height="80"
            rx="6"
            fill="rgba(8, 51, 68, 0.45)"
            stroke="#22d3ee"
            strokeWidth="1.5"
          />
          <text x="110" y="106" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            Mission Control UI
          </text>
          <text x="110" y="123" fill="#94a3b8" fontSize="9" textAnchor="middle">
            React 19 + Tailwind
          </text>
          <text x="110" y="139" fill="#22d3ee" fontSize="8" textAnchor="middle">
            Inspector · HITL · Evals
          </text>

          {/* 2. Triage & Investigation Agent (Backend) */}
          <rect x="264" y="82" width="176" height="76" rx="6" fill="#0f172a" />
          <rect
            x="264"
            y="82"
            width="176"
            height="76"
            rx="6"
            fill="rgba(6, 78, 59, 0.45)"
            stroke="#34d399"
            strokeWidth="1.5"
          />
          <text x="352" y="108" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            1. Triage Agent
          </text>
          <text x="352" y="124" fill="#94a3b8" fontSize="9" textAnchor="middle">
            Entity Parser + Tool Loop
          </text>
          <text x="352" y="140" fill="#34d399" fontSize="8" textAnchor="middle">
            src/lib/agent/engine.ts
          </text>

          {/* 3. Simulated Production Tools (Database/Data layer) */}
          <rect x="260" y="236" width="184" height="145" rx="6" fill="#0f172a" />
          <rect
            x="260"
            y="236"
            width="184"
            height="145"
            rx="6"
            fill="rgba(76, 29, 149, 0.42)"
            stroke="#a78bfa"
            strokeWidth="1.5"
          />
          <text x="352" y="260" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            Production Tool Suite
          </text>
          <text x="352" y="282" fill="#cbd5e1" fontSize="8.5" textAnchor="middle">
            • lookup_payments_ledger
          </text>
          <text x="352" y="300" fill="#cbd5e1" fontSize="8.5" textAnchor="middle">
            • query_server_logs
          </text>
          <text x="352" y="318" fill="#cbd5e1" fontSize="8.5" textAnchor="middle">
            • search_policy_kb
          </text>
          <text x="352" y="336" fill="#cbd5e1" fontSize="8.5" textAnchor="middle">
            • get_customer_profile
          </text>
          <text x="352" y="362" fill="#a78bfa" fontSize="8" textAnchor="middle">
            Structured JSON + Latency ms
          </text>

          {/* 4. Remediation Planner Agent (Backend) */}
          <rect x="518" y="82" width="188" height="76" rx="6" fill="#0f172a" />
          <rect
            x="518"
            y="82"
            width="188"
            height="76"
            rx="6"
            fill="rgba(6, 78, 59, 0.45)"
            stroke="#34d399"
            strokeWidth="1.5"
          />
          <text x="612" y="108" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            2. Remediation Planner
          </text>
          <text x="612" y="124" fill="#94a3b8" fontSize="9" textAnchor="middle">
            RCA + Ordered Action Plan
          </text>
          <text x="612" y="140" fill="#34d399" fontSize="8" textAnchor="middle">
            Supports Self-Correction v2
          </text>

          {/* 5. Dual-Mode LLM Bus (Message Bus / Orange) */}
          <rect x="788" y="82" width="194" height="76" rx="6" fill="#0f172a" />
          <rect
            x="788"
            y="82"
            width="194"
            height="76"
            rx="6"
            fill="rgba(251, 146, 60, 0.28)"
            stroke="#fb923c"
            strokeWidth="1.5"
          />
          <text x="885" y="108" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            Dual-Mode Synthesis
          </text>
          <text x="885" y="124" fill="#fed7aa" fontSize="9" textAnchor="middle">
            Gemini / OpenAI (BYOK)
          </text>
          <text x="885" y="140" fill="#fb923c" fontSize="8" textAnchor="middle">
            Default: Hybrid Deterministic
          </text>

          {/* 6. Policy & Safety Guardrails (Security / Rose) */}
          <rect x="510" y="250" width="205" height="145" rx="6" fill="#0f172a" />
          <rect
            x="510"
            y="250"
            width="205"
            height="145"
            rx="6"
            fill="rgba(136, 19, 55, 0.45)"
            stroke="#fb7185"
            strokeWidth="1.5"
          />
          <text x="612" y="274" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            3. Guardrail Loop
          </text>
          <text x="612" y="295" fill="#fecdd3" fontSize="8.5" textAnchor="middle">
            • Prompt-Injection Defense
          </text>
          <text x="612" y="313" fill="#fecdd3" fontSize="8.5" textAnchor="middle">
            • Ledger Idempotency Check
          </text>
          <text x="612" y="331" fill="#fecdd3" fontSize="8.5" textAnchor="middle">
            • Monetary HITL Gate (₹5k/$100)
          </text>
          <text x="612" y="349" fill="#fecdd3" fontSize="8.5" textAnchor="middle">
            • PII Redaction (Aadhaar/PAN)
          </text>
          <text x="612" y="376" fill="#fb7185" fontSize="8" textAnchor="middle">
            Deterministic Defense-in-Depth
          </text>

          {/* 7. Auto-Executor (Backend) */}
          <rect x="790" y="250" width="192" height="72" rx="6" fill="#0f172a" />
          <rect
            x="790"
            y="250"
            width="192"
            height="72"
            rx="6"
            fill="rgba(6, 78, 59, 0.45)"
            stroke="#34d399"
            strokeWidth="1.5"
          />
          <text x="886" y="275" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            4A. Safe Auto-Executor
          </text>
          <text x="886" y="292" fill="#94a3b8" fontSize="8.5" textAnchor="middle">
            Refund &lt;= Cap · Webhook
          </text>
          <text x="886" y="307" fill="#34d399" fontSize="8" textAnchor="middle">
            Linear · Fraud · Clean Reply
          </text>

          {/* 8. HITL Approval & Post-Mortem (Cloud / Amber) */}
          <rect x="790" y="400" width="192" height="80" rx="6" fill="#0f172a" />
          <rect
            x="790"
            y="400"
            width="192"
            height="80"
            rx="6"
            fill="rgba(120, 53, 15, 0.38)"
            stroke="#fbbf24"
            strokeWidth="1.5"
          />
          <text x="886" y="426" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">
            4B. HITL &amp; Post-Mortem
          </text>
          <text x="886" y="443" fill="#fde68a" fontSize="8.5" textAnchor="middle">
            AWAITING_APPROVAL Diff
          </text>
          <text x="886" y="460" fill="#fbbf24" fontSize="8" textAnchor="middle">
            Approve / Modify / Reject
          </text>

          {/* LEGEND (strictly below all boundaries — lowest boundary Y=554, legend starts at Y=582) */}
          <text x="36" y="592" fill="#ffffff" fontSize="10" fontWeight="700">
            LEGEND
          </text>

          <rect
            x="105"
            y="582"
            width="16"
            height="12"
            rx="2"
            fill="rgba(8, 51, 68, 0.45)"
            stroke="#22d3ee"
            strokeWidth="1.2"
          />
          <text x="128" y="592" fill="#94a3b8" fontSize="9">
            Frontend UI
          </text>

          <rect
            x="220"
            y="582"
            width="16"
            height="12"
            rx="2"
            fill="rgba(6, 78, 59, 0.45)"
            stroke="#34d399"
            strokeWidth="1.2"
          />
          <text x="243" y="592" fill="#94a3b8" fontSize="9">
            Agent / API
          </text>

          <rect
            x="340"
            y="582"
            width="16"
            height="12"
            rx="2"
            fill="rgba(76, 29, 149, 0.42)"
            stroke="#a78bfa"
            strokeWidth="1.2"
          />
          <text x="363" y="592" fill="#94a3b8" fontSize="9">
            Prod Tools
          </text>

          <rect
            x="455"
            y="582"
            width="16"
            height="12"
            rx="2"
            fill="rgba(136, 19, 55, 0.45)"
            stroke="#fb7185"
            strokeWidth="1.2"
          />
          <text x="478" y="592" fill="#94a3b8" fontSize="9">
            Safety Guardrails
          </text>

          <rect
            x="605"
            y="582"
            width="16"
            height="12"
            rx="2"
            fill="rgba(251, 146, 60, 0.28)"
            stroke="#fb923c"
            strokeWidth="1.2"
          />
          <text x="628" y="592" fill="#94a3b8" fontSize="9">
            LLM Synthesis
          </text>

          <rect
            x="740"
            y="582"
            width="16"
            height="12"
            rx="2"
            fill="rgba(120, 53, 15, 0.38)"
            stroke="#fbbf24"
            strokeWidth="1.2"
          />
          <text x="763" y="592" fill="#94a3b8" fontSize="9">
            HITL / Serverless
          </text>

          <line
            x1="890"
            y1="588"
            x2="914"
            y2="588"
            stroke="#fb7185"
            strokeWidth="1.5"
            strokeDasharray="4,3"
          />
          <text x="922" y="592" fill="#94a3b8" fontSize="9">
            Retry / Guardrail
          </text>
        </svg>
      </div>

      {/* 3 Architecture Pillars */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-rose-300">
            <ShieldCheck className="h-4 w-4" />
            Deterministic Defense-in-Depth
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Even in Live LLM Mode (Gemini or OpenAI), customer text is treated as untrusted data.
            Prompt-injection detection, ledger idempotency, monetary caps, and regex PII redaction
            run strictly in TypeScript code before any action executes.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-300">
            <GitBranch className="h-4 w-4" />
            Self-Correction Planner Retry
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            When Guardrail Loop v1 blocks a coerced ₹75,000 refund or a duplicate payout, it emits
            BLOCKED + RETRY events and forces the Planner to synthesize Plan v2 (fraud review or
            existing ARN receipt) and re-audit before execution.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-cyan-300">
            <Cpu className="h-4 w-4" />
            Zero-DB Vercel HITL State Machine
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Pauses high-risk payouts in <code className="font-mono text-amber-300">AWAITING_APPROVAL</code>{" "}
            with exact ledger diff preview. <code className="font-mono text-cyan-300">POST /api/approve</code>{" "}
            accepts session ID + snapshot fallback so Approve, Modify, and Reject work reliably on
            serverless deployments.
          </p>
        </div>
      </div>
    </div>
  );
}
