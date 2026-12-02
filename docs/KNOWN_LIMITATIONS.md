# OpsPilot — Known Limitations & Honest Gaps

**Date:** 2026-12-02

## Current Technical & Operational Limitations
- Payment gateway execution is intentionally excluded; OpsPilot performs payment-incident reasoning, safety gating, and rollback simulation only.
- External resolution is NEVER claimed unless an integration explicitly confirms completion.
- Serverless preview without `DATABASE_URL` uses ephemeral `/tmp/ascension-data/`.

## External Credentials / Dependencies Still Required for Full Enterprise Integration
- `DATABASE_URL` and `AUTH_SECRET` for durable PostgreSQL & persistent sessions.
- Helpdesk / Incident connectors (Zendesk, Intercom, Freshdesk, PagerDuty, Linear): signed webhook dispatch + JSON/CSV import implemented; two-way live sync requires customer tokens.
- Optional BYOK LLM keys for live prose enhancement.
