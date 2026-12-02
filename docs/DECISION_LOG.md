# OpsPilot — Architecture & Product Decision Log

**Date:** 2026-12-02

| ID | Decision | Rationale | Trade-Off Accepted |
|---|---|---|---|
| **ADR-01** | Dual-Mode Store (`pg` PostgreSQL + atomic JSON-WAL fallback) | Enables instant zero-config evaluation & CI testing while supporting production PostgreSQL 15+ via one `DATABASE_URL` env var | Serverless previews without `DATABASE_URL` use ephemeral `/tmp` until Postgres is attached |
| **ADR-02** | Strict Deterministic Math (`modelGateway.ts` `deterministic_math`) | Prevents LLM arithmetic hallucinations on financial, dilution, ROI, and cap-enforcement workflows | Complex exotic accounting structures must be explicitly coded & unit-tested |
| **ADR-03** | Progressive Disclosure Dock (`Exec` / `Ops` / `Adv`) | Preserves clean executive above-the-fold visual hierarchy while exposing deep Control Plane, Memory, Evidence, and Auth tools on demand | Advanced users click one toggle or dock button rather than seeing 30 telemetry widgets on first paint |
| **ADR-04** | Scoped Workspace Preview + Real Signed Session Auth | Lets reviewers inspect live functionality immediately while supporting genuine isolated org registration, password login, and RBAC enforcement | Production deployments should set `AUTH_SECRET` and enforce authenticated-only access policy if desired |
| **ADR-05** | Independent Repo Deployment + Explicit Handoff Contract | Eliminates cross-product blast radius and tenant leakage while enabling ThesisRadar ↔ MeridianVC interoperability | Shared platform updates are synced explicitly across repos |
