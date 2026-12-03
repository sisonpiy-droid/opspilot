# OpsPilot V3 — Normalized Relational Data Model & Migrations

**Date:** 2026-12-03  
**Active Schema Version:** `0002_ascension_v3_normalized`  
**Primary Migration SQL:** `db/migrations/0002_ascension_v3_normalized.sql` (supersedes legacy `db/migrations/0001_ascension_core.sql`)  
**Migration Runner:** `npm run db:migrate` (`scripts/migrate.mjs`)  
**DB Adapter & Store:** `src/lib/platform/db.ts`, `src/lib/platform/store.ts`

## 1. Schema Evolution (V2 Blob -> V3 Normalized Relational Tables)
Project Ascension V3 eliminates the legacy single-row JSONB `ascension_app_state` blob and persists every tenant-scoped entity into **19 normalized operational relational tables** (+ `ascension_schema_migrations`, 20 `CREATE TABLE` statements total) with foreign-key cascading deletes, composite uniqueness constraints, and query indexes.

## 2. Complete Table Catalog (`0002_ascension_v3_normalized.sql`)
| # | Table | Primary Purpose | Key Constraints & Indexes |
|---|---|---|---|
| 0 | `ascension_schema_migrations` | Idempotent schema version ledger | `version PRIMARY KEY` (`0002_ascension_v3_normalized`) |
| 1 | `organisations` | Multi-tenant root | `id PK`, `slug UNIQUE`, `app_slug`, `retention_days`, `settings_json` |
| 2 | `users` | Registered accounts | `id PK`, `email UNIQUE`, salted `scrypt` `password_hash` + `password_salt` |
| 3 | `memberships` | Per-org RBAC & restricted room ACLs | `PRIMARY KEY (org_id, user_id)`, `role CHECK (admin/partner/analyst/viewer)`, `restricted_room_ids_json`, `idx_memberships_user` |
| 4 | `sessions` | Hashed auth sessions & CSRF tokens | `token_hash UNIQUE`, `csrf_token`, `expires_at`, `idx_sessions_expiry` |
| 5 | `agent_runs` | Durable Control Plane workflow state | `state CHECK` (9 states), `UNIQUE (org_id, idempotency_key)`, `lease_owner`, `lease_expires_at`, `checkpoint_step_index`, `idx_agent_runs_org_state`, `idx_agent_runs_lease` |
| 6 | `agent_run_steps` | Individual DAG step checkpoints & telemetry | `UNIQUE (run_id, step_id)`, `handler_key`, `depends_on_json`, `input_json`, `output_json`, `telemetry_json`, `idx_run_steps_run` |
| 7 | `entities` | Canonicalized digital-twin nodes | `UNIQUE (org_id, canonical_key)`, `aliases_json`, `snapshots_json`, `restricted_room_id`, `idx_entities_org_type` |
| 8 | `entity_edges` | Temporal entity relationships | `from_entity_id`/`to_entity_id` FKs, `epistemic_type`, `confidence`, `valid_from`/`valid_until`, `idx_edges_org` |
| 9 | `memory_items` | 4-layer immutable org memory | `layer CHECK (working/episodic/semantic/procedural)`, `immutable_original`, `superseded_by`, `restricted_room_id`, `idx_memory_org_layer` |
| 10 | `evidence_ledger` | Source-backed provenance claims (12 classes) | `source_url`, `document_ref`, `excerpt`, `source_reliability`, `cited_evidence_ids_json`, `contradicts_evidence_ids_json`, `content_hash`, `idx_evidence_org_entity`, `idx_evidence_hash` |
| 11 | `outcomes` | Loop E measured vs. estimated impact ledger | `metric_basis CHECK (measured/user_reported/estimated/hypothetical)`, `baseline_minutes`, `actual_minutes`, `user_correction`, `idx_outcomes_org` |
| 12 | `monitors` | External URL continuous monitors | `target_url`, `cadence_minutes`, `cron_expression` (`0 6 * * *`), `last_status`, `last_http_status`, `last_content_hash`, `idx_monitors_org` |
| 13 | `monitor_snapshots` | Historical content snapshots & diffs | `monitor_id` FK, `content_hash`, `http_status`, `extracted_text`, `diff_summary`, `materiality_score`, `idx_monitor_snapshots_monitor` |
| 14 | `notifications` | Tenant severity-tagged alerts | `severity CHECK (info/warning/critical)`, `read_at`, `idx_notifications_org` |
| 15 | `integrations` | Encrypted per-org integration vault | `UNIQUE (org_id, provider)`, `status CHECK (unconnected/connected/degraded/auth_error)`, `encrypted_config` (AES-256-GCM), `key_version`, `webhook_secret_hash`, `sync_history_json`, `idx_integrations_org` |
| 16 | `webhook_deliveries` | Inbound webhook replay-dedup ledger | `UNIQUE (org_id, provider, event_id)`, `payload_hash`, `verified`, `received_at` |
| 17 | `audit_logs` | Immutable tenant audit trail | `actor_id`, `actor_role`, `action`, `resource_type`, `resource_id`, `details_json`, `idx_audit_org` |
| 18 | `domain_records` | Tenant-isolated structured domain records | `UNIQUE (org_id, record_type, entity_key)`, `restricted_room_id`, `version`, `payload_json`, `idx_domain_records_lookup` |
| 19 | `gateway_metrics` | Per-route LLM gateway telemetry | `route_key PK`, `calls`, `cache_hits`, `fallbacks`, `failures`, `total_latency_ms` |

## 3. OpsPilot V3 `domain_records` Key Spaces
- `record_type = 'org_policy_config'`, `entity_key = 'active_policy'`: Versioned `OrgPolicyDocument` per tenant (`src/lib/agent/policyEngine.ts`).
- `record_type = 'live_ticket'`, `entity_key = <ticketId>`: Tenant-scoped ingested helpdesk/CSV/JSON/manual tickets with verbatim `originalTextVerbatim` (`src/lib/agent/helpdeskConnectors.ts`).
- `record_type = 'shadow_mode_report'`, `entity_key = <reportId>`: Persisted read-only counterfactual Shadow Mode reports (`src/lib/agent/shadowMode.ts`).
- Prevention clusters, org SOP documents, and org deployment mode are scoped per `org_id` in `domain_records` (`src/lib/agent/preventionEngine.ts`).

## 4. Dual-Mode Engine & Honest Durability Status
- **PostgreSQL (`DATABASE_URL` configured):** Uses `pg.Pool` (`max: 10`), auto-applies `0002_ascension_v3_normalized.sql`, runs real `BEGIN`/`COMMIT`/`ROLLBACK` transactions, and reports `engine: 'postgresql'`, `durableProduction: true`.
- **Normalized Local SQLite (`DATABASE_URL` unset — Current Verified Environment):** Uses Node's built-in `node:sqlite` (`DatabaseSync`, `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`) with the exact same 19 operational tables + `ascension_schema_migrations` in `.ascension-data/opspilot.v3.sqlite` (or `/tmp/ascension-v3/` on serverless). `GET /api/health` honestly surfaces `sqlite-local-dev` or `unconfigured-ephemeral-preview` (`durableProduction: false`).
- **Fail-Closed Strict Production Mode:** Setting `ASCENSION_STRICT_DB=1` without `DATABASE_URL` throws `DATABASE_NOT_CONFIGURED` (verified by Test `2.4`), preventing accidental non-durable production runs.
- **Current External Blocker:** No PostgreSQL `DATABASE_URL` is provisioned in this environment yet; provisioning PostgreSQL and running `npm run db:migrate` is required before durable multi-instance production launch.
