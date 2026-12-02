-- Project Ascension Core Multi-Tenant Schema (PostgreSQL 15+)
-- Version: 0001_ascension_core.sql
-- Strictly tenant-scoped via org_id foreign keys and resource-level ACLs.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organisations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  retention_days INTEGER NOT NULL DEFAULT 365,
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

CREATE TABLE IF NOT EXISTS org_memberships (
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'partner', 'analyst', 'viewer')),
  restricted_room_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  invited_by TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL,
  loop_type TEXT NOT NULL CHECK (loop_type IN (
    'A_research', 'B_adversarial', 'C_decision', 'D_execution',
    'E_outcome_learning', 'F_monitoring', 'G_self_eval'
  )),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('manual', 'event', 'scheduled', 'handoff', 'assistant')),
  objective TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN (
    'queued', 'running', 'awaiting_approval', 'paused',
    'completed', 'failed', 'cancelled', 'dead_letter'
  )),
  idempotency_key TEXT,
  restricted_room_id TEXT,
  workflow_version TEXT NOT NULL DEFAULT 'ascension-1.0',
  model_version TEXT NOT NULL DEFAULT 'deterministic-router-v1',
  prompt_version TEXT NOT NULL DEFAULT 'v1.0',
  input_refs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  outputs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  budget_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  resource_usage_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  approval_required BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 2,
  error_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  follow_up_conditions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_org_state ON agent_runs(org_id, state, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_runs_org_idem ON agent_runs(org_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS entity_nodes (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  canonical_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  name TEXT NOT NULL,
  aliases TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  restricted_room_id TEXT,
  attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, canonical_key)
);

CREATE TABLE IF NOT EXISTS entity_edges (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  from_entity_id TEXT NOT NULL REFERENCES entity_nodes(id) ON DELETE CASCADE,
  to_entity_id TEXT NOT NULL REFERENCES entity_nodes(id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  epistemic_type TEXT NOT NULL CHECK (epistemic_type IN ('observed_fact', 'inferred_relationship')),
  confidence NUMERIC(4,3) NOT NULL DEFAULT 0.75,
  evidence_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memory_records (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  layer TEXT NOT NULL CHECK (layer IN ('working', 'episodic', 'semantic', 'procedural')),
  entity_id TEXT,
  restricted_room_id TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  source_ref TEXT NOT NULL,
  immutable_original BOOLEAN NOT NULL DEFAULT TRUE,
  superseded_by TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_org_layer ON memory_records(org_id, layer, created_at DESC);

CREATE TABLE IF NOT EXISTS evidence_claims (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  entity_id TEXT,
  restricted_room_id TEXT,
  claim TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (classification IN (
    'verified_fact', 'reported_claim', 'founder_provided', 'user_provided',
    'model_inference', 'assumption', 'estimate', 'forecast', 'unknown'
  )),
  source_url TEXT,
  document_ref TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_reliability INTEGER NOT NULL CHECK (source_reliability BETWEEN 0 AND 100),
  section_ref TEXT,
  extraction_method TEXT NOT NULL,
  evidence_version INTEGER NOT NULL DEFAULT 1,
  published_at TIMESTAMPTZ,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cited_evidence_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  contradicts_evidence_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  content_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_evidence_org_entity ON evidence_claims(org_id, entity_id);

CREATE TABLE IF NOT EXISTS outcomes (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  run_id TEXT,
  entity_id TEXT,
  category TEXT NOT NULL,
  metric_basis TEXT NOT NULL CHECK (metric_basis IN ('measured', 'user_reported', 'estimated', 'hypothetical')),
  recommendation_accepted BOOLEAN,
  rework_required BOOLEAN NOT NULL DEFAULT FALSE,
  baseline_minutes NUMERIC(10,2),
  actual_minutes NUMERIC(10,2),
  expected_outcome TEXT NOT NULL,
  actual_outcome TEXT NOT NULL,
  user_correction TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS monitor_schedules (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,
  label TEXT NOT NULL,
  cadence_minutes INTEGER NOT NULL DEFAULT 360,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'idle',
  seen_fingerprints TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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

CREATE INDEX IF NOT EXISTS idx_audit_org_time ON audit_logs(org_id, created_at DESC);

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

-- Unified transactional state snapshot table for zero-friction PostgreSQL JSONB persistence
-- paired with the normalized relational tables above.
CREATE TABLE IF NOT EXISTS ascension_app_state (
  app_slug TEXT PRIMARY KEY,
  state_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (version) VALUES ('0001_ascension_core')
ON CONFLICT (version) DO NOTHING;
