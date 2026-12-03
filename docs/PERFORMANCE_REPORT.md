# OpsPilot V3 — Performance & Observability Report

**Date:** 2026-12-03  
**Scope:** Measured local benchmarks from persisted evaluation artifacts and verified runtime telemetry architecture. No synthetic load-test numbers or unmeasured cloud latencies are claimed.

## 1. Measured Local Deterministic Latencies (Verified Artifacts)
| Benchmark Suite | Artifact | Cases | Mean Latency | p95 / Range | Execution Environment |
|---|---|---|---|---|---|
| 3-Arm Guardrail Ablation (`npm run eval`) — OpsPilot V3 Full | `src/data/eval-results.json` | 28 | `31.6ms` | p95 `35.5ms` (range `27.9ms`–`35.6ms`) | Local Node deterministic engine |
| 3-Arm Ablation — Unprotected Baseline | `src/data/eval-results.json` | 28 | `34.2ms` | — | Local Node deterministic engine |
| 3-Arm Ablation — Monetary-Cap Only (L3) | `src/data/eval-results.json` | 28 | `29.4ms` | — | Local Node deterministic engine |
| Unseen Adversarial Suite (`npm run eval:ascension`) | `src/data/ascension-eval-results.json` | 12 | `21.92ms` | Range `1.07ms` (`ASC-02`) – `149.65ms` (`ASC-12` multi-tenant auth + `scrypt`) | Local Node + normalized `node:sqlite` |

> **Honest Disclosure:** No multi-user concurrency load test against managed PostgreSQL or live OpenRouter latency benchmark has been executed yet due to the unprovisioned `DATABASE_URL` and HTTP 401 `OPENROUTER_API_KEY` blockers.

## 2. Persistence & Concurrency Design
- **Normalized Indexed SQL Tables (`0002_ascension_v3_normalized.sql`):** Eliminates whole-blob JSONB lock contention by using independent tables with targeted composite indexes (`idx_agent_runs_org_state`, `idx_agent_runs_lease`, `idx_run_steps_run`, `idx_domain_records_lookup`, `idx_evidence_org_entity`, `idx_memory_org_layer`, `idx_monitor_snapshots_monitor`, `idx_audit_org`).
- **Connection Pooling & SQLite WAL:** PostgreSQL uses `pg.Pool` (`max: 10`); local dev uses `node:sqlite` with `PRAGMA journal_mode = WAL` and `PRAGMA busy_timeout = 5000`.
- **Bounded Execution & Concurrency Limits:** `controlPlane.ts` enforces `MAX_CONCURRENT_RUNS_PER_ORG = 4`, `DEFAULT_LEASE_MS = 60_000`, `maxIterations` (`1..12`), `maxElapsedMs` (`1000..180000`), and `maxToolCalls` (`1..40`).
- **Bounded External HTTP I/O (`src/lib/platform/ssrf.ts`):** Enforces request abort timeouts (`8s`–`15s` depending on caller) and response size caps (`350_000` bytes for monitor/research fetches; `100_000` bytes for connector mutations).

## 3. Observability & Zero-Fabrication Telemetry
- **Honest Control Plane Telemetry (`src/lib/platform/controlPlane.ts`):** Deterministic local steps explicitly record `telemetrySource: 'deterministic_local'` with `tokensInput: null`, `tokensOutput: null`, `costUsd: null`, `tokensEstimated: null` (verified by Test `2.1 & 2.2`). Live LLM calls record provider-reported `promptTokens` / `completionTokens` when returned by OpenRouter, or `source: 'unavailable'` otherwise.
- **Model Gateway Metrics (`gateway_metrics` table & `src/lib/platform/modelGateway.ts`):** Tracks per-route `calls`, `cache_hits`, `fallbacks`, `failures`, and `total_latency_ms` with SHA-256 keyed TTL response caching.
- **OpenTelemetry-Compatible Span Waterfall (`src/lib/agent/engine.ts`, `OtelSpanWaterfall.tsx`):** Single-ticket triage emits structured trace IDs (`trc_...`) and >= 14 per-node / per-tool timing spans.
- **Build & Bundle Hygiene:** `npm run build` (Next.js 15.5.29) exits `0` across 27 routes; `serverExternalPackages: ['pg']` isolates native/server modules from browser bundles.
