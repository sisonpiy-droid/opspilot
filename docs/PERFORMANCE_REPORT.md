# OpsPilot — Performance & Observability Report

**Date:** 2026-12-02

## Measured Benchmarks (Local Node v24.19.0 + Next.js 15 Production Build)
- **Deterministic Core Engine Latency:** Single-digit to low-double-digit milliseconds per run (verified in `npm run eval` and `npm run eval:ascension`).
- **Model Gateway Telemetry (`src/lib/platform/modelGateway.ts`):** Tracks `totalCalls`, `cacheHits`, `fallbackCount`, `failureCount`, `avgLatencyMs`, and per-route counts (`GET /api/org` -> `gatewayMetrics`).
- **TTL Response Caching:** Eliminates redundant identical extraction/reasoning calls while respecting freshness bounds.
- **First-Load Bundle Hygiene:** Server-only Node modules (`pg`, `node:crypto`, `node:fs`, `node:dns`) strictly isolated from client bundles; clean production compilation verified via `next build`.
- **Observability:** Structured OpenTelemetry-compatible trace spans (`trc_...`), Control Plane per-step durations/token estimates, and per-org audit logs.
