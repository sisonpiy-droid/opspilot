# OpsPilot V3 — Comprehensive Current State Audit & Gap Classification

**Audit Date:** 2026-12-03  
**Repository:** `C:/Users/sison/Desktop/coding/opspilot` (`opspilot` v3.0.0)  
**Verification Method:** Direct source inspection, TypeScript check (`npx tsc --noEmit` EXIT 0), full automated test suite (`npm test` 42/42 PASS), production Next.js 15.5.29 build (`npm run build` EXIT 0, 27 routes), and inspection of persisted eval JSON artifacts.

## 1. Subsystem Verification Matrix
| Subsystem | Verified Implementation State | Verified Evidence on Disk | Classification |
|---|---|---|---|
| TypeScript & Production Build | Zero type errors; 27 App Router routes compiled (25 API routes + `/` + `/_not-found`, plus `/icon.svg`) | `npx tsc --noEmit` EXIT 0; `npm run build` EXIT 0; `.next/app-path-routes-manifest.json` | **Verified Working** |
| Automated Test Suite (4 Suites) | 42/42 tests passing across core guardrails, Ascension platform, V3 core architecture, and OpsPilot V3 acceptance | `test/opspilot.test.mjs` (18), `test/ascension-platform.test.mjs` (8), `test/ascension-v3-core.test.mjs` (8), `test/opspilot-v3.test.mjs` (8) | **Verified Working** |
| Normalized Relational DB Layer | 19 operational SQL tables + `ascension_schema_migrations`; replaces legacy JSONB blob; `pg.Pool` + local `node:sqlite` WAL + `ASCENSION_STRICT_DB=1` | `db/migrations/0002_ascension_v3_normalized.sql`, `src/lib/platform/db.ts`, `scripts/migrate.mjs`, Test `2.4` PASS | **Code Verified / External DB Provisioning Blocked** |
| Real Executable Control Plane & Worker | 11 registered handlers (6 `core.*` + 5 `ops.*`), dependency output chaining, 60s worker leases, step checkpoints, DLQ recovery, zero fake telemetry | `src/lib/platform/controlPlane.ts`, `src/lib/agent/v3Handlers.ts`, `scripts/worker.mjs`, `/api/worker/tick`, Tests `2.1–2.3`, `A3`, `V3-7` PASS | **Verified Working** |
| Multilingual Intelligence & Guardrails | 8 languages (EN/HI/Hinglish/MR/TA/TE/BN/ES), verbatim preservation, Indic + EN injection detection, 5-layer guardrails | `src/lib/agent/multilingual.ts`, `src/lib/agent/guardrails.ts`, Tests `#1–18`, `V3-2`, `V3-3` PASS; `eval-results.json` 28/28 | **Verified Working (Local Deterministic)** |
| Org Policy Engine & Non-Financial Scope | Per-tenant versioned `OrgPolicyDocument` in `domain_records`; immutable ban on financial execution; 3 opt-in starter templates | `src/lib/agent/policyEngine.ts`, `/api/policies`, Test `V3-4` PASS | **Verified Working** |
| First-Class Read-Only Shadow Mode | Strict counterfactual reports (`externalMutationsExecuted: 0`), cluster discovery, PII/injection/duplicate flags, persisted to `domain_records` + `evidence_ledger` | `src/lib/agent/shadowMode.ts`, `/api/shadow-mode`, Test `V3-6` PASS | **Verified Working** |
| Two-Way Helpdesk Connectors & Webhooks | Zendesk, Freshdesk, Intercom, PagerDuty connectors; AES-256-GCM encrypted creds; HMAC-SHA256 webhook verification + event-ID replay dedup; honest `unconnected` default | `src/lib/agent/helpdeskConnectors.ts`, `/api/connectors`, `/api/connectors/webhook/[provider]`, Test `V3-5` PASS | **Code Verified / External Credentials Blocked** |
| Google-Only OpenRouter LLM Gateway | Strict `google/*` model enforcement pinned to `google-vertex` / `google-ai-studio` (`allow_fallbacks: false`); OpenAI/Anthropic hard-blocked (`POLICY_BLOCKED`) | `src/lib/platform/openrouter.ts`, `src/lib/platform/modelGateway.ts`, `src/lib/agent/llm.ts`, Test `V3-8` PASS | **Code Verified / External API Auth Blocked (HTTP 401)** |
| Security, Auth, RBAC, SSRF & Empty Workspace | Anonymous guest is `viewer` with `[]` restricted rooms; brand-new orgs start at 0 fake tickets; DNS-rebinding SSRF guard; CSRF same-origin check | `src/lib/platform/auth.ts`, `src/lib/platform/crypto.ts`, `src/lib/platform/ssrf.ts`, Tests `2.6`, `3.0`, `A1`, `A2`, `V3-1` PASS | **Verified Working** |
| External Continuous Monitoring (Loop F) | Real HTTP snapshot diffing (`monitor_snapshots`), materiality scoring, honest `blocked_waf` status on 403/429/Cloudflare, daily `0 6 * * *` cron | `src/lib/platform/monitor.ts`, `/api/monitor/tick`, `vercel.json`, Test `2.5` PASS | **Verified Working** |

## 2. Honest Blocker Classification (Completed vs. External Blockers)

### Completed & Verified Locally Today
- All 25 server API routes, 12 workspace views, 11 executable control-plane step handlers, 19-table normalized SQL schema, 5-layer guardrails, 8-language multilingual triage, per-org policy engine, read-only shadow mode, isolated safety/rollback simulation sandbox, and 42/42 automated tests are implemented and verified on disk.

### External Blockers Preventing Full Production Claim Today
1. **External LLM Auth Blocker — OpenRouter HTTP 401:**
   - The environment `OPENROUTER_API_KEY` returned **HTTP 401** against OpenRouter.
   - Strict Google-only OpenRouter routing is enforced in code, and all deterministic triage, multilingual classification, guardrail enforcement, policy evaluation, shadow reporting, and control-plane execution operate 100% locally via transparent deterministic fallback. Live Google Gemini prose enrichment requires a valid funded `OPENROUTER_API_KEY`.
2. **External Infrastructure Blocker — Unprovisioned PostgreSQL `DATABASE_URL`:**
   - No managed PostgreSQL `DATABASE_URL` is currently provisioned in the environment.
   - Normalized local `node:sqlite` (`0002_ascension_v3_normalized`) runs for local dev/testing; `pg.Pool` integration and `ASCENSION_STRICT_DB=1` fail-closed behavior are verified in code and tests. Production multi-instance durability requires provisioning PostgreSQL and running `npm run db:migrate`.
3. **External Credential Blocker & Permanent Scope Prohibition — Helpdesk Connectors & Payments:**
   - **Helpdesk Credentials Required:** Zendesk, Freshdesk, Intercom, and PagerDuty connectors honestly report `status: "unconnected"` until real customer credentials pass live API verification.
   - **Permanent Scope Exclusion (Not a Temporary Blocker):** Real payment/refund execution is **permanently prohibited** by architectural invariant and organisation policy. OpsPilot V3 is strictly scoped to analysis, flagging, counterfactual drafting, human review, and permitted non-financial helpdesk operations.
