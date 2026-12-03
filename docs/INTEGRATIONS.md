# OpsPilot V3 — Integrations, Connectors & External Credentials Matrix

**Date:** 2026-12-03  
**Connector Modules:** `src/lib/agent/helpdeskConnectors.ts`, `src/lib/platform/integrations.ts`, `src/lib/agent/webhook.ts`, `src/lib/platform/openrouter.ts`

## 1. Two-Way Least-Privilege Helpdesk & Incident Connectors (`/api/connectors`)
OpsPilot V3 implements 4 dedicated helpdesk/incident connectors backed by encrypted credential storage (`integrations` table, AES-256-GCM) and inbound signed webhooks (`/api/connectors/webhook/[provider]`):

| Provider | Required Credentials | Inbound Webhook Path & Signature Headers | Permitted Operations (Non-Financial Only) | Permanently Prohibited Operations | Default / Current Status |
|---|---|---|---|---|---|
| **Zendesk Support** (`zendesk`) | `subdomain`, `email`, `apiToken` (+ optional `webhookSecret`) | `POST /api/connectors/webhook/zendesk` (`x-zendesk-webhook-signature` / `x-opspilot-signature`) | `ingest_tickets`, `add_internal_note`, `apply_tags`, `update_status`, `assign_incident` | `execute_payment`, `execute_refund`, `issue_direct_payout`, `delete_ticket` | **`unconnected`** (honest default until live credentials pass verification) |
| **Freshdesk** (`freshdesk`) | `domain`, `apiKey` (+ optional `webhookSecret`) | `POST /api/connectors/webhook/freshdesk` (`x-opspilot-signature` / `x-hub-signature-256`) | Same 5 non-financial operations | Same 4 prohibited operations | **`unconnected`** |
| **Intercom** (`intercom`) | `accessToken`, `adminId` (+ optional `webhookSecret`) | `POST /api/connectors/webhook/intercom` (`x-hub-signature-256` / `x-opspilot-signature`) | Same 5 non-financial operations | Same 4 prohibited operations | **`unconnected`** |
| **PagerDuty** (`pagerduty`) | `apiKey`, `fromEmail` (+ optional `webhookSecret`) | `POST /api/connectors/webhook/pagerduty` (`x-pagerduty-signature` / `x-opspilot-signature`) | Same 5 non-financial operations | Same 4 prohibited operations | **`unconnected`** |

### Verified Connector Safety & Honesty Guarantees (`Test V3-5`)
1. **Honest Unconnected State:** Connectors NEVER display a synthetic connected/green state until live API authentication succeeds. Attempting an action while unconnected returns `{ ok: false, confirmed: false, ticketMarkedResolved: false, status: "unconnected" }`.
2. **Permanent Payment/Refund Prohibition:** Any attempt to call `execute_payment`, `execute_refund`, `issue_refund`, or financial variants returns `status: "blocked_policy"` (`ACTION_RESTRICTED`), even with `hasHumanApproval: true`.
3. **External Confirmation Honesty:** Tickets are NEVER marked `RESOLVED_CONFIRMED` unless the upstream helpdesk API confirms execution with HTTP 2xx and a receipt.
4. **Inbound Webhook Security:** Rejects missing/invalid HMAC-SHA256 signatures with HTTP `401`, verifies timing-safely, preserves `originalTextVerbatim`, and deduplicates replayed event IDs via `webhook_deliveries` (`UNIQUE (org_id, provider, event_id)`).

## 2. LLM Gateway Integration (Google-Only OpenRouter)
- **Route:** `POST https://openrouter.ai/api/v1/chat/completions` (`src/lib/platform/openrouter.ts`, `src/lib/platform/modelGateway.ts`, `src/lib/agent/llm.ts`).
- **Strict Routing Policy:** Only `google/*` model IDs (`google/gemini-3.7-flash` default, `google/gemini-3.5-flash-lite` fast, `google/gemini-3.1-pro-preview` reasoning, `google/gemini-3.8-flash` newest flash, `google/gemma-4-31b-it:free` free test), pinned strictly to `provider: { only: ['google-vertex', 'google-ai-studio'], allow_fallbacks: false }`. Non-Google providers (`openai`, `anthropic`) are rejected with `POLICY_BLOCKED`.
- **Current Blocker:** `OPENROUTER_API_KEY` returned **HTTP 401** against OpenRouter. Deterministic local reasoning, multilingual analysis, guardrails, shadow reports, and policy evaluation execute 100% locally with explicit fallback disclosure.

## 3. Built-In Platform Integrations & Data Flows
- **General Encrypted Integration Vault (`/api/integrations`, `src/lib/platform/integrations.ts`):** Catalog of 14 enterprise providers (Affinity, Attio, HubSpot, Salesforce, Zendesk, Freshdesk, Intercom, PagerDuty, Slack, Google Drive, Carta, DocSend, Gong, Google Calendar) — all default honestly to `status: 'unconnected'` (verified by Test `2.6`).
- **Outbound Escalation Webhooks (`POST /api/webhook`, `src/lib/agent/webhook.ts`):** SSRF-hardened HTTPS-only delivery with HMAC-SHA256 `sha256=...` signatures and dry-run preview; `DEFAULT_WEBHOOK_TARGETS` is strictly `[]` (no hardcoded fake webhook URLs).
- **CSV / Zendesk / Intercom JSON Importer (`POST /api/tickets`, `src/lib/agent/importer.ts`):** Native batch ticket ingestion without requiring live OAuth tokens.
- **External URL Monitor & Scheduler (`GET/POST /api/monitor/tick`, `vercel.json`):** Daily cron (`0 6 * * *`) protected by `CRON_SECRET`, SSRF-hardened fetcher (`src/lib/platform/ssrf.ts`), snapshot diffing, and honest `blocked_waf` status.

## 4. External Credentials Needed for Live Customer Deployment
1. Valid funded `OPENROUTER_API_KEY` for live Google Gemini reasoning via OpenRouter.
2. Provisioned PostgreSQL `DATABASE_URL` (+ `AUTH_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `CRON_SECRET`).
3. Customer-supplied API tokens and webhook secrets for Zendesk, Freshdesk, Intercom, or PagerDuty (configured per org via `/api/connectors` by a Partner/Admin).
4. **Payment Gateways (Stripe/Razorpay execution):** Intentionally NOT integrated and permanently prohibited by scope.
