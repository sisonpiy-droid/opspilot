# OpsPilot — Bounded Agentic Loops (Loops A–G)

**Date:** 2026-12-02

## Loop State Machine (`src/lib/platform/controlPlane.ts`)
```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running
  running --> awaiting_approval: Approval Gate Triggered
  running --> paused: Operator Pause
  paused --> queued: Operator Resume
  awaiting_approval --> queued: Partner/Admin Approve
  awaiting_approval --> cancelled: Partner/Admin Reject
  running --> dead_letter: Transient Failure
  dead_letter --> queued: Operator Retry DLQ
  running --> completed: Objective Satisfied Within Budget
  running --> cancelled: Operator Cancel
```

## Implemented Loops & Termination Guards
| Loop | Purpose | Hard Bounds | Human Approval Policy |
|---|---|---|---|
| **Loop A: Research** | Observe -> retrieve org memory -> detect gaps -> harvest -> audit contradictions -> update twin | `maxIterations <= 4`, `maxElapsedMs <= 30s`, `maxToolCalls <= 12` | Optional |
| **Loop B: Adversarial Reasoning** | Draft -> Critic challenge -> counter-explanation -> evidence reconciliation -> revise | Bounded convergence iterations | Required before capital/policy commitment |
| **Loop C: Decision** | Enumerate alternatives (incl. no-action) -> model downside -> recommend | Bounded | **Enforced (`awaiting_approval`, Partner/Admin RBAC)** |
| **Loop D: Execution** | Verify permissions -> execute authorised action -> verify result -> audit log | `idempotencyKey` dedup + `maxRetries = 2` | **Enforced** |
| **Loop E: Outcome Learning** | Record expected vs actual outcome + user correction -> episodic memory | Never auto-mutates production code/policies | Human confirms procedural updates |
| **Loop F: Continuous Monitoring** | Poll authorised sources -> SHA-256 dedup -> materiality >= 60 -> downstream run + alert | Cron 6h (`vercel.json`) + bounded delta dispatch | Automatic read-only; downstream writes gated |
| **Loop G: Self-Evaluation** | Audit claim support, numerical accuracy, stale/circular citations -> log uncertainty | Bounded single/dual refinement | Escalates unresolved uncertainty |
