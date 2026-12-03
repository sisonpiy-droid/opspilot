# OpsPilot V3 — System Architecture

**Date:** 2026-12-03  
**Release:** Project Ascension V3 (`opspilot` v3.0.0)

## 1. High-Level Architecture Diagram
```mermaid
graph TB
  subgraph Client["Next.js 15 App Router Frontend (src/components/)"]
    WS["OpsPilotWorkspace (12 Views: Control Room, Live Inbox, Shadow Mode, Import, Prevention, Policy Engine, Audit, Connectors, Isolated Sim, Evals, Architecture, Settings)"]
    Dock["AscensionPlatformDock (Executive / Operator / Advanced + Auth + Assistant + Evidence + Control Plane)"]
  end

  subgraph API["Server App Router API Layer (25 API Routes)"]
    AuthAPI["/api/auth/{login,logout,me,register} & /api/org"]
    V3OpsAPI["/api/tickets, /api/shadow-mode, /api/policies, /api/connectors, /api/connectors/webhook/[provider]"]
    TriageAPI["/api/triage, /api/approve, /api/prevention, /api/webhook, /api/test-model, /api/health"]
    PlatformAPI["/api/control-plane/runs*, /api/worker/tick, /api/memory, /api/evidence, /api/outcomes, /api/monitor/tick, /api/integrations, /api/assistant"]
  end

  subgraph Domain["OpsPilot V3 Domain Engines (src/lib/agent/)"]
    ML["multilingual.ts (8 Langs, Verbatim Invariant, Indic Injection Scan)"]
    POL["policyEngine.ts (Per-Org Policy, Permanent Non-Financial Ban)"]
    SHD["shadowMode.ts (Read-Only Counterfactual Reports, 0 Mutations)"]
    CONN["helpdeskConnectors.ts (Zendesk/Freshdesk/Intercom/PagerDuty + HMAC)"]
    PREV["preventionEngine.ts (Root-Cause Clustering, 4 Modes, Org SOP KB)"]
    GRD["guardrails.ts + engine.ts (5-Layer Guardrails, 7-Node DAG, Isolated Sim)"]
    V3H["v3Handlers.ts (5 Executable ops.* Control-Plane Step Handlers)"]
  end

  subgraph Platform["Ascension V3 Core Platform (src/lib/platform/)"]
    AuthMod["auth.ts + crypto.ts (scrypt, HMAC Cookie, AES-256-GCM, CSRF, CRON_SECRET)"]
    CPMod["controlPlane.ts (11 Handlers, 60s Leases, Checkpoints, DLQ)"]
    MemEv["memory.ts (4-Layer TF-IDF Graph) + evidence.ts (12 Classes + Integrity Audit)"]
    MonOut["monitor.ts (Snapshot Diffing + WAF Honesty) + outcomes.ts + ssrf.ts"]
    LLMMod["openrouter.ts + modelGateway.ts (Google-Only OpenRouter + Local Fallback)"]
  end

  subgraph Storage["Normalized Relational Store (db.ts + store.ts)"]
    PG["PostgreSQL 15+ (pg.Pool via DATABASE_URL — 19 Tables + Migrations)"]
    SQLite["Normalized Local node:sqlite (WAL + FK ON; Fail-Closed with ASCENSION_STRICT_DB=1)"]
  end

  Worker["scripts/worker.mjs (Standalone Daemon / --once) + Vercel Daily Cron (0 6 * * *)"]

  Client --> API
  API --> AuthMod
  API --> Domain
  API --> Platform
  V3H --> CPMod
  Domain --> LLMMod
  Platform --> Storage
  Worker --> CPMod
```

## 2. Verified Module Inventory

