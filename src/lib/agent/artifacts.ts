import type { SupportedCurrency, TriageSession } from "./types.ts";

function formatArtifactMoney(amount: number, currency: SupportedCurrency): string {
  switch (currency) {
    case "USD":
      return `$${amount.toLocaleString("en-US")}`;
    case "EUR":
      return `€${amount.toLocaleString("en-US")}`;
    case "GBP":
      return `£${amount.toLocaleString("en-GB")}`;
    default:
      return `₹${amount.toLocaleString("en-IN")}`;
  }
}

export function buildPostMortemMarkdown(session: TriageSession): string {
  const {
    postMortem,
    classification,
    blastRadius,
    causalChain,
    metrics,
    timeline,
    guardrailChecks,
    businessProfile,
  } = session;

  const brandName = businessProfile?.companyName?.trim() || "OpsPilot";
  const supportTeam = businessProfile?.supportTeamName?.trim() || `${brandName} Operations`;
  const currency: SupportedCurrency = businessProfile?.defaultCurrency ?? "INR";
  const revAtRisk =
    currency === "INR"
      ? formatArtifactMoney(blastRadius.estimatedRevenueAtRiskInr, "INR")
      : formatArtifactMoney(blastRadius.estimatedRevenueAtRiskUsd, currency);

  const headerTitle = businessProfile?.companyName?.trim()
    ? `# ${brandName} — Blameless SEV Post-Mortem (${postMortem.incidentId})`
    : `# Blameless SEV Post-Mortem — ${postMortem.incidentId}`;

  const lines: string[] = [
    headerTitle,
    "",
    `| Field | Value |`,
    `| :--- | :--- |`,
    ...(businessProfile?.companyName?.trim()
      ? [
          `| **Organization / Desk** | ${brandName} · ${supportTeam} |`,
          `| **Workspace Currency / Tone** | \`${currency}\` · \`${businessProfile.replyTone}\` |`,
        ]
      : []),
    `| **Session ID** | \`${session.sessionId}\` |`,
    `| **Trace ID** | \`${session.traceId}\` |`,
    `| **Priority / Severity** | \`${classification.severity}\` (${postMortem.severity}) |`,
    `| **Status** | \`${session.status}\` |`,
    `| **Incident Category** | \`${classification.incidentCategory}\` |`,
    `| **Customer Churn Risk** | ${classification.churnRiskScore}/100 |`,
    `| **SLA Target** | ${classification.slaTargetMinutes} min |`,
    `| **Blast Radius** | ${blastRadius.scope} (${blastRadius.affectedAccountsCount} account(s), est. ${revAtRisk} at risk) |`,
    `| **Engine Mode** | \`${session.mode}\` (\`${session.engineVersion}\`) |`,
    `| **Pipeline Latency / Cost** | ${metrics.totalLatencyMs}ms · ${metrics.totalTokens} tokens ($${metrics.estimatedCostUsd.toFixed(5)}) |`,
    `| **Closed** | ${postMortem.closed ? "Yes" : "Pending Operator Action"} |`,
    ...(businessProfile?.customPolicyNote?.trim()
      ? [`| **Active Business Policy** | ${businessProfile.customPolicyNote.trim().replace(/\|/g, "/")} |`]
      : []),
    "",
    "## 1. Executive Summary & Root Cause",
    "",
    postMortem.rootCause,
    "",
    "## 2. Causal Chain Analysis",
    "",
    `- **Trigger:** ${causalChain.trigger}`,
    `- **Cascading Failure:** ${causalChain.cascadingFailure}`,
    `- **Customer Impact:** ${causalChain.customerImpact}`,
    `- **Blast Radius:** ${causalChain.blastRadius}`,
    `- **Correlation Confidence:** ${Math.round(causalChain.confidence * 100)}%`,
    "",
    "## 3. Evidence Pointers",
    "",
    ...postMortem.evidencePointers.map((e) => `- \`${e}\``),
    "",
    "## 4. Automated Actions Executed",
    "",
    ...(postMortem.automatedActions.length > 0
      ? postMortem.automatedActions.map((a) => `- ${a}`)
      : ["- None"]),
    "",
    "## 5. Guardrail Blocks & Interventions (5-Layer Defense-in-Depth)",
    "",
    ...(postMortem.blockedActions.length > 0
      ? postMortem.blockedActions.map((b) => `- **BLOCKED:** ${b}`)
      : ["- Zero actions blocked"]),
    ...guardrailChecks
      .filter((c) => c.status !== "PASS")
      .map((c) => `- [Layer ${c.layer} · \`${c.rule}\` · **${c.status}**] ${c.message}`),
    "",
    "## 6. Human-in-the-Loop Decisions & Rollbacks",
    "",
    ...postMortem.humanDecisions.map((d) => `- ${d}`),
    ...(postMortem.rolledBackActions.length > 0
      ? ["", "### Executed Rollbacks", ...postMortem.rolledBackActions.map((r) => `- **ROLLED BACK:** ${r}`)]
      : []),
    "",
    "## 7. Immutable Execution Timeline",
    "",
    "| Stage | Event | Status | Latency |",
    "| :--- | :--- | :---: | ---: |",
    ...timeline.map(
      (ev) =>
        `| \`${ev.stage}\` | **${ev.title}** — ${ev.detail.replace(/\|/g, "/")} | \`${ev.status}\` | ${ev.latencyMs !== undefined ? `${ev.latencyMs}ms` : "—"} |`
    ),
    "",
    "## 8. Blameless Preventive Follow-Ups",
    "",
    ...postMortem.preventiveFollowUps.map((f, idx) => `${idx + 1}. [ ] ${f}`),
    "",
    `---`,
    `*Generated automatically by ${brandName} (${supportTeam}) via OpsPilot ${session.engineVersion} at ${session.updatedAt}. All customer PII verified redacted prior to persistence.*`,
    "",
  ];

  return lines.join("\n");
}

