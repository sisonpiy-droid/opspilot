# OpsPilot — Deployment & Operations Guide

**Date:** 2026-12-02  
**Production URL:** https://opspilot-lac-eta.vercel.app

## Environment Variables
| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Recommended for Prod | PostgreSQL 15+ connection string (enables durable SQL + JSONB persistence) |
| `AUTH_SECRET` | Recommended for Prod | >=32-char HMAC-SHA256 secret for persistent session cookies across cold starts |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Optional | Live BYOK LLM reasoning (app runs cleanly in deterministic mode without keys) |


## Deploy Commands
```bash
npm ci
npm run db:migrate
npm test && npm run eval && npm run eval:ascension
npm run build
vercel --prod --yes
```

## Health Verification
Verify `GET /api/health` returns `HTTP 200` with `storageMode`, `schemaVersion: "0001_ascension_core"`, and `authSecretConfigured`.