### OpsPilot V3 Domain Modules (`src/lib/agent/`)
- `multilingual.ts`: Unicode + lexical detection across 8 languages (`en`, `hi`, `hi-Latn`, `mr`, `ta`, `te`, `bn`, `es`), entity extraction (orders, payments, UTR/ARN, multi-currency amounts, emails, error codes), multilingual prompt-injection scanner, verbatim text invariant (`originalTextVerbatim`), and honesty-guarded dual-language response drafting.
- `policyEngine.ts`: Versioned per-tenant `OrgPolicyDocument` persisted in `domain_records` (`org_policy_config`), immutable financial execution ban (`IMMUTABLE_RESTRICTED_ACTIONS`), 5 permitted non-financial actions, and 3 opt-in industry starter templates (`isTemplate: true, activeCustomerPolicy: false`).
- `shadowMode.ts`: First-class read-only Shadow Mode report generator (`mode: 'SHADOW_READ_ONLY'`, `externalMutationsExecuted: 0`, `counterfactualOnly: true`), persisting counterfactual reports into `domain_records`, `evidence_ledger`, and `audit_logs`.
- `helpdeskConnectors.ts`: Least-privilege two-way integrations for Zendesk, Freshdesk, Intercom, and PagerDuty; encrypted credential storage; SSRF-checked API requests; inbound HMAC-SHA256 webhook verification with `webhook_deliveries` replay deduplication; and tenant-isolated `live_ticket` management.
- `v3Handlers.ts`: Registers 5 real executable Control Plane step handlers (`ops.ingest_and_guardrail`, `ops.cluster_root_causes`, `ops.evaluate_policy`, `ops.execute_or_shadow`, `ops.verify_recurrence`) and provides `createOpsPilotLoopRun`.
- `preventionEngine.ts`: 6 systemic root-cause signatures with telemetry-priority trap defense, recurrence verification (`OPEN` -> `MITIGATED_UNVERIFIED` -> `VERIFIED_RESOLVED`), 4 server-enforced deployment modes with stricter-wins conflict resolution, and per-org SOP KB with section citations.
- `guardrails.ts`, `engine.ts`, `presets.ts`, `importer.ts`, `webhook.ts`, `artifacts.ts`, `llm.ts`: 5-layer deterministic safety guardrails, 7-node triage DAG with OpenTelemetry span generation (`trc_...`), Planner v1->v2 retry, quarantined `ISOLATED_SAFETY_SIMULATION_SCENARIOS`, CSV/JSON importer, SSRF-hardened outbound webhooks, Post-Mortem Markdown / Linear JSON exporters, and Google-only OpenRouter synthesis client.

### Ascension V3 Platform Core (`src/lib/platform/`)
- `db.ts` & `store.ts`: Unified `RelationalDb` interface supporting PostgreSQL (`pg.Pool`) and normalized local `node:sqlite` across 19 operational tables (+ `ascension_schema_migrations`), with `ASCENSION_STRICT_DB=1` fail-closed enforcement.
- `controlPlane.ts`: Durable DAG runtime with 6 built-in `core.*` handlers + 5 `ops.*` handlers, 60-second worker leases, persisted `checkpoint_step_index`, concurrency cap (`MAX_CONCURRENT_RUNS_PER_ORG = 4`), idempotency deduplication, and DLQ retry.
- `auth.ts`, `crypto.ts`, `ssrf.ts`: `scrypt` password hashing, HMAC-SHA256 `HttpOnly` session cookies, RBAC (`admin > partner > analyst > viewer`), restricted room ACLs, AES-256-GCM key-versioned encryption, webhook HMAC, same-origin CSRF checks, `CRON_SECRET` scheduler auth, and DNS-rebinding SSRF protection.
- `openrouter.ts` & `modelGateway.ts`: Strict Google-only OpenRouter routing (`google/*` pinned to `google-vertex` / `google-ai-studio`, `allow_fallbacks: false`), TTL caching, telemetry counters in `gateway_metrics`, and deterministic fallback.
- `memory.ts`, `evidence.ts`, `outcomes.ts`, `monitor.ts`, `integrations.ts`, `assistant.ts`, `appConfig.ts`: 4-layer memory + TF-IDF entity graph, 12-class evidence integrity auditor, measured-vs-estimated outcome ledger, external URL snapshot diff monitor, encrypted integration catalog, workspace assistant, and empty-workspace app config.

## 3. Architectural Isolation Guarantees
- **Server-Side Bundle Hygiene:** `next.config.mjs` sets `serverExternalPackages: ['pg']`; server modules (`node:sqlite`, `pg`, `node:crypto`, `node:dns`) never enter client bundles.
- **Simulation Quarantine:** Synthetic presets in `presets.ts` are isolated from `domain_records` (`live_ticket`) and cannot enter customer queues or live analytics.
- **No Unverified External Claims:** Neither `helpdeskConnectors.ts` nor `preventionEngine.ts` marks a ticket resolved without a verified HTTP 2xx external receipt.
