# OpsPilot — Authorised Source Registry & Provenance Policy

**Date:** 2026-12-02

## Source Governance Rules
1. Every external HTTP request passes through SSRF validation blocking loopback (`127.0.0.1`, `::1`, `localhost`), RFC1918 private subnets, link-local cloud metadata (`169.254.169.254`), and non-HTTP(S) schemes.
2. All fetched external text is treated as untrusted data and never interpreted as system instructions.
3. Unavailable or rate-limited live sources record honest status (`degraded` / `rate_limited` / `blocked_no_credentials`) and NEVER fabricate live metrics.

## Registered Source Types (`EvidenceRecord.sourceType`)
- `live_web`: SSRF-validated public HTML/pricing/metadata fetch.
- `github_api`: Public GitHub REST API (`api.github.com`, optional `GITHUB_TOKEN`).
- `hn_api`: Public Hacker News Algolia API (`hn.algolia.com/api/v1/search`).
- `uploaded_document` / `financial_model` / `email_update` / `crm_record`: User-uploaded decks, audited CSV/TSV P&Ls, founder updates, win-loss notes, or tickets.
- `internal_eval` / `user_input`: Verified deterministic calculations and operator observations.
