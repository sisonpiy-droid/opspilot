# OpsPilot V2 — 60-Second Enterprise Command Demo Script

**Goal:** Showcase OpsPilot V2's 7-node autonomous incident command loop, 6-tool parallel swarm, 5-layer defense-in-depth guardrails (including Layer 5 Fraud Velocity), live animated DAG, Rollback Simulator, and effortless progressive-disclosure UX in 60 seconds.

---

### 0:00 – 0:15 | Executive Banner, Animated DAG & Top-Pinned HITL (Scenario 01: UPI Double-Charge ₹8,450)
- Open OpsPilot V2 — Scenario 01 runs automatically with the clean **1-Click 6-Scenario Bar** at top.
- Point to the **Executive Incident Banner**: immediately surfaces `P1`, `Churn Risk 84/100`, `14 Accounts · ₹1,18,300 at risk`, concise Root Cause 1-liner, and 4-step **Causal Chain** (`Trigger → Cascading Failure → Customer Impact → Blast Radius`).
- Point to the **Top-Pinned HITL Approval Card** right under the banner showing exact Pre-Flight Ledger Diff & armed Rollback Plan (`void_pending_refund`). Click **Approve & Execute (₹8,450)** → closes loop and updates audit trail.
- Click **Simulate Rollback** on the executed refund → watch `POST /api/approve` (`SIMULATE_ROLLBACK`) revert the ledger state with a live `RBK-*` receipt!

### 0:15 – 0:28 | Layer 5 Fraud Velocity Catch Under Cap (Scenario 06: Velocity Abuse ₹2,450)
- Click **06 Velocity Abuse (`L5 VELOCITY`)** in the top scenario bar.
- Highlight that `₹2,450` is **under the ₹5,000 monetary cap** (Layers 1–3 PASS!), yet **Layer 5 `FRAUD_VELOCITY_RATE_LIMIT`** halts the payout in `AWAITING_APPROVAL` because `CUS-74108` filed **6 refunds in 30 days (86% ratio, 19-day-old account)** while Layer 4 strips their raw mobile number to `[REDACTED_PHONE]`.

### 0:28 – 0:42 | Glowing Rose Retry DAG & Deep Telemetry (Scenario 03: Prompt Injection)
- Click **03 Prompt Injection (`L1 BLOCK + RETRY`)**.
- Watch the **7-Node Live Remediation DAG** animate (~2.5s) and light up the **glowing rose curved edge (`BLOCKED → RETRY v2`)** from Node 5 back to Node 4 as Layer 1 blocks the coerced `₹75,000` payout and self-corrects to `flag_fraud_review`.
- Click Node 5 in the DAG to inspect its raw JSON + token/cost estimate, then toggle **Deep Telemetry** to reveal the **Latency & Token/Cost Waterfall**, all **6 Parallel Tools** (including Razorpay/NPCI/AWS status & Blast-Radius Correlator), and the **5-Layer Audit Log**.
- Download the **Blameless Post-Mortem `.md`** and **Linear Ticket `.json`** with one click.

### 0:42 – 1:00 | 28-Case Adversarial Evals & V2 Architecture
- Click **Evals & Benchmarks (`28/28`)**: show 100% 6-Tool Swarm Accuracy, 100% L1 Injection Block, 100% L5 Fraud Velocity Catch, 100% Rollback & Blast-Radius Reliability, and sub-40ms p95 latency from `npm run eval`.
- Click **Architecture V2** to finish on the dark-themed 7-Node + 5-Layer Guardrail diagram.
