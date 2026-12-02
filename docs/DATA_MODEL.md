# OpsPilot — Data Model & Migrations

**Date:** 2026-12-02  
**Primary Migration:** `db/migrations/0001_ascension_core.sql`  
**Runner:** `npm run db:migrate` (`scripts/migrate.mjs`)

## Core Relational Tables (PostgreSQL 15+)
- `schema_migrations`: Idempotent migration tracking.
- `organisations`: Multi-tenant root (`id`, `slug`, `name`, `app_slug`, `retention_days`, `settings_json`).
- `users` & `org_memberships`: Salted `scrypt` users + per-org RBAC (`admin | partner | analyst | viewer`) and `restricted_room_ids TEXT[]`.
- `sessions`: SHA-256 hashed session tokens with expiry.
- `agent_runs`: Durable Control Plane state machine with `org_id`, `loop_type`, `state`, `idempotency_key` unique index, `steps_json`, `budget_json`, `approval_required`, `error_history_json`.
- `entity_nodes` & `entity_edges`: Canonicalized digital twins with longitudinal `snapshots_json` and temporal observed/inferred edges.
- `memory_records`: 4-layer immutable memory with `superseded_by` lineage and `restricted_room_id`.
- `evidence_claims`: 9-class provenance ledger with `source_url`, `excerpt`, `content_hash`, `cited_evidence_ids`, and `contradicts_evidence_ids`.
- `outcomes`, `monitor_schedules`, `audit_logs`, `notifications`, and `ascension_app_state` (transactional JSONB sync).

## Dual-Mode Persistence Behavior
- **`DATABASE_URL` set:** Connects via `pg.Pool` and persists transactionally to PostgreSQL.
- **`DATABASE_URL` unset:** Persists via atomic write-and-rename JSON-WAL in `.ascension-data/opspilot.state.json` (local) or `/tmp/ascension-data/opspilot.state.json` (Vercel serverless). Storage mode is surfaced transparently by `GET /api/health` and `GET /api/auth/me`.
