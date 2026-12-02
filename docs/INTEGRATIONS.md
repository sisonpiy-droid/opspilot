# OpsPilot — Integrations & External Credentials Matrix

**Date:** 2026-12-02

## Active Built-In Integrations (Verified Live Without Paid Keys)
- **Outbound Signed Webhooks (`/api/webhook`):** HMAC-SHA256 signed payloads with strict SSRF protection and dry-run preview (Slack / CRM / PagerDuty / Linear formats).
- **BYOK LLM Providers (`/api/test-model` & `modelGateway.ts`):** OpenAI, Google Gemini, Anthropic, and built-in deterministic local engine.
- **Scheduled Monitoring (`vercel.json`):** 6-hour cron trigger wired to `/api/monitor/tick`.
- **Structured Data Import/Export:** CSV, JSON, printable HTML, and Markdown exports (formula-injection & XSS hardened).


## Required External Credentials for Full Enterprise Production
- `DATABASE_URL` and `AUTH_SECRET` for durable PostgreSQL & persistent sessions.
- Helpdesk / Incident connectors (Zendesk, Intercom, Freshdesk, PagerDuty, Linear): signed webhook dispatch + JSON/CSV import implemented; two-way live sync requires customer tokens.
- Optional BYOK LLM keys for live prose enhancement.
