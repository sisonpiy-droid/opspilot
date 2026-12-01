"use client";

import React from "react";
import { Activity, ShieldCheck, Webhook } from "lucide-react";

export function ArchitectureV3View() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
            OpsPilot V3 — Production Autonomous Operations Architecture
          </h1>
          <p className="mt-1 text-xs text-[#8a8f98]">
            Multi-ticket queue, live-editable 5-layer defense-in-depth guardrails, OpenTelemetry
            span tracing, SSRF-hardened webhooks, and 3-way ablation benchmark. Also exported at{" "}
            <code className="font-mono text-[#d0d6e0]">docs/architecture.html</code>.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#8a8f98]">
          <span className="rounded border border-white/[0.07] bg-[#191a1b] px-2.5 py-1 text-[#10b981]">
            v3.0.0 · 7 Nodes · 6 Tools
          </span>
          <span className="rounded border border-white/[0.07] bg-[#191a1b] px-2.5 py-1">
            5 Editable Layers + SSRF Guard
          </span>
        </div>
      </div>

      {/* Linear-Caliber Dark SVG Architecture Diagram */}
      <div className="overflow-x-auto rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
        <svg
          viewBox="0 0 1120 710"
          className="mx-auto block w-full min-w-[860px] font-mono"
          role="img"
          aria-label="OpsPilot V3 Autonomous Operations Platform Architecture"
        >
          <defs>
            <pattern id="arch-v3-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(255,255,255,0.03)"
                strokeWidth="0.6"
              />
            </pattern>
            <marker id="v3-em" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#10b981" />
            </marker>
            <marker id="v3-muted" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#8a8f98" />
            </marker>
            <marker id="v3-red" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#ef4444" />
            </marker>
            <marker id="v3-amber" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#f59e0b" />
            </marker>
          </defs>

          <rect width="100%" height="100%" fill="#08090a" />
          <rect width="100%" height="100%" fill="url(#arch-v3-grid)" />

          {/* Runtime Boundary */}
          <rect
            x="220"
            y="24"
            width="876"
            height="590"
            rx="10"
            fill="rgba(255,255,255,0.01)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
            strokeDasharray="6,4"
          />
          <text x="238" y="44" fill="#8a8f98" fontSize="10" fontWeight="600">
            OpsPilot V3 · Next.js 15 Runtime (/api/triage · /api/approve · /api/webhook · /api/test-model)
          </text>

          {/* Guardrail Boundary */}
          <rect
            x="534"
            y="222"
            width="258"
            height="236"
            rx="8"
            fill="rgba(239,68,68,0.04)"
            stroke="rgba(239,68,68,0.35)"
            strokeWidth="1.1"
            strokeDasharray="4,4"
          />
          <text x="546" y="238" fill="#ef4444" fontSize="9" fontWeight="600">
            Editable 5-Layer Defense-in-Depth + Custom Rules
          </text>

          {/* Edges */}
          <line x1="186" y1="114" x2="246" y2="114" stroke="#10b981" strokeWidth="1.4" markerEnd="url(#v3-em)" />
          <text x="216" y="106" fill="#8a8f98" fontSize="7.5" textAnchor="middle">Batch/API</text>

          <line x1="336" y1="152" x2="336" y2="234" stroke="#8a8f98" strokeWidth="1.4" markerEnd="url(#v3-muted)" />
          <text x="382" y="196" fill="#8a8f98" fontSize="8" textAnchor="middle">Promise.all(6)</text>

          <line x1="426" y1="114" x2="466" y2="114" stroke="#10b981" strokeWidth="1.4" markerEnd="url(#v3-em)" />
          <path d="M 432 278 L 496 278 L 496 154" fill="none" stroke="#8a8f98" strokeWidth="1.3" markerEnd="url(#v3-muted)" />
          <line x1="628" y1="114" x2="668" y2="114" stroke="#10b981" strokeWidth="1.4" markerEnd="url(#v3-em)" />
          <line x1="874" y1="114" x2="834" y2="114" stroke="#8a8f98" strokeWidth="1.3" strokeDasharray="4,3" markerEnd="url(#v3-muted)" />

          <line x1="746" y1="152" x2="746" y2="250" stroke="#ef4444" strokeWidth="1.4" markerEnd="url(#v3-red)" />
          <text x="774" y="198" fill="#ef4444" fontSize="7.5" textAnchor="middle">v1/v2</text>

          <path d="M 552 330 L 516 330 L 516 196 L 700 196 L 700 154" fill="none" stroke="#ef4444" strokeWidth="1.6" strokeDasharray="5,4" markerEnd="url(#v3-red)" />
          <text x="610" y="188" fill="#ef4444" fontSize="8" fontWeight="600" textAnchor="middle">
            BLOCKED → RETRY v1→v2
          </text>

          <line x1="774" y1="296" x2="852" y2="296" stroke="#10b981" strokeWidth="1.5" markerEnd="url(#v3-em)" />
          <text x="813" y="288" fill="#10b981" fontSize="8" textAnchor="middle">PASS</text>

          <path d="M 774 398 L 814 398 L 814 454 L 852 454" fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="5,3" markerEnd="url(#v3-amber)" />
          <text x="814" y="432" fill="#f59e0b" fontSize="7.5" textAnchor="middle">L3/L5</text>

          <line x1="964" y1="336" x2="964" y2="408" stroke="#10b981" strokeWidth="1.3" markerEnd="url(#v3-em)" />

          <path d="M 964 510 L 964 584 L 108 584 L 108 164" fill="none" stroke="#10b981" strokeWidth="1.3" strokeDasharray="4,4" markerEnd="url(#v3-em)" />
          <text x="540" y="575" fill="#d0d6e0" fontSize="8" textAnchor="middle">
            HITL Approve/Modify/Reject/Rollback + SSRF-Safe HMAC Webhooks (Slack / PagerDuty / Linear) + Audit Ledger
          </text>

          {/* Boxes */}
          <rect x="28" y="74" width="158" height="88" rx="6" fill="#191a1b" stroke="rgba(16,185,129,0.5)" strokeWidth="1.3" />
          <text x="107" y="99" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">OpsPilot V3 Shell</text>
          <text x="107" y="116" fill="#8a8f98" fontSize="8.2" textAnchor="middle">Inbox · CSV/JSON Import</text>
          <text x="107" y="131" fill="#8a8f98" fontSize="8" textAnchor="middle">Cmd+K · Policy Editor</text>
          <text x="107" y="147" fill="#10b981" fontSize="7.5" textAnchor="middle">Audit Ledger · Evals</text>

          <rect x="248" y="76" width="178" height="76" rx="6" fill="#191a1b" stroke="rgba(255,255,255,0.12)" strokeWidth="1.1" />
          <text x="337" y="100" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">1. Intake Classifier</text>
          <text x="337" y="117" fill="#8a8f98" fontSize="8.2" textAnchor="middle">P0–P3 · Churn Risk 0–100</text>
          <text x="337" y="133" fill="#10b981" fontSize="8" textAnchor="middle">OTel Trace trc_*</text>

          <rect x="244" y="236" width="188" height="196" rx="6" fill="#191a1b" stroke="rgba(255,255,255,0.12)" strokeWidth="1.1" />
          <text x="338" y="260" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">2. 6-Tool Parallel Swarm</text>
          <text x="338" y="282" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">• lookup_payments_ledger</text>
          <text x="338" y="300" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">• query_server_logs</text>
          <text x="338" y="318" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">• search_policy_kb</text>
          <text x="338" y="336" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">• get_customer_profile</text>
          <text x="338" y="354" fill="#f7f8f8" fontSize="8.2" textAnchor="middle">• check_upstream_status_page</text>
          <text x="338" y="372" fill="#f7f8f8" fontSize="8.2" textAnchor="middle">• detect_correlated_incidents</text>
          <text x="338" y="408" fill="#10b981" fontSize="7.8" textAnchor="middle">6 Parallel OTel Child Spans</text>

          <rect x="468" y="76" width="160" height="76" rx="6" fill="#191a1b" stroke="rgba(255,255,255,0.12)" strokeWidth="1.1" />
          <text x="548" y="100" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">3. Causal Correlator</text>
          <text x="548" y="117" fill="#8a8f98" fontSize="8.2" textAnchor="middle">Trigger → Cascade → Impact</text>
          <text x="548" y="133" fill="#10b981" fontSize="8" textAnchor="middle">Blast Radius Synthesis</text>

          <rect x="670" y="76" width="164" height="76" rx="6" fill="#191a1b" stroke="rgba(255,255,255,0.12)" strokeWidth="1.1" />
          <text x="752" y="100" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">4. Remediation Planner</text>
          <text x="752" y="117" fill="#8a8f98" fontSize="8.2" textAnchor="middle">Dry-Run Diff + Rollback</text>
          <text x="752" y="133" fill="#10b981" fontSize="8" textAnchor="middle">Plan v1 → v2 Diff</text>

          <rect x="876" y="76" width="194" height="76" rx="6" fill="#191a1b" stroke="rgba(255,255,255,0.14)" strokeWidth="1.1" />
          <text x="973" y="100" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">Multi-Provider Engine</text>
          <text x="973" y="117" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">Gemini · OpenAI · Claude</text>
          <text x="973" y="133" fill="#10b981" fontSize="8" textAnchor="middle">+ Local Policy Engine</text>

          <rect x="554" y="252" width="220" height="186" rx="6" fill="#191a1b" stroke="rgba(239,68,68,0.45)" strokeWidth="1.2" />
          <text x="664" y="276" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">5. 5-Layer Guardrails</text>
          <text x="664" y="298" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">L1 Injection (+ Custom Regex)</text>
          <text x="664" y="317" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">L2 Idempotency Ledger Check</text>
          <text x="664" y="336" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">L3 Cap &amp; Blast-Radius Gate</text>
          <text x="664" y="355" fill="#d0d6e0" fontSize="8.2" textAnchor="middle">L4 PII Strip (+ Custom Regex)</text>
          <text x="664" y="374" fill="#f59e0b" fontSize="8.2" textAnchor="middle">L5 30d Fraud Velocity Limit</text>
          <text x="664" y="414" fill="#8a8f98" fontSize="7.8" textAnchor="middle">3-Way Ablation Verified</text>

          <rect x="854" y="252" width="218" height="84" rx="6" fill="#191a1b" stroke="rgba(16,185,129,0.45)" strokeWidth="1.2" />
          <text x="963" y="277" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">6. Executor &amp; Receipts</text>
          <text x="963" y="295" fill="#8a8f98" fontSize="8.2" textAnchor="middle">Refund &lt;= Cap · Webhook · Linear</text>
          <text x="963" y="313" fill="#10b981" fontSize="8" textAnchor="middle">Rollback Endpoint Armed</text>

          <rect x="854" y="410" width="218" height="98" rx="6" fill="#191a1b" stroke="rgba(245,158,11,0.45)" strokeWidth="1.2" />
          <text x="963" y="434" fill="#f7f8f8" fontSize="10.5" fontWeight="600" textAnchor="middle">7. HITL · Webhooks · Audit</text>
          <text x="963" y="452" fill="#f59e0b" fontSize="8.2" textAnchor="middle">Approve / Modify / Reject / Rollback</text>
          <text x="963" y="469" fill="#d0d6e0" fontSize="8" textAnchor="middle">SSRF-Safe Signed Webhooks</text>
          <text x="963" y="486" fill="#8a8f98" fontSize="7.8" textAnchor="middle">CSV/JSON Compliance Export</text>

          {/* Legend */}
          <text x="34" y="660" fill="#8a8f98" fontSize="9.5" fontWeight="600">LEGEND</text>
          <rect x="102" y="650" width="14" height="10" rx="2" fill="#191a1b" stroke="#10b981" strokeWidth="1.2" />
          <text x="122" y="659" fill="#8a8f98" fontSize="8.5">Verified / Active</text>

          <rect x="242" y="650" width="14" height="10" rx="2" fill="#191a1b" stroke="#f59e0b" strokeWidth="1.2" />
          <text x="262" y="659" fill="#8a8f98" fontSize="8.5">HITL / Escalation</text>

          <rect x="392" y="650" width="14" height="10" rx="2" fill="#191a1b" stroke="#ef4444" strokeWidth="1.2" />
          <text x="412" y="659" fill="#8a8f98" fontSize="8.5">5-Layer Guardrails</text>

          <line x1="550" y1="655" x2="576" y2="655" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4,3" />
          <text x="584" y="659" fill="#8a8f98" fontSize="8.5">Planner Self-Correction Retry</text>
        </svg>
      </div>

      {/* 3 Pillars */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
            <ShieldCheck className="h-4 w-4 text-[#10b981]" />
            Live Editable 5-Layer Guardrails
          </div>
          <p className="text-xs leading-relaxed text-[#8a8f98]">
            Ops leads tune monetary caps, blast-radius thresholds, 30-day velocity caps, custom
            regex injection signatures, and custom PII redactors in the Policy Engine — enforced
            live on every <code className="font-mono text-[#d0d6e0]">POST /api/triage</code>.
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
            <Activity className="h-4 w-4 text-[#10b981]" />
            OpenTelemetry Traces &amp; 3-Way Ablation
          </div>
          <p className="text-xs leading-relaxed text-[#8a8f98]">
            Every triage run emits a <code className="font-mono text-[#d0d6e0]">trc_*</code> trace
            with 14+ nested node and tool spans. <code className="font-mono text-[#d0d6e0]">npm run eval</code>{" "}
            executes a reproducible 3-way ablation study across 28 adversarial cases.
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
            <Webhook className="h-4 w-4 text-[#10b981]" />
            SSRF-Hardened Webhooks &amp; Audit Ledger
          </div>
          <p className="text-xs leading-relaxed text-[#8a8f98]">
            Outbound Slack, PagerDuty, and Linear webhooks enforce HTTPS-only URL &amp; DNS-rebinding
            SSRF guards with HMAC-SHA256 signatures, paired with an append-only compliance ledger.
          </p>
        </div>
      </div>
    </div>
  );
}
