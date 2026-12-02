# OpsPilot — Security, Privacy & Tenant Isolation Controls

**Date:** 2026-12-02

## Verified Security Controls
- **Authentication:** Salted `crypto.scryptSync` password hashing with `crypto.timingSafeEqual` verification; HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production). Zero credentials stored in frontend code or `localStorage`.
- **Multi-Tenant Isolation:** Every server read/write/search/export filters strictly on server-resolved `principal.orgId`. Verified by automated cross-tenant isolation tests (`0%` cross-org leakage across memory, evidence, runs, and domain records).
- **Resource-Level RBAC & Restricted Rooms:** Roles `admin > partner > analyst > viewer`. Confidential resources tagged with `restrictedRoomId` (e.g., `room_ic_confidential`) are inaccessible to unauthorized roles across API responses, hybrid memory retrieval, and assistant citations.
- **SSRF & Webhook Hardening:** Strict URL validation blocking loopback, private IPv4/IPv6 ranges, cloud metadata endpoints, and non-HTTP(S) protocols, plus HMAC-SHA256 webhook signing.
- **Prompt Injection & Output Sanitization:** External documents isolated as untrusted data; HTML exports escape XSS payloads; CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`).
- **HTTP Security Headers (`next.config.*`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **Audit Trails & Data Lifecycle:** Immutable `auditLogs` per org, JSON tenant export (`GET /api/org?export=1`), retention configuration, and admin-confirmed deletion (`DELETE /api/org?confirm=PURGE_ORG_DATA`).
