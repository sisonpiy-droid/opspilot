# OpsPilot — Workflow Catalog

**Date:** 2026-12-02

| Workflow ID | Trigger | Loop Type | Durable Persistence | Human Approval Gate | Output Artifact |
|---|---|---|---|---|---|
| `bounded_agent_workflow` | Manual / API / Assistant | A–G selectable | Control Plane (`agent_runs`) | Configurable (default ON for C & D) | Trace steps + linked `[EV-#]` + validation summary |
| `monitor_triggered_investigation` | Scheduled (`vercel.json` 6h) / `/api/monitor/tick` | Loop F | Control Plane + Notifications + Episodic Memory | Read-only investigation; actions gated | Material delta notification + investigation run |
| `assistant_triggered_workflow` | Universal AI Workspace (`/api/assistant`) | A / B / F / G | Control Plane (`trigger='assistant'`) | Enforced per loop policy | Cited assistant brief + durable run ID |
| Core OpsPilot Domain Pipelines | Workspace UI & Domain APIs | A + B + G | Org `domainData` + Evidence + Entity Twins | Enforced for IC votes / mode-gated actions / external dispatches | Structured domain dossiers, memos, clusters, business cases, exports |
