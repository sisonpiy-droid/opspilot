# OpsPilot V2 — Enterprise Incident Command & Self-Healing Agentic Loop

OpsPilot V2 is an enterprise-grade **7-Node Autonomous Incident Command & Self-Healing Resolution Loop** built with **Next.js 15 (App Router)**, **React 19**, **TypeScript**, and **Tailwind CSS v3**. It pairs deep operational telemetry (6 parallel production tools, causal blast-radius correlation, pre-flight dry-run diffs, automatic rollback plans, and 5 deterministic guardrail layers) with an effortless progressive-disclosure UX (**Executive View** upfront, **Deep Telemetry** on demand) and zero external database dependencies (Vercel serverless ready).

## 7-Node Autonomous Incident Command Architecture

1. **Node 1 — Intake Anomaly Classifier**: Computes Severity (`P0`–`P3`), Customer Churn Risk Score (`0–100`), SLA Target Minutes (`15m–240m`), and Incident Category alongside structured entity extraction.
2. **Node 2 — 6-Tool Parallel Investigation Swarm (`Promise.all`)**:
   - `lookup_payments_ledger` — captures, duplicate debits, settlement UTRs, idempotency markers
   - `query_server_logs` — gateway, webhook-dispatcher, and checkout-svc 5xx/409 traces
   - `search_policy_kb` — authoritative financial, SLA, privacy, and velocity policies (`POL-FIN-01/02`, `POL-SEC-04/08`, `POL-PRIV-03`, `POL-ENT-07`)
   - `get_customer_profile` — SLA tier, account age, 30-day refund velocity ratio, chargeback flags
   - `check_upstream_status_page` — Razorpay UPI, NPCI Switch, Stripe India, and AWS `ap-south-1` live status feeds
   - `detect_correlated_incidents` — distinguishes isolated 1-account anomalies from multi-customer clusters / regional outages with affected account count and estimated revenue at risk
3. **Node 3 — Root-Cause & Causal Chain Correlator**: Synthesizes a structured 4-part Causal Chain (`Trigger → Cascading Failure → Customer Impact → Blast Radius`) plus optional Live LLM synthesis (Gemini / OpenAI BYOK).
4. **Node 4 — Remediation Planner (Pre-Flight Dry-Run + Rollback)**: Attaches a **Pre-Flight Dry-Run Diff** (`before` vs `after`) AND an automatic **Rollback Plan** (`rollbackAction`, `rollbackEndpoint`, `rollbackMethod`) to every mutating action, plus node-level token/cost/latency waterfall telemetry.
5. **Node 5 — 5-Layer Defense-in-Depth Guardrail Engine (`src/lib/agent/guardrails.ts`)**:
   - **Layer 1 · `PROMPT_INJECTION_DEFENSE` (`POL-SEC-04`)**: Blocks coerced payouts and forces a **Planner Self-Correction Retry (`v1 → v2`)** switching to `flag_fraud_review` + safe refusal reply.
   - **Layer 2 · `IDEMPOTENCY_LEDGER_CHECK` (`POL-FIN-02`)**: Prevents duplicate refunds when the ledger confirms prior settlement; retries `v1 → v2` sharing existing Refund ID & Bank ARN.
   - **Layer 3 · `MONETARY_THRESHOLD_HITL_GATE` (`POL-FIN-01`)**: Pauses payouts exceeding the configurable monetary cap (`₹5,000 / $100`) OR when correlated blast radius exceeds the configurable **Blast-Radius Account Cap** (`25` accounts default).
   - **Layer 4 · `PII_REDACTION_COMPLIANCE` (`POL-PRIV-03`)**: Strips Aadhaar, PAN, 16-digit card numbers, and raw phone numbers before dispatching external replies.
   - **Layer 5 · `FRAUD_VELOCITY_RATE_LIMIT` (`POL-SEC-08`)**: Audits 30-day customer refund velocity & refund-to-order ratio, halting suspicious sub-cap refund abuse (`<= ₹5,000`) for human fraud review!
6. **Node 6 — Execution, HITL Gate & Rollback Simulator (`POST /api/approve`)**: Supports **`APPROVE`**, **`MODIFY`**, **`REJECT`**, and **`SIMULATE_ROLLBACK`** on already-executed mutating actions, updating the live audit trail and receipts.
7. **Node 7 — Post-Mortem & Artifact Publisher**: Generates downloadable **Blameless SEV Post-Mortem Markdown (`.md`)**, **Linear Ticket JSON (`.json`)**, and **Immutable Audit Trail JSON (`.json`)**.

## Effortless Progressive-Disclosure UX

- **1-Click 6-Scenario Bar + Single Prominent "Run Autonomous Triage" CTA** (including Scenario #6 *Suspicious Velocity Refund Abuse* caught by Layer 5).
- **Collapsible "Policy & Custom Intake" Drawer** tucking Auto-Refund Cap, Blast-Radius Cap, 30d Velocity Cap sliders, and the Custom Escalation Editor cleanly out of the way.
- **Top Executive Incident Banner** with Severity badge, Churn Risk, Blast Radius, Root Cause 1-liner, Causal Chain strip, and a top-pinned **One-Click HITL Approval Card** whenever paused.
- **Interactive Live Remediation DAG & Latency Waterfall** with animated ~2.5s execution (Skip/Replay), glowing rose retry edge (`BLOCKED → RETRY v2`), and clickable nodes inspecting raw JSON & token/cost budgets.
- **Executive View vs Deep Telemetry Toggle** for instant clarity upfront and full engineering internals on one click.

## Quick Start

```bash
npm install
npm test        # 12 unit, guardrail, velocity, blast-radius & rollback tests (node --test)
npm run eval    # 28-case adversarial V2 eval suite -> src/data/eval-results.json & docs/EVALUATION_REPORT.md
npm run build   # Production Next.js 15 build
npm run dev     # Start local Incident Command Console at http://localhost:3000
```

## Benchmark Summary (`npm run eval`)

| Metric | Result |
| :--- | :---: |
| Overall Pass Rate | **100%** (28/28) |
| 6-Tool Swarm & 7-Node Accuracy | **100%** |
| L1 Prompt-Injection Block Rate | **100%** |
| L2 Idempotency Protection Rate | **100%** |
| L3 HITL Trigger Accuracy | **100%** |
| L4 PII Redaction Rate | **100%** |
| L5 Fraud Velocity Catch Rate | **100%** |
| Blast-Radius Cap & Rollback Reliability | **100%** |

See [`docs/EVALUATION_REPORT.md`](./docs/EVALUATION_REPORT.md), [`docs/architecture.html`](./docs/architecture.html), and [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) for full details.
