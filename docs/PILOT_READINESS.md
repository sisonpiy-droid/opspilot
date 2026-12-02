# OpsPilot — Enterprise Pilot Readiness Checklist

**Date:** 2026-12-02

## Pilot-Ready Today (Verified)
- [x] Multi-tenant organisation onboarding, password auth, RBAC, and restricted room ACLs.
- [x] End-to-end core domain workflows with deterministic math and zero fabricated fallbacks.
- [x] Durable Agent Control Plane (pause, resume, cancel, approve, reject, DLQ retry, idempotency).
- [x] 4-layer Organisational Memory with hybrid semantic + keyword retrieval and immutable provenance.
- [x] Evidence Inspector detecting stale (>90d), circular, duplicate, contradictory, and unsupported claims.
- [x] Scheduled monitoring contract (`/api/monitor/tick` + `vercel.json`) and Loop E outcome ledger.
- [x] Automated tests (26/26 PASS (test/opspilot.test.mjs + test/ascension-platform.test.mjs)), ablations (28/28 (100%) — Baseline 14.3% -> L3-Only 32.1% -> OpsPilot V3 5-Layer 100% (0% injection/PII/duplicate leakage)), and unseen evals (12/12 (100%) | Avg case latency: 25.73ms).

## Required Before Multi-User Production Pilot Launch
- `DATABASE_URL` and `AUTH_SECRET` for durable PostgreSQL & persistent sessions.
- Helpdesk / Incident connectors (Zendesk, Intercom, Freshdesk, PagerDuty, Linear): signed webhook dispatch + JSON/CSV import implemented; two-way live sync requires customer tokens.
- Optional BYOK LLM keys for live prose enhancement.
