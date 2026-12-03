# OpsPilot V3 — Deployment & Operations Guide

**Date:** 2026-12-03  
**Runtime Stack:** Next.js 15.5.29 (App Router, `serverExternalPackages: ['pg']`), React 19, TypeScript 5.8, Node.js (with `node:sqlite` for local dev / `pg` for PostgreSQL 15+)

## 1. Environment Variables
| Variable | Required in Prod | Purpose & Behavior |
|---|---|---|
| `DATABASE_URL` | **Required for durable prod** | PostgreSQL 15+ connection string (`pg.Pool`, applies `db/migrations/0002_ascension_v3_normalized.sql`). When unset, falls back to normalized local `node:sqlite` and reports `durableProduction: false`. |
| `ASCENSION_STRICT_DB` | **Recommended (`1`) in prod** | When set to `1`, fails closed with `DATABASE_NOT_CONFIGURED` if `DATABASE_URL` is missing. |
| `AUTH_SECRET` | **Required in prod** | >= 32-char random secret for HMAC-SHA256 signing of `ascension_sid_opspilot` cookies across restarts. |
| `CREDENTIAL_ENCRYPTION_KEY` | **Required in prod** | >= 32-char secret for AES-256-GCM encryption of stored connector credentials (`v1:`). Optional `CREDENTIAL_ENCRYPTION_KEY_V2` enables key rotation. |
| `CRON_SECRET` | **Required for scheduled ticks** | Bearer token (`Authorization: Bearer <CRON_SECRET>`) authorizing `/api/monitor/tick` and `/api/worker/tick`. |
| `OPENROUTER_API_KEY` | Optional (for live Google LLM) | OpenRouter API key strictly routed to `google/*` models pinned to `google-vertex` / `google-ai-studio` (`allow_fallbacks: false`). App operates 100% deterministically without a live key. |
| `ASCENSION_DATA_DIR` | Local / test only | Overrides local SQLite directory (default: `.ascension-data/` locally, `/tmp/ascension-v3/` on Vercel). |

> **Current Environment Status:** `DATABASE_URL` is not yet provisioned and `OPENROUTER_API_KEY` returned HTTP 401 on OpenRouter. Provision both before deploying for live multi-tenant production use.

## 2. Database Migration (`0002_ascension_v3_normalized.sql`)
```bash
# Applies 19 operational tables + ascension_schema_migrations to PostgreSQL when DATABASE_URL is set
npm run db:migrate
```
When `DATABASE_URL` is unset, `scripts/migrate.mjs` exits `0` with an informational notice and `src/lib/platform/db.ts` initializes the identical 19-table normalized SQLite schema automatically on first access.

## 3. Verification, Build & Deployment Commands
```bash
npm ci
npx tsc --noEmit          # Verified: EXIT 0
npm test                  # Verified: 42/42 PASS (4 suites)
npm run eval              # Optional: 28-case 3-arm guardrail ablation
npm run eval:ascension    # Optional: 12-case unseen adversarial suite
npm run db:migrate        # Required when DATABASE_URL is provisioned
npm run build             # Verified: EXIT 0 (27 routes)
npm run start             # Production server (or deploy via Vercel)
```

## 4. Background Worker & Cron Operations
- **Standalone Durable Worker (`scripts/worker.mjs`):**
  ```bash
  node --import tsx scripts/worker.mjs --once       # Process up to 5 queued/expired-lease runs and exit
  node --import tsx scripts/worker.mjs --poll=5000  # Long-running daemon polling every 5 seconds
  ```
- **HTTP Worker Tick:** `POST /api/worker/tick` (authenticated `analyst`+ or `Bearer <CRON_SECRET>`) or `GET /api/worker/tick` (`Bearer <CRON_SECRET>`).
- **Scheduled External Monitoring (`vercel.json`):** Daily cron `0 6 * * *` (06:00 UTC) targeting `/api/monitor/tick`.

## 5. Post-Deploy Health Verification (`GET /api/health`)
Verify `GET /api/health` returns `HTTP 200` with:
- `status: "ok"`, `service: "opspilot"`, `version: "3.0.0"`
- `schemaVersion: "0002_ascension_v3_normalized"`
- `databaseStatus.engine`: `"postgresql"` and `durableProduction: true` (for production; `"sqlite-local-dev"` or `"unconfigured-ephemeral-preview"` when `DATABASE_URL` is unset)
- `authSecretConfigured: true` (in production)
- `llmRoutingPolicy: "google-only-openrouter"`, `providers: ["local", "gemini"]`
- `paymentExecutionPermitted: false`, `shadowModeAvailable: true`
- `registeredV3Handlers`: all 5 `ops.*` handlers (`registeredStepHandlersCount >= 11`).
