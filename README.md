# OpsPilot — Project Ascension Autonomous B2B AI SaaS

**Live Production Deployment:** https://opspilot-lac-eta.vercel.app  
**Repository:** https://github.com/sisonpiy-droid/opspilot  
**Portfolio Priority Allocation:** 15% (Autonomous Operational Intelligence, Incident Resolution & Prevention)  
**Last Verified:** 2026-12-02

## Overview
An autonomous operational control layer and incident prevention platform that protects support and SRE teams with a deterministic 5-layer safety guardrail engine, 4 configurable safe deployment modes (Observation / Recommendation / Human-Approved / Authorised Low-Risk), systemic root-cause incident clustering, org SOP knowledge retrieval with section provenance, and multilingual dual-language drafting.

## Verified Engineering Status (2026-12-02)
- **Unit & Security Test Suite:** 26/26 PASS (test/opspilot.test.mjs + test/ascension-platform.test.mjs)
- **Core Ablation Benchmark (`npm run eval`):** 28/28 (100%) — Baseline 14.3% -> L3-Only 32.1% -> OpsPilot V3 5-Layer 100% (0% injection/PII/duplicate leakage)
- **Unseen Adversarial Evaluation (`npm run eval:ascension`):** 12/12 (100%) | Avg case latency: 25.73ms
- **Database Migrations (`npm run db:migrate`):** `db/migrations/0001_ascension_core.sql` verified (PostgreSQL 15+ when `DATABASE_URL` is set; atomic durable local JSON-WAL fallback otherwise).
- **API Endpoints Implemented:** 18 server-side App Router endpoints.

## Quickstart
```bash
npm install
npm run db:migrate        # Applies PostgreSQL migrations if DATABASE_URL set
npm test                  # Runs full unit, RBAC, tenant-isolation & domain tests
npm run eval              # Runs reproducible 3-arm ablation benchmark
npm run eval:ascension    # Runs independent unseen adversarial evaluation suite
npm run build             # Production Next.js 15 build
npm run dev               # Local development server on http://localhost:3000
```

## Architecture Snapshot
```mermaid
flowchart LR
  UI["Next.js 15 Workspace + AscensionPlatformDock (Exec / Ops / Adv)"] --> API["App Router API Layer (18 Routes)"]
  API --> Auth["HMAC HttpOnly Auth + RBAC + Restricted Rooms"]
  API --> CP["Agent Control Plane (Bounded Loops A-G, Pause/Approve/DLQ)"]
  API --> Domain["OpsPilot Domain Engines (Deterministic Math + Specialist Agents)"]
  CP --> Mem["4-Layer Org Memory + Hybrid TF-IDF Entity Graph"]
  Domain --> Ev["Evidence & Provenance Ledger (9 Epistemic Classes)"]
  Mem --> Store["Dual-Mode Store: PostgreSQL (DATABASE_URL) / Atomic JSON-WAL"]
  Ev --> Store
```

## Capability Matrix
| Feature | Business Problem | Impl Status | Backend | Frontend | Integration | Agent Workflow | Test Status | Dependencies | Known Limitations |
|---|---|---|---|---|---|---|---|---|---|
| 5-Layer Deterministic Safety Guardrails | Block prompt injection, duplicate refunds, PII leaks, and sub-cap velocity fraud | Implemented | POST /api/triage & /api/approve | Incident Inbox, Detail & Policy Engine | Custom org regex PII & injection rules | Loop D + Loop G | Unit #1-18 + V3 28/28 PASS | None | Payment execution gateways intentionally excluded per mandate (reasoning + HITL only) |
| 4 Configurable Safe Deployment Modes | Let ops leaders roll out safely from Observation -> Recommendation -> Human-Approved -> Authorised Low-Risk | Implemented | GET/POST /api/prevention + /api/triage | PreventionCenterView (Mode Switcher) | Server-enforced per org with stricter-wins conflict resolution | Loop C + Loop D | Unit A6 + ASC-04/05/06/07 PASS | None | None |
| Systemic Root-Cause Clustering & Prevention Engine | Fix recurring operational failures instead of manually closing symptom tickets | Implemented | GET/POST/PATCH /api/prevention | PreventionCenterView (Clusters tab) | Deduplicates repeat ticket IDs & verifies post-fix recurrence | Loop F + Loop E | Unit A6 + ASC-01/02/08/10 PASS | None | Live Zendesk/PagerDuty auto-ingestion requires customer API tokens |
| Org SOP Knowledge Base & Multilingual Dual Drafts | Cite exact SOP sections and handle English, Hindi/Hinglish, and Spanish tickets safely | Implemented | GET/POST /api/prevention | PreventionCenterView (SOP & Multilingual tabs) | Persisted per org + PII redaction before drafting | Loop A (Policy Retrieval) | Unit A7 + ASC-11 PASS | None | Additional languages beyond EN/HI-Latn/ES require LLM/translation connector |
| Multi-Tenant Auth, RBAC, Control Plane & Assistant | Isolate tenant incident queues, SOPs, and approval authorities | Implemented | /api/{auth,org,control-plane,memory,evidence,assistant} | AscensionPlatformDock | HttpOnly HMAC cookies + PostgreSQL schema | Loops A–G | Unit A1-A5 + ASC-12 PASS | Set DATABASE_URL & AUTH_SECRET in prod | SSO/SAML not yet wired |


## Documentation Index (`docs/`)
See [`docs/PRODUCT_VISION.md`](docs/PRODUCT_VISION.md), [`docs/COMPETITIVE_RESEARCH.md`](docs/COMPETITIVE_RESEARCH.md), [`docs/CURRENT_STATE_AUDIT.md`](docs/CURRENT_STATE_AUDIT.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/AGENT_ARCHITECTURE.md`](docs/AGENT_ARCHITECTURE.md), [`docs/AGENTIC_LOOPS.md`](docs/AGENTIC_LOOPS.md), [`docs/MEMORY_ARCHITECTURE.md`](docs/MEMORY_ARCHITECTURE.md), [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md), [`docs/SECURITY.md`](docs/SECURITY.md), [`docs/EVALUATION_REPORT.md`](docs/EVALUATION_REPORT.md), and [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md).
