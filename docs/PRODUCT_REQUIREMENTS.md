# OpsPilot — Product Requirements Document (PRD)

**Date:** 2026-12-02

## Functional Requirements & Verification Matrix
| Feature | Business Problem | Impl Status | Backend | Frontend | Integration | Agent Workflow | Test Status | Dependencies | Known Limitations |
|---|---|---|---|---|---|---|---|---|---|
| 5-Layer Deterministic Safety Guardrails | Block prompt injection, duplicate refunds, PII leaks, and sub-cap velocity fraud | Implemented | POST /api/triage & /api/approve | Incident Inbox, Detail & Policy Engine | Custom org regex PII & injection rules | Loop D + Loop G | Unit #1-18 + V3 28/28 PASS | None | Payment execution gateways intentionally excluded per mandate (reasoning + HITL only) |
| 4 Configurable Safe Deployment Modes | Let ops leaders roll out safely from Observation -> Recommendation -> Human-Approved -> Authorised Low-Risk | Implemented | GET/POST /api/prevention + /api/triage | PreventionCenterView (Mode Switcher) | Server-enforced per org with stricter-wins conflict resolution | Loop C + Loop D | Unit A6 + ASC-04/05/06/07 PASS | None | None |
| Systemic Root-Cause Clustering & Prevention Engine | Fix recurring operational failures instead of manually closing symptom tickets | Implemented | GET/POST/PATCH /api/prevention | PreventionCenterView (Clusters tab) | Deduplicates repeat ticket IDs & verifies post-fix recurrence | Loop F + Loop E | Unit A6 + ASC-01/02/08/10 PASS | None | Live Zendesk/PagerDuty auto-ingestion requires customer API tokens |
| Org SOP Knowledge Base & Multilingual Dual Drafts | Cite exact SOP sections and handle English, Hindi/Hinglish, and Spanish tickets safely | Implemented | GET/POST /api/prevention | PreventionCenterView (SOP & Multilingual tabs) | Persisted per org + PII redaction before drafting | Loop A (Policy Retrieval) | Unit A7 + ASC-11 PASS | None | Additional languages beyond EN/HI-Latn/ES require LLM/translation connector |
| Multi-Tenant Auth, RBAC, Control Plane & Assistant | Isolate tenant incident queues, SOPs, and approval authorities | Implemented | /api/{auth,org,control-plane,memory,evidence,assistant} | AscensionPlatformDock | HttpOnly HMAC cookies + PostgreSQL schema | Loops A–G | Unit A1-A5 + ASC-12 PASS | Set DATABASE_URL & AUTH_SECRET in prod | SSO/SAML not yet wired |


## Progressive Disclosure UX Requirements (Implemented)
1. **Executive Layer (`executive`):** Verdicts, key risks, discrepancy banners, and high-level impact KPIs.
2. **Operator Layer (`operator`):** Full editing, document intake, comparison matrices, hypothesis/experiment/prevention management, and team collaboration.
3. **Advanced Intelligence Layer (`advanced`):** Agent Control Plane runs, OpenTelemetry spans, 4-layer memory graph search, evidence integrity audits, and unseen evaluation diagnostics.

## Non-Functional Requirements
- **Strict Tenant Isolation:** Every API route resolves `principal.orgId` server-side and filters all reads/writes/searches strictly by `orgId` and `restrictedRoomIds`.
- **Bounded Execution:** Every agentic loop enforces `maxIterations`, `maxElapsedMs`, `maxToolCalls`, and `idempotencyKey` deduplication.
- **Deterministic Math:** Zero reliance on LLMs as sole calculators for financial, unit-economics, or operational KPIs.
- **Graceful Honesty:** Missing credentials or upstream HTTP failures surface transparent notices; live data is never replaced silently with fabricated values.