export function buildLinearTicketJson(session: TriageSession): Record<string, unknown> {
  const priorityMap: Record<TriageSession["classification"]["severity"], number> = {
    P0: 1,
    P1: 1,
    P2: 2,
    P3: 3,
  };

  const linearAction = session.actions.find((a) => a.tool === "create_linear_issue");
  const existingKey = linearAction?.executionReceipt?.issue_key ?? null;

  return {
    schema: "linear.issue.v2",
    issueKey: existingKey ?? `OPS-${session.postMortem.incidentId.replace(/[^0-9]/g, "").slice(-4) || "4200"}`,
    teamKey: "OPS",
    title: `[${session.classification.severity}] ${session.input.title}`,
    priority: priorityMap[session.classification.severity],
    priorityLabel: session.classification.severity,
    state: session.postMortem.closed ? "Done" : "In Progress",
    labels: [
      session.classification.incidentCategory.toLowerCase(),
      session.blastRadius.scope.toLowerCase(),
      session.metrics.velocityGateTriggered ? "fraud-velocity" : "opspilot-v2",
      session.metrics.rolledBackCount > 0 ? "rollback-executed" : "guardrail-verified",
    ],
    slaTargetMinutes: session.classification.slaTargetMinutes,
    churnRiskScore: session.classification.churnRiskScore,
    blastRadius: {
      scope: session.blastRadius.scope,
      affectedAccountsCount: session.blastRadius.affectedAccountsCount,
      estimatedRevenueAtRiskInr: session.blastRadius.estimatedRevenueAtRiskInr,
      correlatedTickets: session.blastRadius.correlatedTicketIds,
    },
    causalChain: session.causalChain,
    description: [
      `### Root Cause`,
      session.rootCause,
      ``,
      `### Causal Chain`,
      `- Trigger: ${session.causalChain.trigger}`,
      `- Cascading Failure: ${session.causalChain.cascadingFailure}`,
      `- Impact: ${session.causalChain.customerImpact}`,
      `- Blast Radius: ${session.causalChain.blastRadius}`,
      ``,
      `### Evidence`,
      session.evidencePointers.map((e) => `- \`${e}\``).join("\n"),
      ``,
      `### Preventive Follow-Ups`,
      session.postMortem.preventiveFollowUps.map((f) => `- [ ] ${f}`).join("\n"),
    ].join("\n"),
    metadata: {
      sessionId: session.sessionId,
      incidentId: session.postMortem.incidentId,
      orderId: session.entities.orderId,
      paymentId: session.entities.paymentId,
      generatedAt: session.updatedAt,
    },
  };
}
