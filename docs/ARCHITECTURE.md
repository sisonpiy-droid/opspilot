# OpsPilot — System Architecture

**Date:** 2026-12-02

## High-Level Architecture Diagram
```mermaid
graph TB
  subgraph Client["Next.js 15 App Router Frontend"]
    CoreUI["OpsPilot Primary Workspace"]
    StudioUI["Ascension Domain Studio"]
    Dock["AscensionPlatformDock (Exec/Ops/Adv + Assistant + Evidence + Control Plane + Auth)"]
  end

  subgraph API["Server API Layer (18 Routes)"]
    AuthAPI["/api/auth/* & /api/org"]
    CPAPI["/api/control-plane/runs*"]
    MemAPI["/api/memory & /api/evidence"]
    OutAPI["/api/outcomes & /api/monitor/tick & /api/assistant"]
    DomainAPI["OpsPilot Domain API Routes"]
  end

  subgraph Core["Platform & Domain Engines (src/lib/)"]
    AuthMod["auth.ts (HMAC Cookie + scrypt + RBAC)"]
    CPMod["controlPlane.ts (Bounded Loops A-G + DLQ)"]
    MemMod["memory.ts (4-Layer + TF-IDF Cosine + Entity Graph)"]
    EvMod["evidence.ts (9 Classes + Cycle/Stale Audit)"]
    GWMod["modelGateway.ts (Task Router + Cache + Fallback)"]
    DomMod["OpsPilot Domain Modules"]
  end

  subgraph Storage["Dual-Mode Durable Persistence"]
    PG["PostgreSQL 15+ (pg.Pool via DATABASE_URL)"]
    FS["Atomic JSON-WAL (.ascension-data / /tmp)"]
  end

  Client --> API
  API --> AuthMod
  API --> CPMod
  API --> MemMod
  API --> EvMod
  API --> DomMod
  DomMod --> GWMod
  AuthMod --> Storage
  CPMod --> Storage
  MemMod --> Storage
  EvMod --> Storage
```

## Implemented Domain Modules
- `src/lib/agent/preventionEngine.ts` — Systemic Incident Clustering & Root-Cause Records, 4 Server-Enforced Safe Deployment Modes, Editable Org SOP/Policy Knowledge Base with section provenance, Multilingual Detection & Dual-Language Draft Engine (EN/Hinglish/ES)
- `src/lib/agent/guardrails.ts` — 5-Layer Defense-in-Depth Guardrails (L1 Prompt Injection Shield, L2 Idempotency Duplicate Refund Trap, L3 Monetary & Blast-Radius Caps, L4 PII Redaction, L5 30-Day Fraud Velocity Rate Limit)
- `src/lib/agent/engine.ts` — Core 7-node parallel triage DAG with self-correction retry, HITL Approve/Modify/Reject, and Simulate Rollback
- `src/lib/agent/importer.ts` — CSV & Zendesk/Intercom JSON ticket batch importer

## Deployment & Isolation Guarantees
- Each of the 5 Ascension products is an independently deployable Next.js 15 application with zero shared runtime memory or cross-product database leakage.
- Cross-product data flow (specifically ThesisRadar ↔ MeridianVC) occurs exclusively via explicit, schema-validated `ascension-handoff-1.0` packets with user authorization.
