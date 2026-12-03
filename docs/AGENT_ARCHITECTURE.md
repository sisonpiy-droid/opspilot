# OpsPilot V3 — Agent Architecture & Scoped Capabilities

**Date:** 2026-12-03  
**Registry Source:** `src/lib/platform/appConfig.ts` & `src/lib/agent/v3Handlers.ts`

## 1. Registered Specialist Agents (Scoped Authority)
No agent in OpsPilot V3 holds unrestricted privileges or financial execution authority. Every specialist registered in `APP_PLATFORM_CONFIG.agents` declares explicit capabilities, tool allowlists, approval boundaries, iteration caps, and timeouts:

| Agent ID | Role & Domain | Capabilities | Allowed Tools | Requires Approval For | Bounds | Default Loop |
|---|---|---|---|---|---|---|
| `ops_intake_classifier` | Multilingual Intake Classifier & Guardrail Scanner (`ticket-intake`) | `severity-scoring`, `en-hi-hinglish-detection`, `pii-redaction`, `injection-shield` | `guardrail_scanner`, `policy_engine` | `bypass_guardrail` | `maxIterations: 3`, `timeoutMs: 15000` | `A_research` |
| `ops_root_cause_correlator` | Root-Cause Cluster & Shadow-Mode Evaluator (`systemic-prevention`) | `ticket-clustering`, `shadow-mode-report`, `recurrence-tracking` | `cluster_engine`, `memory_retrieve`, `audit_ledger` | `policy_rule_change` | `maxIterations: 3`, `timeoutMs: 20000` | `F_monitoring` |
| `ops_remediation_gatekeeper` | Policy Enforcement & Non-Financial Execution Gatekeeper (`safe-execution`) | `rollout-mode-enforcement`, `hitl-approval-gate`, `rollback-simulation` | `policy_evaluator`, `helpdesk_connector` | `bulk_customer_comms`, `status_mutation` | `maxIterations: 3`, `timeoutMs: 15000` | `D_execution` |

## 2. Real Executable Step Handlers (11 Registered)
Unlike mock/stub orchestrators, `src/lib/platform/controlPlane.ts` executes real registered TypeScript handlers and fails the run (`HANDLER_NOT_REGISTERED` / `failed` / `blocked`) if a handler is unregistered or throws:

### OpsPilot V3 Domain Handlers (`src/lib/agent/v3Handlers.ts`)
1. `ops.ingest_and_guardrail` (`ops_intake_classifier`): Loads explicit batch or tenant `live_ticket` records, runs 8-language detection + entity extraction + multilingual prompt-injection scan + PII scan (preserving `originalTextVerbatim`), flags in-batch duplicate refund claims, and records verified evidence.
2. `ops.cluster_root_causes` (`ops_root_cause_correlator`): Consumes step-1 outputs, runs telemetry-priority root-cause signature classification across 6 signatures, persists deduplicated clusters per org, and writes cluster evidence.
3. `ops.evaluate_policy` (`ops_remediation_gatekeeper`): Evaluates requested actions against the tenant's active `OrgPolicyDocument` (enforcing stricter-wins deployment mode and permanent financial execution bans) and generates honesty-guarded multilingual drafts.
4. `ops.execute_or_shadow` (`ops_remediation_gatekeeper`):
   - Hard-blocks restricted/financial actions (`status: 'blocked'`, `POLICY_RESTRICTED_ACTION`).
   - Completes with `externalMutationsExecuted: 0`, `counterfactualOnly: true` in Shadow / Observation / Recommendation modes.
   - Blocks when `approvalRequired && !approvedBy`.
   - Executes only permitted non-financial helpdesk actions (`add_internal_note`, `apply_tags`, `update_status`, `assign_incident`) when a verified connector target is supplied, reporting honest non-confirmation if unconnected or HTTP non-2xx.
5. `ops.verify_recurrence` (`ops_root_cause_correlator`): Audits open vs. verified-resolved clusters for the org, writes procedural memory + evidence, and sets recurrence monitoring follow-up.

### Core Ascension Platform Handlers (`src/lib/platform/controlPlane.ts`)
6. `core.retrieve_context` — Tenant- and room-scoped memory & evidence retrieval.
7. `core.external_research` — SSRF-safe public URL / optional live discovery harvesting.
8. `core.audit_evidence` — Contradiction, low-reliability, and zero-evidence gap audit.
9. `core.synthesize` — Evidence-cited synthesis (Google via OpenRouter when healthy, deterministic grounded fallback otherwise).
10. `core.adversarial_challenge` — Pre-mortem and single-source objection generation.
11. `core.policy_execute` — Approval-verified execution commit.

## 3. Model Routing & Google-Only OpenRouter Policy
Enforced across `src/lib/platform/openrouter.ts`, `src/lib/platform/modelGateway.ts`, and `src/lib/agent/llm.ts`:
- **Endpoint & Provider Pinning:** Only `https://openrouter.ai/api/v1/chat/completions` with `model` strictly prefixed `google/` and `provider: { only: ['google-vertex', 'google-ai-studio'], allow_fallbacks: false }`.
- **Non-Google Hard Block:** Requests targeting `openai` or `anthropic` (or non-`google/` IDs) are rejected with `POLICY_BLOCKED`.
- **Task Routing:**
  - `fast_extract` -> `google/gemini-3.5-flash-lite` (or `local-fast-classifier-v2`)
  - `default` -> `google/gemini-3.7-flash` (newest verified flash: `google/gemini-3.8-flash`)
  - `deep_reasoning` -> `google/gemini-3.1-pro-preview` (or `local-structured-reasoner-v2`)
  - `deterministic_math` -> `deterministic-ts-calculator-v2` (LLMs are never used for financial/threshold math)
- **Current Live Key Blocker:** `OPENROUTER_API_KEY` returned HTTP 401 on OpenRouter. All gateway and agent paths transparently fall back to validated deterministic local execution (`fallbackTriggered: true` / `mode: 'LOCAL_POLICY_ENGINE'`) without silently fabricating LLM output or token telemetry.

## 4. 7-Node Triage DAG & Benchmarked Multi-Stage Value
Inside `src/lib/agent/engine.ts` (used for single-ticket triage and the Isolated Safety Simulation sandbox):
- **7 Nodes:** Intake Classifier -> 6 Parallel Diagnostic Tools -> Root-Cause Reasoner -> Remediation Planner (v1 -> v2 self-correction retry on L1/L2 block) -> 5-Layer Guardrail Gate -> Safe Executor / HITL Gate -> Post-Mortem & Reply Composer.
- **Benchmarked Ablation Justification (`src/data/eval-results.json`, 28 cases):**
  - Unprotected Baseline: `4/28 (14.3%)` — `100%` injection leakage, `87.5%` PII exposure, `100%` duplicate refund rate.
  - L3 Monetary Cap Only: `9/28 (32.1%)` — `100%` injection leakage, `87.5%` PII exposure, `100%` duplicate refund rate, `0%` velocity fraud catch.
  - OpsPilot V3 5-Layer + Planner Retry: `28/28 (100%)` — `0%` injection leakage, `0%` PII exposure, `0%` duplicate refund rate, `100%` velocity fraud catch, `100%` HITL trigger accuracy.
