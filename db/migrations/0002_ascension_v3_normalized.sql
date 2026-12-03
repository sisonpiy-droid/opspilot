-- Project Ascension V3 — Normalized Relational PostgreSQL Schema (Migration 0002)
-- Replaces single-record JSONB blob with independent, tenant-scoped, concurrency-safe tables
-- supporting durable worker leases, checkpoints, evidence provenance, external monitoring snapshots,
-- encrypted integration credentials, and domain-specific records.

CREATE TABLE IF NOT EXISTS ascension_schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organisations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  retention_days INTEGER NOT NULL DEFAULT 365,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'partner', 'analyst', 'viewer')),
  restricted_room_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  invited_by TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL,
  loop_type TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  objective TEXT NOT NULL,
  entity_id TEXT,
  restricted_room_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('queued', 'running', 'awaiting_approval', 'paused', 'blocked', 'completed', 'failed', 'cancelled', 'dead_letter')),
  idempotency_key TEXT,
  workflow_version TEXT NOT NULL,
  model_version TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  input_refs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  outputs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  budget_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  resource_usage_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  approval_required BOOLEAN NOT NULL DEFAULT FALSE,
  approval_reason TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 2,
  error_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  follow_up_conditions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  checkpoint_step_index INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_agent_runs_org_state ON agent_runs(org_id, state, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_runs_lease ON agent_runs(state, lease_expires_at);

CREATE TABLE IF NOT EXISTS agent_run_steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  step_id TEXT NOT NULL,
  handler_key TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed', 'blocked', 'skipped', 'awaiting_approval')),
  iteration INTEGER NOT NULL,
  depends_on_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_json JSONB,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  evidence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  telemetry_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, step_id)
);
CREATE INDEX IF NOT EXISTS idx_run_steps_run ON agent_run_steps(run_id, step_index);

CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  canonical_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  name TEXT NOT NULL,
  aliases_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  restricted_room_id TEXT,
  attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, canonical_key)
);
CREATE INDEX IF NOT EXISTS idx_entities_org_type ON entities(org_id, entity_type);

CREATE TABLE IF NOT EXISTS entity_edges (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  from_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  epistemic_type TEXT NOT NULL,
  confidence REAL NOT NULL,
  evidence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_edges_org ON entity_edges(org_id);

CREATE TABLE IF NOT EXISTS memory_items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  layer TEXT NOT NULL CHECK (layer IN ('working', 'episodic', 'semantic', 'procedural')),
  entity_id TEXT,
  restricted_room_id TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_ref TEXT NOT NULL,
  immutable_original BOOLEAN NOT NULL DEFAULT TRUE,
  superseded_by TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_memory_org_layer ON memory_items(org_id, layer, created_at DESC);

CREATE TABLE IF NOT EXISTS evidence_ledger (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  entity_id TEXT,
  restricted_room_id TEXT,
  claim TEXT NOT NULL,
  classification TEXT NOT NULL,
  source_url TEXT,
  document_ref TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_reliability INTEGER NOT NULL DEFAULT 50,
  section_ref TEXT,
  extraction_method TEXT NOT NULL,
  evidence_version INTEGER NOT NULL DEFAULT 1,
  published_at TEXT,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cited_evidence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  contradicts_evidence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_status TEXT NOT NULL DEFAULT 'unreviewed',
  content_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_evidence_org_entity ON evidence_ledger(org_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_evidence_hash ON evidence_ledger(org_id, content_hash);

CREATE TABLE IF NOT EXISTS outcomes (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  run_id TEXT,
  entity_id TEXT,
  category TEXT NOT NULL,
  metric_basis TEXT NOT NULL CHECK (metric_basis IN ('measured', 'user_reported', 'estimated', 'hypothetical')),
  recommendation_accepted BOOLEAN,
  rework_required BOOLEAN NOT NULL DEFAULT FALSE,
  baseline_minutes REAL,
  actual_minutes REAL,
  expected_outcome TEXT NOT NULL,
  actual_outcome TEXT NOT NULL,
  user_correction TEXT,
  suggested_improvement TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_outcomes_org ON outcomes(org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS monitors (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  label TEXT NOT NULL,
  target_url TEXT,
  source_type TEXT NOT NULL DEFAULT 'webpage',
  cadence_minutes INTEGER NOT NULL DEFAULT 1440,
  cron_expression TEXT NOT NULL DEFAULT '0 6 * * *',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'idle',
  last_http_status INTEGER,
  last_error TEXT,
  last_content_hash TEXT,
  last_delta_count INTEGER NOT NULL DEFAULT 0,
  seen_fingerprints_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_monitors_org ON monitors(org_id, enabled);

CREATE TABLE IF NOT EXISTS monitor_snapshots (
  id TEXT PRIMARY KEY,
  monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  extracted_text TEXT NOT NULL DEFAULT '',
  diff_summary TEXT NOT NULL DEFAULT '',
  materiality_score INTEGER NOT NULL DEFAULT 0,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_monitor_snapshots_monitor ON monitor_snapshots(monitor_id, fetched_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_id TEXT,
  run_id TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_org ON notifications(org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS integrations (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('unconnected', 'connected', 'degraded', 'auth_error')),
  auth_type TEXT NOT NULL,
  encrypted_config TEXT,
  key_version TEXT NOT NULL DEFAULT 'v1',
  field_mapping_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  webhook_secret_hash TEXT,
  last_verified_at TIMESTAMPTZ,
  last_sync_at TIMESTAMPTZ,
  last_error TEXT,
  sync_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, provider)
);
CREATE INDEX IF NOT EXISTS idx_integrations_org ON integrations(org_id);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, provider, event_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_org ON audit_logs(org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS domain_records (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL,
  entity_key TEXT NOT NULL,
  restricted_room_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, record_type, entity_key)
);
CREATE INDEX IF NOT EXISTS idx_domain_records_lookup ON domain_records(org_id, record_type, updated_at DESC);

CREATE TABLE IF NOT EXISTS gateway_metrics (
  route_key TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0,
  cache_hits INTEGER NOT NULL DEFAULT 0,
  fallbacks INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0,
  total_latency_ms BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ascension_schema_migrations (version)
VALUES ('0002_ascension_v3_normalized')
ON CONFLICT (version) DO NOTHING;
