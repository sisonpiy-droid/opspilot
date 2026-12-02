# OpsPilot — API Reference

**Date:** 2026-12-02  
**Total Server Endpoints:** 18

| Route | HTTP Methods | Auth & Tenant Scope |
|---|---|---|
| `/api/approve` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/assistant` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/auth/login` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/auth/logout` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/auth/me` | `GET` | Tenant-scoped via `resolvePrincipal` |
| `/api/auth/register` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/control-plane/runs` | `GET, POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/control-plane/runs/[id]` | `PATCH` | Tenant-scoped via `resolvePrincipal` |
| `/api/evidence` | `GET, POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/health` | `GET` | Tenant-scoped via `resolvePrincipal` |
| `/api/memory` | `GET, POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/monitor/tick` | `GET, POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/org` | `GET, POST, DELETE` | Tenant-scoped via `resolvePrincipal` |
| `/api/outcomes` | `GET, POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/prevention` | `GET, POST, PATCH` | Tenant-scoped via `resolvePrincipal` |
| `/api/test-model` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/triage` | `POST` | Tenant-scoped via `resolvePrincipal` |
| `/api/webhook` | `POST` | Tenant-scoped via `resolvePrincipal` |

## Authentication & Error Contract
- Session cookie: `ascension_sid_opspilot` (`HttpOnly`, `SameSite=Lax`, HMAC-SHA256 signed).
- Malformed JSON payloads return structured `HTTP 400` (`{"error": "Invalid JSON request body."}`), never unhandled `HTTP 500`.
- RBAC violations (e.g., Analyst attempting invite, approval, or restricted room access) return `HTTP 403`.
- Org data export: `GET /api/org?export=1`. Admin-confirmed retention purge: `DELETE /api/org?confirm=PURGE_ORG_DATA`.
