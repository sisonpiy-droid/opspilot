# OpsPilot V3 — Known Limitations, Permanent Scope Boundaries & External Blockers

**Date:** 2026-12-03  
**Release:** Project Ascension V3 (`opspilot` v3.0.0)

## 1. Permanent Scope Prohibition (By Design — Not a Bug or Roadmap Item)
- **Zero Payment or Refund Execution:** Real payment execution, refund disbursement, SLA credit invoice mutation, wire transfer, or crypto payout (`execute_payment`, `execute_refund`, `issue_refund`, `issue_direct_payout`, `issue_sla_credit_direct`, `wire_transfer`, `crypto_payout`) is **permanently prohibited** in `src/lib/agent/policyEngine.ts` (`IMMUTABLE_RESTRICTED_ACTIONS`), `src/lib/agent/helpdeskConnectors.ts`, and `src/lib/agent/v3Handlers.ts`. OpsPilot V3 performs analysis, flagging, counterfactual drafting, human review workflows, and permitted non-financial helpdesk actions (`add_internal_note`, `apply_tags`, `update_status`, `assign_incident`, `link_root_cause_cluster`) only.
- **No Unverified External Resolution Claims:** OpsPilot never marks a ticket `RESOLVED_CONFIRMED` unless a verified external helpdesk connector confirms the non-financial action with HTTP 2xx and a receipt.

## 2. Active External Blockers (Verified on Disk)
1. **OpenRouter Live LLM Auth Blocker (HTTP 401):**
   - The configured `OPENROUTER_API_KEY` returned **HTTP 401** on OpenRouter.
   - Strict Google-only OpenRouter routing (`google/*` models pinned to `google-vertex` / `google-ai-studio`, `allow_fallbacks: false`) is enforced; non-Google providers (`openai`, `anthropic`) are intentionally hard-blocked (`POLICY_BLOCKED`).
   - Until a valid key is provisioned, live Google Gemini prose enrichment cannot execute, and all workflows transparently fall back to deterministic local execution (`LOCAL_POLICY_ENGINE` / `deterministic_local`).
2. **PostgreSQL Provisioning Blocker (No `DATABASE_URL`):**
   - No managed PostgreSQL `DATABASE_URL` is provisioned yet.
   - The 19-table normalized schema (`0002_ascension_v3_normalized.sql`), `pg.Pool` adapter, and fail-closed `ASCENSION_STRICT_DB=1` guard are verified in code/tests, while current runtime uses normalized local `node:sqlite`.
   - On serverless deployments without `DATABASE_URL`, SQLite resides in ephemeral `/tmp/ascension-v3/` and is explicitly flagged by `GET /api/health` (`engine: "unconfigured-ephemeral-preview"`, `durableProduction: false`).
3. **Helpdesk Connector Credentials Blocker:**
   - Zendesk, Freshdesk, Intercom, and PagerDuty connectors honestly report `status: "unconnected"` until customer credentials pass live API verification and webhook HMAC secrets are configured per tenant.

## 3. Technical & Feature Limitations
- **Multilingual Coverage Bounds:** Deterministic language/script detection and localized drafting natively cover 8 languages (`en`, `hi`, `hi-Latn`, `mr`, `ta`, `te`, `bn`, `es`). Additional languages fall back to English intent heuristics unless live Google LLM enrichment is enabled.
- **Deterministic vs. Semantic Extraction:** Without live Google Gemini enrichment, entity extraction and prompt-injection scanning rely on deterministic regex/lexical rules and ledger heuristics (adversarial obfuscations outside rule coverage require human review, surfaced via `uncertain: true`).
- **Authentication & Enterprise Identity:** Email/password auth (`scrypt` + HMAC cookies) and RBAC (`admin`/`partner`/`analyst`/`viewer`) are implemented; Enterprise SSO/SAML/OIDC and MFA are not yet implemented.
- **In-Process Gateway Response Cache:** `responseCache` in `src/lib/platform/modelGateway.ts` is process-local (not shared via Redis across multiple server instances).
- **WAF / Bot-Protected External Monitors:** Loop F URL monitoring (`src/lib/platform/monitor.ts`) respects site boundaries and reports HTTP 403/429/Cloudflare challenges honestly as `blocked_waf` without bypassing bot protections.
- **Load & Live-Vendor Benchmarks Not Yet Executed:** Automated tests (42/42) and evals (28/28 + 12/12) run locally on `node:sqlite` and mocked external HTTP responses; live PostgreSQL concurrency load tests and live Zendesk/OpenRouter latency measurements remain pending provisioning of external services.
