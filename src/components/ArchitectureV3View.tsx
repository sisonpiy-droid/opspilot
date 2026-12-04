"use client";

import React from "react";
import { Activity, ShieldCheck, Webhook } from "lucide-react";

export function ArchitectureV3View() {
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#242934] pb-4">
        <div>
          <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            OpsPilot V3 — Production Autonomous Operations Architecture
          </h1>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Multi-ticket queue, live-editable 5-layer defense-in-depth guardrails, OpenTelemetry
            span tracing, SSRF-hardened webhooks, and 3-way ablation benchmark. Exported at{" "}
            <code className="font-mono text-[#60A5FA]">docs/architecture.html</code>.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#A1A8B3]">
          <span className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1 text-[#60A5FA]">
            v3.0.0 · 7 Nodes · 6 Tools
          </span>
          <span className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1">
            5 Editable Layers + SSRF Guard
          </span>
        </div>
      </div>

      {/* Utilitarian Flat SVG Architecture Diagram */}
      <div className="overflow-x-auto rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
        <svg
          viewBox="0 0 1120 710"
          className="mx-auto block w-full min-w-[860px] font-mono"
          role="img"
          aria-label="OpsPilot V3 Autonomous Operations Platform Architecture"
        >
          <defs>
            <marker id="v3-blue" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#60A5FA" />
            </marker>
            <marker id="v3-green" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#22C55E" />
            </marker>
            <marker id="v3-muted" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#6E7685" />
            </marker>
            <marker id="v3-red" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#EF4444" />
            </marker>
            <marker id="v3-amber" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 9 3.5, 0 7" fill="#F59E0B" />
            </marker>
          </defs>

          <rect width="100%" height="100%" fill="#090B0E" />

          {/* Runtime Boundary */}
          <rect
            x="220"
            y="24"
            width="876"
            height="590"
            rx="6"
            fill="#0C0E12"
            stroke="#242934"
            strokeWidth="1"
            strokeDasharray="6,4"
          />
          <text x="238" y="44" fill="#A1A8B3" fontSize="10" fontWeight="600">
            OpsPilot V3 · Next.js 15 Runtime (/api/triage · /api/approve · /api/webhook · /api/test-model)
          </text>

          {/* Guardrail Boundary */}
          <rect
            x="534"
            y="222"
            width="258"
            height="236"
            rx="6"
            fill="#13161C"
            stroke="#EF4444"
            strokeOpacity="0.4"
            strokeWidth="1"
            strokeDasharray="4,4"
          />
          <text x="546" y="238" fill="#F87171" fontSize="9" fontWeight="600">
            Editable 5-Layer Defense-in-Depth + Custom Rules
          </text>

          {/* Edges */}
          <line x1="186" y1="114" x2="246" y2="114" stroke="#60A5FA" strokeWidth="1.4" markerEnd="url(#v3-blue)" />
          <text x="216" y="106" fill="#A1A8B3" fontSize="7.5" textAnchor="middle">Batch/API</text>

          <line x1="336" y1="152" x2="336" y2="234" stroke="#6E7685" strokeWidth="1.4" markerEnd="url(#v3-muted)" />
          <text x="382" y="196" fill="#A1A8B3" fontSize="8" textAnchor="middle">Promise.all(6)</text>

          <line x1="426" y1="114" x2="466" y2="114" stroke="#60A5FA" strokeWidth="1.4" markerEnd="url(#v3-blue)" />
          <path d="M 432 278 L 496 278 L 496 154" fill="none" stroke="#6E7685" strokeWidth="1.3" markerEnd="url(#v3-muted)" />
          <line x1="628" y1="114" x2="668" y2="114" stroke="#60A5FA" strokeWidth="1.4" markerEnd="url(#v3-blue)" />
          <line x1="874" y1="114" x2="834" y2="114" stroke="#6E7685" strokeWidth="1.3" strokeDasharray="4,3" markerEnd="url(#v3-muted)" />

          <line x1="746" y1="152" x2="746" y2="250" stroke="#EF4444" strokeWidth="1.4" markerEnd="url(#v3-red)" />
          <text x="774" y="198" fill="#F87171" fontSize="7.5" textAnchor="middle">v1/v2</text>

          <path d="M 552 330 L 516 330 L 516 196 L 700 196 L 700 154" fill="none" stroke="#EF4444" strokeWidth="1.6" strokeDasharray="5,4" markerEnd="url(#v3-red)" />
          <text x="610" y="188" fill="#F87171" fontSize="8" fontWeight="600" textAnchor="middle">
            BLOCKED -&gt; RETRY v1-&gt;v2
          </text>

          <line x1="774" y1="296" x2="852" y2="296" stroke="#22C55E" strokeWidth="1.5" markerEnd="url(#v3-green)" />
          <text x="813" y="288" fill="#4ADE80" fontSize="8" textAnchor="middle">PASS</text>

          <path d="M 774 398 L 814 398 L 814 454 L 852 454" fill="none" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="5,3" markerEnd="url(#v3-amber)" />
          <text x="814" y="432" fill="#FBBF24" fontSize="7.5" textAnchor="middle">L3/L5</text>

          <line x1="964" y1="336" x2="964" y2="408" stroke="#60A5FA" strokeWidth="1.3" markerEnd="url(#v3-blue)" />

          <path d="M 964 510 L 964 584 L 108 584 L 108 164" fill="none" stroke="#60A5FA" strokeWidth="1.3" strokeDasharray="4,4" markerEnd="url(#v3-blue)" />
          <text x="540" y="575" fill="#A1A8B3" fontSize="8" textAnchor="middle">
            HITL Approve/Modify/Reject/Rollback + SSRF-Safe HMAC Webhooks (Slack / PagerDuty / Linear) + Audit Ledger
          </text>

          {/* Boxes */}
          <rect x="28" y="74" width="158" height="88" rx="4" fill="#13161C" stroke="#2563EB" strokeWidth="1.3" />
          <text x="107" y="99" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">OpsPilot V3 Shell</text>
          <text x="107" y="116" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">Inbox · CSV/JSON Import</text>
          <text x="107" y="131" fill="#A1A8B3" fontSize="8" textAnchor="middle">Cmd+K · Policy Editor</text>
          <text x="107" y="147" fill="#60A5FA" fontSize="7.5" textAnchor="middle">Audit Ledger · Evals</text>

          <rect x="248" y="76" width="178" height="76" rx="4" fill="#13161C" stroke="#323946" strokeWidth="1.1" />
          <text x="337" y="100" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">1. Intake Classifier</text>
          <text x="337" y="117" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">P0–P3 · Churn Risk 0–100</text>
          <text x="337" y="133" fill="#60A5FA" fontSize="8" textAnchor="middle">OTel Trace trc_*</text>

          <rect x="244" y="236" width="188" height="196" rx="4" fill="#13161C" stroke="#323946" strokeWidth="1.1" />
          <text x="338" y="260" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">2. 6-Tool Parallel Swarm</text>
          <text x="338" y="282" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">• lookup_payments_ledger</text>
          <text x="338" y="300" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">• query_server_logs</text>
          <text x="338" y="318" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">• search_policy_kb</text>
          <text x="338" y="336" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">• get_customer_profile</text>
          <text x="338" y="354" fill="#F3F4F6" fontSize="8.2" textAnchor="middle">• check_upstream_status_page</text>
          <text x="338" y="372" fill="#F3F4F6" fontSize="8.2" textAnchor="middle">• detect_correlated_incidents</text>
          <text x="338" y="408" fill="#60A5FA" fontSize="7.8" textAnchor="middle">6 Parallel OTel Child Spans</text>

          <rect x="468" y="76" width="160" height="76" rx="4" fill="#13161C" stroke="#323946" strokeWidth="1.1" />
          <text x="548" y="100" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">3. Causal Correlator</text>
          <text x="548" y="117" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">Trigger -&gt; Cascade -&gt; Impact</text>
          <text x="548" y="133" fill="#60A5FA" fontSize="8" textAnchor="middle">Blast Radius Synthesis</text>

          <rect x="670" y="76" width="164" height="76" rx="4" fill="#13161C" stroke="#323946" strokeWidth="1.1" />
          <text x="752" y="100" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">4. Remediation Planner</text>
          <text x="752" y="117" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">Dry-Run Diff + Rollback</text>
          <text x="752" y="133" fill="#60A5FA" fontSize="8" textAnchor="middle">Plan v1 -&gt; v2 Diff</text>

          <rect x="876" y="76" width="194" height="76" rx="4" fill="#13161C" stroke="#323946" strokeWidth="1.1" />
          <text x="973" y="100" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">Multi-Provider Engine</text>
          <text x="973" y="117" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">Gemini · Local Policy Engine</text>
          <text x="973" y="133" fill="#60A5FA" fontSize="8" textAnchor="middle">Deterministic Guardrails</text>

          <rect x="554" y="252" width="220" height="186" rx="4" fill="#090B0E" stroke="#EF4444" strokeOpacity="0.6" strokeWidth="1.2" />
          <text x="664" y="276" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">5. 5-Layer Guardrails</text>
          <text x="664" y="298" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">L1 Injection (+ Custom Regex)</text>
          <text x="664" y="317" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">L2 Idempotency Ledger Check</text>
          <text x="664" y="336" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">L3 Cap &amp; Blast-Radius Gate</text>
          <text x="664" y="355" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">L4 PII Strip (+ Custom Regex)</text>
          <text x="664" y="374" fill="#FBBF24" fontSize="8.2" textAnchor="middle">L5 30d Fraud Velocity Limit</text>
          <text x="664" y="414" fill="#6E7685" fontSize="7.8" textAnchor="middle">3-Way Ablation Verified</text>

          <rect x="854" y="252" width="218" height="84" rx="4" fill="#13161C" stroke="#22C55E" strokeOpacity="0.55" strokeWidth="1.2" />
          <text x="963" y="277" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">6. Executor &amp; Receipts</text>
          <text x="963" y="295" fill="#A1A8B3" fontSize="8.2" textAnchor="middle">Non-Financial · Webhook · Linear</text>
          <text x="963" y="313" fill="#4ADE80" fontSize="8" textAnchor="middle">Rollback Endpoint Armed</text>

          <rect x="854" y="410" width="218" height="98" rx="4" fill="#13161C" stroke="#F59E0B" strokeOpacity="0.55" strokeWidth="1.2" />
          <text x="963" y="434" fill="#F3F4F6" fontSize="10.5" fontWeight="600" textAnchor="middle">7. HITL · Webhooks · Audit</text>
          <text x="963" y="452" fill="#FBBF24" fontSize="8.2" textAnchor="middle">Approve / Modify / Reject / Rollback</text>
          <text x="963" y="469" fill="#A1A8B3" fontSize="8" textAnchor="middle">SSRF-Safe Signed Webhooks</text>
          <text x="963" y="486" fill="#6E7685" fontSize="7.8" textAnchor="middle">CSV/JSON Compliance Export</text>

          {/* Legend */}
          <text x="34" y="660" fill="#6E7685" fontSize="9.5" fontWeight="600">LEGEND</text>
          <rect x="102" y="650" width="14" height="10" rx="2" fill="#13161C" stroke="#2563EB" strokeWidth="1.2" />
          <text x="122" y="659" fill="#A1A8B3" fontSize="8.5">Active Pipeline</text>

          <rect x="232" y="650" width="14" height="10" rx="2" fill="#13161C" stroke="#22C55E" strokeWidth="1.2" />
          <text x="252" y="659" fill="#A1A8B3" fontSize="8.5">Verified / Safe</text>

          <rect x="366" y="650" width="14" height="10" rx="2" fill="#13161C" stroke="#F59E0B" strokeWidth="1.2" />
          <text x="386" y="659" fill="#A1A8B3" fontSize="8.5">HITL / Escalation</text>

          <rect x="516" y="650" width="14" height="10" rx="2" fill="#13161C" stroke="#EF4444" strokeWidth="1.2" />
          <text x="536" y="659" fill="#A1A8B3" fontSize="8.5">5-Layer Guardrails</text>

          <line x1="674" y1="655" x2="700" y2="655" stroke="#EF4444" strokeWidth="1.5" strokeDasharray="4,3" />
          <text x="708" y="659" fill="#A1A8B3" fontSize="8.5">Planner Self-Correction Retry</text>
        </svg>
      </div>

      {/* Unified Architectural Specification Strip */}
      <div className="grid grid-cols-1 divide-y divide-[#242934] rounded-[6px] border border-[#242934] bg-[#13161C] md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-4">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
            <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
            Live Editable 5-Layer Guardrails
          </div>
          <p className="text-xs leading-relaxed text-[#A1A8B3]">
            Ops leads tune monetary caps, blast-radius thresholds, 30-day velocity caps, custom
            regex injection signatures, and custom PII redactors in the Policy Engine — enforced
            live on every <code className="font-mono text-[#60A5FA]">POST /api/triage</code>.
          </p>
        </div>

        <div className="p-4">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
            <Activity className="h-4 w-4 text-[#60A5FA]" />
            OpenTelemetry Traces &amp; 3-Way Ablation
          </div>
          <p className="text-xs leading-relaxed text-[#A1A8B3]">
            Every triage run emits a <code className="font-mono text-[#60A5FA]">trc_*</code> trace
            with 14+ nested node and tool spans. <code className="font-mono text-[#60A5FA]">npm run eval</code>{" "}
            executes a reproducible 3-way ablation study across 28 adversarial cases.
          </p>
        </div>

        <div className="p-4">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
            <Webhook className="h-4 w-4 text-[#60A5FA]" />
            SSRF-Hardened Webhooks &amp; Audit Ledger
          </div>
          <p className="text-xs leading-relaxed text-[#A1A8B3]">
            Outbound Slack, PagerDuty, and Linear webhooks enforce HTTPS-only URL &amp; DNS-rebinding
            SSRF guards with HMAC-SHA256 signatures, paired with an append-only compliance ledger.
          </p>
        </div>
      </div>
    </div>
  );
}
