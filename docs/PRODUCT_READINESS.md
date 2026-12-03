# OpsPilot V3 — Product Readiness Assessment

**Date:** 2026-12-03  
**Release:** Project Ascension V3 (`opspilot` v3.0.0)  
**Overall Readiness Classification:** **ENGINEERING-VERIFIED FOR LOCAL & READ-ONLY SHADOW EVALUATION — NOT YET PRODUCTION-READY DUE TO 3 EXTERNAL INFRASTRUCTURE / CREDENTIAL BLOCKERS**

OpsPilot V3 explicitly does **not** claim multi-tenant production readiness while external blockers remain unprovisioned.

## 1. Readiness Gate Breakdown
| Gate | Status | Verified Evidence |
|---|---|---|
| TypeScript Compilation (`npx tsc --noEmit`) | **PASS** | EXIT 0 |
| Production Build (`npm run build`, Next.js 15.5.29) | **PASS** | EXIT 0, 27 routes compiled |
| Automated Regression, Security & V3 Acceptance (`npm test`) | **PASS** | **42/42 PASS** across all 4 suites |
| Deterministic Guardrail Ablation (`src/data/eval-results.json`) | **PASS** | **28/28 (100%)**, 0% injection/PII/duplicate leakage |
| Unseen Adversarial Evaluation (`src/data/ascension-eval-results.json`) | **PASS** | **12/12 (100%)**, 0% cross-tenant leakage |
| Strict Empty Workspace & Simulation Quarantine | **PASS** | Test `V3-1`, `V3-8`, `3.0` (`0` fake tickets/webhooks in live orgs) |
| Permanent Non-Financial Execution Boundary | **PASS** | `IMMUTABLE_RESTRICTED_ACTIONS`, `paymentExecutionPermitted: false`, Tests `V3-4`, `V3-5` |
| Durable PostgreSQL Production Database (`DATABASE_URL`) | **BLOCKED (External Infrastructure)** | Schema (`0002_ascension_v3_normalized.sql`), `pg.Pool`, and `ASCENSION_STRICT_DB=1` verified in code; no PostgreSQL instance provisioned yet |
| Live Google Gemini LLM Reasoning via OpenRouter | **BLOCKED (External Credential)** | Strict Google-only OpenRouter routing implemented; `OPENROUTER_API_KEY` returned HTTP 401; deterministic fallback works 100% locally |
| Live Helpdesk Two-Way Sync (Zendesk/Freshdesk/Intercom/PagerDuty) | **BLOCKED (External Customer Credentials)** | Connectors, AES-256-GCM vault, and HMAC webhook verification implemented & tested; all 4 providers honestly default to `unconnected` |
| Production Secrets & Enterprise SSO/SAML | **REQUIRED BEFORE PROD** | `AUTH_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `CRON_SECRET` must be set in prod; SSO/SAML not yet implemented |

## 2. What Can Be Safely Operated Today
- **Local / Single-Tenant Shadow Mode Pilot on Imported CSV/JSON Tickets:** Fully operational today using normalized local `node:sqlite`, 8-language deterministic triage, 5-layer guardrails, configurable per-org policies, systemic root-cause clustering, and strictly read-only counterfactual Shadow Mode reports (`externalMutationsExecuted: 0`).
- **Isolated Safety & Rollback Drills:** Safe to demonstrate guardrail blocking, HITL gating, and simulated rollback receipts inside the quarantined simulation sandbox without touching live tenant data.

## 3. Mandatory Checklist Before Multi-Tenant Production Launch
1. **Provision PostgreSQL 15+** and set `DATABASE_URL` + `ASCENSION_STRICT_DB=1`; run `npm run db:migrate` and verify `GET /api/health` returns `databaseStatus.engine === "postgresql"` and `durableProduction === true`.
2. **Set Production Cryptographic & Scheduler Secrets:** `AUTH_SECRET` (>= 32 chars), `CREDENTIAL_ENCRYPTION_KEY` (>= 32 chars), and `CRON_SECRET`.
3. **Replace / Fund `OPENROUTER_API_KEY`:** Verify live `google/gemini-3.7-flash` connectivity via `POST /api/test-model` (Google-only OpenRouter routing pinned to `google-vertex` / `google-ai-studio`).
4. **Configure Customer Helpdesk Credentials (Optional per Tenant):** Connect Zendesk, Freshdesk, Intercom, or PagerDuty via `/api/connectors` (Partner/Admin role), verify live status transitions from `unconnected` -> `connected`, configure inbound HMAC webhook secrets, and run initial rollout strictly in Shadow (`observation`) mode before enabling approved non-financial actions.
5. **Run Standalone Worker or Scheduled `/api/worker/tick`:** Ensure `scripts/worker.mjs --poll=5000` or scheduled authenticated `/api/worker/tick` runs for durable lease recovery alongside `vercel.json` cron (`/api/monitor/tick`).
6. **Confirm Permanent Financial Scope with Customer:** Payment/refund execution remains permanently disabled by design; financial actions must continue to execute in customer finance/payment systems after human review of OpsPilot flags.
