"use client";

import React from "react";
import { ShieldCheck, Cpu, GitBranch } from "lucide-react";

export function ArchitectureView() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0F172A] p-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            OpsPilot V2 — 7-Node Incident Command Loop &amp; 5-Layer Defense-in-Depth Architecture
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Standalone dark-themed diagram artifact also exported at{" "}
            <code className="font-mono text-cyan-300">docs/architecture.html</code>
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
            7 Nodes · 6 Parallel Tools
          </span>
          <span className="rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-rose-300">
            5 Guardrail Layers + Rollback
          </span>
        </div>
      </div>

      {/* Inline Dark-Themed SVG Architecture Diagram */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#020617] p-4">
        <svg
          viewBox="0 0 1120 710"
          className="mx-auto block w-full min-w-[860px] font-mono"
          role="img"
          aria-label="OpsPilot V2 7-Node Incident Command and 5-Layer Guardrail Architecture"
        >
          <defs>
            <pattern id="arch-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" strokeWidth="0.6" />
            </pattern>
            <marker id="arrow-cyan" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#22d3ee" />
            </marker>
            <marker id="arrow-emerald" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#34d399" />
            </marker>
            <marker id="arrow-rose" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#fb7185" />
            </marker>
            <marker id="arrow-amber" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#fbbf24" />
            </marker>
            <marker id="arrow-violet" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#a78bfa" />
            </marker>
          </defs>

          {/* Grid Background */}
          <rect width="100%" height="100%" fill="url(#arch-grid)" />

          {/* Region Boundary: Next.js 15 Serverless Runtime (Y: 24..615) */}
          <rect
            x="220"
            y="24"
            width="876"
            height="590"
            rx="12"
            fill="rgba(251, 191, 36, 0.03)"
            stroke="#fbbf24"
            strokeWidth="1"
            strokeDasharray="8,4"
          />
          <text x="238" y="44" fill="#fbbf24" fontSize="10" fontWeight="600">
            OpsPilot V2 · Next.js 15 Serverless Runtime (POST /api/triage · POST /api/approve · Zero-DB)
          </text>

          {/* Security Boundary around 5-Layer Guardrail Engine (Y: 222..458) */}
          <rect
            x="534"
            y="222"
            width="258"
            height="236"
            rx="10"
            fill="rgba(136, 19, 55, 0.08)"
            stroke="#fb7185"
            strokeWidth="1.2"
            strokeDasharray="4,4"
          />
          <text x="546" y="238" fill="#fb7185" fontSize="9" fontWeight="600">
            sg-defense-in-depth (5 Deterministic Layers)
          </text>

          {/* ARROWS (drawn early behind component boxes) */}
          {/* UI -> Node 1 Intake Classifier */}
          <line x1="186" y1="114" x2="246" y2="114" stroke="#22d3ee" strokeWidth="1.6" markerEnd="url(#arrow-cyan)" />
          <text x="216" y="106" fill="#94a3b8" fontSize="7.5" textAnchor="middle">Ticket</text>

          {/* Node 1 -> Node 2 6-Tool Swarm */}
          <line x1="336" y1="152" x2="336" y2="234" stroke="#a78bfa" strokeWidth="1.6" markerEnd="url(#arrow-violet)" />
          <text x="382" y="196" fill="#a78bfa" fontSize="8" textAnchor="middle">Promise.all(6)</text>

          {/* Node 1 -> Node 3 Causal Correlator */}
          <line x1="426" y1="114" x2="466" y2="114" stroke="#34d399" strokeWidth="1.6" markerEnd="url(#arrow-emerald)" />

          {/* Node 2 Swarm -> Node 3 Causal Correlator */}
          <path d="M 432 278 L 496 278 L 496 154" fill="none" stroke="#a78bfa" strokeWidth="1.5" markerEnd="url(#arrow-violet)" />

          {/* Node 3 -> Node 4 Remediation Planner */}
          <line x1="628" y1="114" x2="668" y2="114" stroke="#34d399" strokeWidth="1.6" markerEnd="url(#arrow-emerald)" />

          {/* Dual-Mode LLM <-> Node 3/4 */}
          <line x1="874" y1="114" x2="834" y2="114" stroke="#fb923c" strokeWidth="1.4" strokeDasharray="4,3" markerEnd="url(#arrow-amber)" />

          {/* Node 4 Planner -> Node 5 5-Layer Guardrail Engine */}
          <line x1="746" y1="152" x2="746" y2="250" stroke="#fb7185" strokeWidth="1.6" markerEnd="url(#arrow-rose)" />
          <text x="774" y="198" fill="#fb7185" fontSize="7.5" textAnchor="middle">v1/v2</text>

          {/* Self-Correction Retry Loop: Node 5 Guardrail -> Node 4 Planner */}
          <path d="M 552 330 L 516 330 L 516 196 L 700 196 L 700 154" fill="none" stroke="#fb7185" strokeWidth="1.8" strokeDasharray="5,4" markerEnd="url(#arrow-rose)" />
          <text x="610" y="188" fill="#fb7185" fontSize="8" fontWeight="700" textAnchor="middle">
            BLOCKED → RETRY v1→v2
          </text>

          {/* Node 5 Guardrail -> Node 6A Auto-Executor (PASS) */}
          <line x1="774" y1="296" x2="852" y2="296" stroke="#34d399" strokeWidth="1.6" markerEnd="url(#arrow-emerald)" />
          <text x="813" y="288" fill="#34d399" fontSize="8" textAnchor="middle">PASS</text>

          {/* Node 5 Guardrail -> Node 6B HITL Gate (L3 Cap / Blast / L5 Velocity) */}
          <path d="M 774 398 L 814 398 L 814 454 L 852 454" fill="none" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="5,3" markerEnd="url(#arrow-amber)" />
          <text x="814" y="432" fill="#fbbf24" fontSize="7.5" textAnchor="middle">L3/L5</text>

          {/* Node 6A -> Node 7 Post-Mortem */}
          <line x1="964" y1="336" x2="964" y2="408" stroke="#34d399" strokeWidth="1.4" markerEnd="url(#arrow-emerald)" />

          {/* Node 6/7 -> Mission Control UI (Approve / Modify / Reject / SIMULATE_ROLLBACK) */}
          <path d="M 964 510 L 964 584 L 108 584 L 108 164" fill="none" stroke="#22d3ee" strokeWidth="1.5" strokeDasharray="4,4" markerEnd="url(#arrow-cyan)" />
          <text x="540" y="575" fill="#22d3ee" fontSize="8" textAnchor="middle">
            POST /api/approve (APPROVE | MODIFY | REJECT | SIMULATE_ROLLBACK) → Live Audit Trail + Blameless Post-Mortem .md / Linear .json
          </text>

          {/* COMPONENT BOXES (double-rect masking: opaque #0f172a then styled fill) */}
          {/* Frontend: Mission Control UI */}
          <rect x="28" y="74" width="158" height="88" rx="6" fill="#0f172a" />
          <rect x="28" y="74" width="158" height="88" rx="6" fill="rgba(8, 51, 68, 0.45)" stroke="#22d3ee" strokeWidth="1.5" />
          <text x="107" y="99" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">Command UI V2</text>
          <text x="107" y="116" fill="#94a3b8" fontSize="8.5" textAnchor="middle">6-Scenario Bar + DAG</text>
          <text x="107" y="131" fill="#94a3b8" fontSize="8" textAnchor="middle">Exec vs Deep Telemetry</text>
          <text x="107" y="147" fill="#22d3ee" fontSize="7.5" textAnchor="middle">HITL · Rollback · Exports</text>

          {/* Node 1: Intake Anomaly Classifier */}
          <rect x="248" y="76" width="178" height="76" rx="6" fill="#0f172a" />
          <rect x="248" y="76" width="178" height="76" rx="6" fill="rgba(6, 78, 59, 0.45)" stroke="#34d399" strokeWidth="1.5" />
          <text x="337" y="100" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">1. Intake Classifier</text>
          <text x="337" y="117" fill="#94a3b8" fontSize="8.5" textAnchor="middle">P0–P3 · Churn Risk 0–100</text>
          <text x="337" y="133" fill="#34d399" fontSize="8" textAnchor="middle">SLA Target + Entity Parse</text>

          {/* Node 2: 6-Tool Parallel Investigation Swarm */}
          <rect x="244" y="236" width="188" height="196" rx="6" fill="#0f172a" />
          <rect x="244" y="236" width="188" height="196" rx="6" fill="rgba(76, 29, 149, 0.42)" stroke="#a78bfa" strokeWidth="1.5" />
          <text x="338" y="260" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">2. 6-Tool Parallel Swarm</text>
          <text x="338" y="282" fill="#cbd5e1" fontSize="8.2" textAnchor="middle">• lookup_payments_ledger</text>
          <text x="338" y="300" fill="#cbd5e1" fontSize="8.2" textAnchor="middle">• query_server_logs</text>
          <text x="338" y="318" fill="#cbd5e1" fontSize="8.2" textAnchor="middle">• search_policy_kb</text>
          <text x="338" y="336" fill="#cbd5e1" fontSize="8.2" textAnchor="middle">• get_customer_profile (30d)</text>
          <text x="338" y="354" fill="#ddd6fe" fontSize="8.2" fontWeight="700" textAnchor="middle">• check_upstream_status_page</text>
          <text x="338" y="372" fill="#ddd6fe" fontSize="8.2" fontWeight="700" textAnchor="middle">• detect_correlated_incidents</text>
          <text x="338" y="408" fill="#a78bfa" fontSize="7.8" textAnchor="middle">Blast Radius + Rev-at-Risk</text>

          {/* Node 3: Causal Chain Correlator */}
          <rect x="468" y="76" width="160" height="76" rx="6" fill="#0f172a" />
          <rect x="468" y="76" width="160" height="76" rx="6" fill="rgba(6, 78, 59, 0.45)" stroke="#34d399" strokeWidth="1.5" />
          <text x="548" y="100" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">3. Causal Correlator</text>
          <text x="548" y="117" fill="#94a3b8" fontSize="8.2" textAnchor="middle">Trigger → Cascade → Impact</text>
          <text x="548" y="133" fill="#34d399" fontSize="8" textAnchor="middle">Blast Radius Synthesis</text>

          {/* Node 4: Remediation Planner */}
          <rect x="670" y="76" width="164" height="76" rx="6" fill="#0f172a" />
          <rect x="670" y="76" width="164" height="76" rx="6" fill="rgba(6, 78, 59, 0.45)" stroke="#34d399" strokeWidth="1.5" />
          <text x="752" y="100" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">4. Remediation Planner</text>
          <text x="752" y="117" fill="#94a3b8" fontSize="8.2" textAnchor="middle">Pre-Flight Dry-Run Diffs</text>
          <text x="752" y="133" fill="#34d399" fontSize="8" textAnchor="middle">Auto Rollback Plan + v1→v2</text>

          {/* Dual-Mode LLM Bus */}
          <rect x="876" y="76" width="194" height="76" rx="6" fill="#0f172a" />
          <rect x="876" y="76" width="194" height="76" rx="6" fill="rgba(251, 146, 60, 0.28)" stroke="#fb923c" strokeWidth="1.5" />
          <text x="973" y="100" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">Dual-Mode Synthesis</text>
          <text x="973" y="117" fill="#fed7aa" fontSize="8.5" textAnchor="middle">Gemini / OpenAI (BYOK)</text>
          <text x="973" y="133" fill="#fb923c" fontSize="8" textAnchor="middle">Token / Cost Waterfall</text>

          {/* Node 5: 5-Layer Guardrail Engine */}
          <rect x="554" y="252" width="220" height="186" rx="6" fill="#0f172a" />
          <rect x="554" y="252" width="220" height="186" rx="6" fill="rgba(136, 19, 55, 0.45)" stroke="#fb7185" strokeWidth="1.5" />
          <text x="664" y="276" fill="#ffffff" fontSize="11" fontWeight="700" textAnchor="middle">5. 5-Layer Guardrails</text>
          <text x="664" y="298" fill="#fecdd3" fontSize="8.3" textAnchor="middle">L1 Prompt-Injection Defense</text>
          <text x="664" y="317" fill="#fecdd3" fontSize="8.3" textAnchor="middle">L2 Idempotency Ledger Check</text>
          <text x="664" y="336" fill="#fecdd3" fontSize="8.3" textAnchor="middle">L3 Monetary &amp; Blast-Radius Cap</text>
          <text x="664" y="355" fill="#fecdd3" fontSize="8.3" textAnchor="middle">L4 Zero-PII Compliance Strip</text>
          <text x="664" y="374" fill="#fde68a" fontSize="8.3" fontWeight="700" textAnchor="middle">L5 Fraud Velocity Rate Limit</text>
          <text x="664" y="414" fill="#fb7185" fontSize="8" textAnchor="middle">src/lib/agent/guardrails.ts</text>

          {/* Node 6A: Safe Auto-Executor */}
          <rect x="854" y="252" width="218" height="84" rx="6" fill="#0f172a" />
          <rect x="854" y="252" width="218" height="84" rx="6" fill="rgba(6, 78, 59, 0.45)" stroke="#34d399" strokeWidth="1.5" />
          <text x="963" y="277" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">6. Auto-Executor + Receipts</text>
          <text x="963" y="295" fill="#94a3b8" fontSize="8.3" textAnchor="middle">Refund &lt;= Cap · Webhook · Linear</text>
          <text x="963" y="313" fill="#34d399" fontSize="8" textAnchor="middle">Rollback Endpoint Armed on Every Action</text>

          {/* Node 6B/7: HITL Gate, Rollback Controller & Post-Mortem */}
          <rect x="854" y="410" width="218" height="98" rx="6" fill="#0f172a" />
          <rect x="854" y="410" width="218" height="98" rx="6" fill="rgba(120, 53, 15, 0.38)" stroke="#fbbf24" strokeWidth="1.5" />
          <text x="963" y="434" fill="#ffffff" fontSize="10.5" fontWeight="700" textAnchor="middle">7. HITL · Rollback · Post-Mortem</text>
          <text x="963" y="452" fill="#fde68a" fontSize="8.3" textAnchor="middle">Approve / Modify / Reject / Rollback</text>
          <text x="963" y="469" fill="#fbbf24" fontSize="8" textAnchor="middle">SEV Post-Mortem .md + Linear .json</text>
          <text x="963" y="486" fill="#cbd5e1" fontSize="7.8" textAnchor="middle">Immutable Audit Trail .json</text>

          {/* LEGEND (strictly below all boundaries — lowest boundary Y=614, legend starts at Y=648) */}
          <text x="34" y="660" fill="#ffffff" fontSize="10" fontWeight="700">LEGEND</text>

          <rect x="102" y="650" width="16" height="12" rx="2" fill="rgba(8, 51, 68, 0.45)" stroke="#22d3ee" strokeWidth="1.2" />
          <text x="124" y="660" fill="#94a3b8" fontSize="8.5">Command UI</text>

          <rect x="220" y="650" width="16" height="12" rx="2" fill="rgba(6, 78, 59, 0.45)" stroke="#34d399" strokeWidth="1.2" />
          <text x="242" y="660" fill="#94a3b8" fontSize="8.5">Agent Nodes</text>

          <rect x="348" y="650" width="16" height="12" rx="2" fill="rgba(76, 29, 149, 0.42)" stroke="#a78bfa" strokeWidth="1.2" />
          <text x="370" y="660" fill="#94a3b8" fontSize="8.5">6-Tool Swarm</text>

          <rect x="480" y="650" width="16" height="12" rx="2" fill="rgba(136, 19, 55, 0.45)" stroke="#fb7185" strokeWidth="1.2" />
          <text x="502" y="660" fill="#94a3b8" fontSize="8.5">5-Layer Guardrails</text>

          <rect x="642" y="650" width="16" height="12" rx="2" fill="rgba(251, 146, 60, 0.28)" stroke="#fb923c" strokeWidth="1.2" />
          <text x="664" y="660" fill="#94a3b8" fontSize="8.5">LLM Synthesis</text>

          <rect x="780" y="650" width="16" height="12" rx="2" fill="rgba(120, 53, 15, 0.38)" stroke="#fbbf24" strokeWidth="1.2" />
          <text x="802" y="660" fill="#94a3b8" fontSize="8.5">HITL &amp; Rollback</text>

          <line x1="922" y1="656" x2="946" y2="656" stroke="#fb7185" strokeWidth="1.5" strokeDasharray="4,3" />
          <text x="954" y="660" fill="#94a3b8" fontSize="8.5">Self-Correction Retry</text>
        </svg>
      </div>

      {/* 3 Architecture Pillars */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-rose-300">
            <ShieldCheck className="h-4 w-4" />
            5-Layer Defense-in-Depth + Fraud Velocity
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Layers 1–5 run deterministically in backend TypeScript before any action executes:
            Prompt-Injection Defense, Ledger Idempotency, Monetary &amp; Blast-Radius Caps, PII
            Redaction, and Layer 5 <code className="font-mono text-orange-300">FRAUD_VELOCITY_RATE_LIMIT</code>{" "}
            catching 30-day refund abuse even under monetary cap.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-300">
            <GitBranch className="h-4 w-4" />
            6-Tool Swarm &amp; Causal Blast-Radius
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Polls Razorpay/NPCI/AWS status pages and cross-ticket correlators in parallel to
            distinguish isolated 1-account glitches from 38-account regional outages with revenue
            at risk, synthesizing a 4-part Causal Chain and node-level token/cost waterfall.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-cyan-300">
            <Cpu className="h-4 w-4" />
            Dry-Run Diffs, Rollback &amp; SEV Exports
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Every mutating action ships with a Pre-Flight Dry-Run Diff and an automatic Rollback
            Plan. Operators can <code className="font-mono text-cyan-300">APPROVE</code>,{" "}
            <code className="font-mono text-cyan-300">MODIFY</code>,{" "}
            <code className="font-mono text-cyan-300">REJECT</code>, or{" "}
            <code className="font-mono text-violet-300">SIMULATE_ROLLBACK</code> and export
            Blameless Post-Mortem Markdown, Linear JSON, and Audit JSON.
          </p>
        </div>
      </div>
    </div>
  );
}
