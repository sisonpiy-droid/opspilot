# OpsPilot V3 — Bounded Agentic Loops (Loops A–G & OpsPilot V3 Loop)

**Date:** 2026-12-03  
**Runtime:** `src/lib/platform/controlPlane.ts`, `src/lib/agent/v3Handlers.ts`, `scripts/worker.mjs`

## 1. Durable Control Plane State Machine
Every workflow run persists its state, step DAG, dependency outputs, worker lease (`lease_owner`, `lease_expires_at`), and `checkpoint_step_index` in `agent_runs` and `agent_run_steps`.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: Worker acquires 60s lease
  running --> awaiting_approval: Final step gated (approvalRequired && !approvedBy)
  running --> paused: Operator Pause
  paused --> queued: Operator Resume
  awaiting_approval --> queued: Partner/Admin Approve
  awaiting_approval --> cancelled: Partner/Admin Reject
  running --> blocked: Missing upstream dep or POLICY_RESTRICTED_ACTION
  running --> failed: Handler missing/throws (retryCount < maxRetries)
  failed --> queued: Operator Retry
  failed --> dead_letter: retryCount >= maxRetries (2)
  dead_letter --> queued: Operator retry_dlq
  running --> completed: All steps complete or budget bound cleanly reached
  running --> cancelled: Operator Cancel
```

## 2. End-to-End OpsPilot V3 Operational Loop (`createOpsPilotLoopRun`)
Wired in `src/lib/agent/v3Handlers.ts` across 5 dependency-chained executable steps:
1. **`ops_1_ingest` (`ops.ingest_and_guardrail`):** Ingests batch or live workspace tickets, classifies language/script/intent across 8 languages, scans for EN + Indic prompt injections and PII while preserving `originalTextVerbatim`, and flags duplicate refund claims.
2. **`ops_2_cluster` (`ops.cluster_root_causes`):** Depends on `ops_1_ingest`. Classifies telemetry-priority root-cause signatures and links tickets into deduplicated org clusters.
3. **`ops_3_policy` (`ops.evaluate_policy`):** Depends on `ops_2_cluster`. Evaluates requested actions against the tenant's active `OrgPolicyDocument` (hard-blocking financial execution) and drafts honesty-guarded localized + English replies.
4. **`ops_4_execute` (`ops.execute_or_shadow`):** Depends on `ops_3_policy`.
   - **Shadow Loop (`ops_shadow_intelligence_loop`, `loopType: 'F_monitoring'`):** Records counterfactual output with `externalMutationsExecuted: 0` and writes episodic memory + evidence.
   - **Remediation Loop (`ops_safe_remediation_loop`, `loopType: 'D_execution'`):** Pauses at `awaiting_approval` when approval is required; after Partner/Admin approval, executes only permitted non-financial helpdesk actions on verified connectors (or logs honestly with `0` external mutations if unconnected).
5. **`ops_5_verify` (`ops.verify_recurrence`):** Depends on `ops_4_execute`. Verifies open vs. verified-resolved root-cause clusters, records procedural memory, and schedules follow-up recurrence verification.

## 3. Platform Loops A–G & Hard Termination Guards
Default budget (`DEFAULT_BUDGET` in `controlPlane.ts`): `maxIterations: 6` (clamped `1..12`), `maxElapsedMs: 60000` (clamped `1000..180000`), `maxToolCalls: 20` (clamped `1..40`), `MAX_CONCURRENT_RUNS_PER_ORG: 4`, `maxRetries: 2`, `DEFAULT_LEASE_MS: 60000`.

| Loop | Default Handler Sequence | Hard Bounds & Safety Guards | Human Approval Policy |
|---|---|---|---|
| **Loop A: `A_research`** | `core.retrieve_context` -> `core.external_research` -> `core.audit_evidence` -> `core.synthesize` | Bounded iterations/tool calls/elapsed time; SSRF-safe HTTP fetch | Optional (`approvalRequired: false` default) |
| **Loop B: `B_adversarial`** | `core.retrieve_context` -> `core.adversarial_challenge` -> `core.synthesize` | Challenges single-source or zero-evidence baselines | Recommended before policy changes |
| **Loop C: `C_decision`** | `core.retrieve_context` -> `core.adversarial_challenge` -> `core.policy_execute` | Blocks final commit if `!approvedBy`; `idempotencyKey` unique per org | **Default ON (`awaiting_approval`, Partner/Admin RBAC)** |
| **Loop D: `D_execution`** | `core.retrieve_context` -> `core.policy_execute` (or 5-step `ops_safe_remediation_loop`) | Hard ban on financial actions; `maxRetries = 2` -> `dead_letter` | **Default ON (`awaiting_approval`, Partner/Admin RBAC)** |
| **Loop E: `E_outcome_learning`** | `core.retrieve_context` -> `core.synthesize` + `/api/outcomes` | Separates `measured` / `user_reported` / `estimated` / `hypothetical`; never auto-mutates policy | Human reviews learning proposals |
| **Loop F: `F_monitoring`** | `core.retrieve_context` -> `core.external_research` -> `core.audit_evidence` + `monitor.ts` | Daily cron `0 6 * * *` (`vercel.json`); SHA-256 content hash + line diff materiality; honest `blocked_waf` status | Read-only monitoring; downstream writes gated |
| **Loop G: `G_self_eval`** | `core.retrieve_context` -> `core.audit_evidence` | Computes real `evidenceCoveragePct` (`0%` when 0 supporting evidence; never fabricated) | Surfaces unresolved unknowns explicitly |

## 4. Crash-Restart Durability & Lease Recovery
- Runs created with `queueOnly: true` or interrupted mid-run persist `checkpoint_step_index` and completed step outputs in `agent_run_steps`.
- If a worker crashes and its 60-second `lease_expires_at` passes, either `scripts/worker.mjs` (`--once` / `--poll=5000`) or `POST/GET /api/worker/tick` calls `claimAndExecutePendingRuns(workerId, 5)` to reclaim the run and resume strictly from the next `pending` step (verified by Test `2.3` across a full DB connection reset).
