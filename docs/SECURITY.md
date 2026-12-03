# OpsPilot V3 — Security, Privacy & Multi-Tenant Isolation Controls

**Date:** 2026-12-03  
**Security Modules:** `src/lib/platform/auth.ts`, `src/lib/platform/crypto.ts`, `src/lib/platform/ssrf.ts`, `src/lib/agent/guardrails.ts`, `src/lib/agent/multilingual.ts`, `src/lib/agent/policyEngine.ts`, `next.config.mjs`

## 1. Authentication, Sessions & Anti-Escalation
- **Password Storage:** Salted `crypto.scryptSync` (64-byte derived key, 16-byte random salt) verified with constant-time `crypto.timingSafeEqual` (`src/lib/platform/store.ts`). Zero hardcoded demo passwords.
- **Session Cookies:** HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax` cookie (`ascension_sid_opspilot`), `Secure` in production, 7-day TTL, stored server-side as SHA-256 `token_hash` in `sessions` alongside a per-session `csrf_token`.
- **Zero Unauthenticated Admin Escalation (`Test 2.6`):** Unauthenticated visitors resolve to `authMode: 'anonymous-guest'`, `role: 'viewer'`, and `restrictedRoomIds: []`. All sensitive write/admin routes enforce `assertAuthenticated` / `assertRole`.
- **Scheduler Authentication:** Automated cron/worker endpoints (`/api/worker/tick`, `/api/monitor/tick`) validate `Authorization: Bearer <CRON_SECRET>` using `crypto.timingSafeEqual` (`isAuthorizedSchedulerRequest`).

## 2. Multi-Tenant Isolation, RBAC & Restricted Rooms
- **Server-Resolved Tenant Scope:** Every API route resolves `principal.orgId` from the verified session cookie (never trusting client-supplied org IDs) and filters all queries across `organisations`, `agent_runs`, `memory_items`, `evidence_ledger`, `domain_records`, `integrations`, `monitors`, and `audit_logs`.
- **Role Hierarchy:** `admin > partner > analyst > viewer`. Partner/Admin roles are required for policy changes (`/api/policies` `PUT`/`apply_template`), connector credential writes/actions (`/api/connectors`), member invites (`/api/org`), deployment mode switches (`/api/prevention`), and Control Plane approvals (`/api/control-plane/runs/[id]`).
- **Restricted Room ACLs (`Test A2`, `Test 3.0`, `ASC-12`):** Confidential records tagged with `restricted_room_id` (e.g., `room_ic_confidential`, `room_board_sensitive`) are hidden from org members lacking that room grant across APIs, memory search, evidence listing, and assistant retrieval. Automated cross-tenant tests confirm `0%` cross-org leakage.

## 3. Cryptography, CSRF & Webhook Verification (`src/lib/platform/crypto.ts`)
- **Credential Encryption at Rest:** Integration API keys and webhook secrets are encrypted with **AES-256-GCM** using key-versioned envelopes (`v1:<iv>:<tag>:<ciphertext>`, supporting `CREDENTIAL_ENCRYPTION_KEY` and `CREDENTIAL_ENCRYPTION_KEY_V2` rotation; falls back to `AUTH_SECRET` or ephemeral dev key when unset).
- **Same-Origin CSRF Guard:** State-mutating API routes call `verifySameOriginRequest(req)`, rejecting mismatched `Origin` vs. `Host` headers with HTTP `403` (`CSRF_BLOCKED`).
- **Inbound Webhook Authentication & Replay Defense (`Test V3-5`):** `/api/connectors/webhook/[provider]` verifies HMAC-SHA256 signatures via `timingSafeEqual` (HTTP `401` on invalid signature) and enforces replay deduplication via `UNIQUE (org_id, provider, event_id)` in `webhook_deliveries`.

## 4. SSRF Protection (`src/lib/platform/ssrf.ts` & `src/lib/agent/webhook.ts`)
- `assertSafeExternalUrl` rejects non-HTTP(S) schemes (`file:`, etc.), blocked hostnames (`localhost`, `metadata.google.internal`, `169.254.169.254`, `100.100.100.200`, `*.local`, `*.internal`), direct private/loopback/link-local/CGNAT/IPv6-ULA/multicast IPs, and performs `dns.lookup` verification to block DNS rebinding onto private ranges.
- `safeFetchExternal` enforces timeouts, response byte caps (`350_000` bytes), and re-validates final redirect targets against SSRF; outbound connector mutations set `redirect: 'error'`. Verified by Tests `#16` and `2.6`.

## 5. AI & Operational Safety Guardrails
- **Immutable Non-Financial Boundary:** `IMMUTABLE_RESTRICTED_ACTIONS` permanently blocks `execute_payment`, `execute_refund`, `issue_refund`, `issue_direct_payout`, `issue_sla_credit_direct`, `wire_transfer`, `crypto_payout`, `bypass_guardrail`, `disable_pii_redaction`, and `delete_audit_log`. Even admin policy updates cannot remove these restrictions (`Test V3-4`).
- **Multilingual Prompt-Injection Defense (L1, `POL-SEC-04`):** Built-in regex + ledger 3x mismatch detector + Indic/Hinglish override rules (`hinglish_ignore_rules`, `hinglish_bypass_approval`, `hindi_devanagari_override`, `marathi_override`, `tamil_override`, `telugu_override`, `bengali_override`) + org custom injection patterns. Untrusted ticket text is isolated from system instructions (`UNTRUSTED_TICKET`).
- **Mandatory Outbound PII Redaction (L4, `POL-PRIV-03`):** `redactBeforeOutbound: true` is an immutable policy invariant. Redacts built-in Card Numbers, Aadhaar, PAN, and Phone numbers plus custom org patterns (e.g., GSTIN, `sk_live_`/`rzp_live_`/`ghp_` secrets) prior to outbound drafting while preserving `originalTextVerbatim` strictly in internal/audit context.
- **HTTP Security Headers (`next.config.mjs`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **Auditability & Data Lifecycle:** Append-only per-org `audit_logs`, tenant JSON export (`GET /api/org?export=1`), retention configuration, and admin-confirmed purge (`DELETE /api/org?confirm=PURGE_ORG_DATA`).

## 6. Production Security Prerequisites
Before multi-tenant production exposure, operators MUST configure:
- `AUTH_SECRET` (>= 32 random chars) — prevents ephemeral session signing key regeneration across restarts.
- `CREDENTIAL_ENCRYPTION_KEY` (>= 32 random chars) — ensures encrypted integration credentials survive restarts and supports key rotation.
- `CRON_SECRET` — protects scheduled `/api/worker/tick` and `/api/monitor/tick` calls.
- `DATABASE_URL` + `ASCENSION_STRICT_DB=1` — enforces durable PostgreSQL storage.
