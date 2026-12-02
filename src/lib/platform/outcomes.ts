// Project Ascension — Outcome Learning Loop (Loop E) & Measured Business Impact Ledger
// Strictly separates measured outcomes, user-reported outcomes, estimates, and hypotheticals.
// Never automatically equates capacity recovered with cash savings or mutates core policies.

import crypto from 'node:crypto';
import { appendAuditLog, loadPlatformState, mutatePlatformState } from './store';
import type { MetricBasis, OutcomeRecord, RequestPrincipal } from './types';

export interface ImpactSummary {
  totalOutcomesLogged: number;
  measuredCount: number;
  userReportedCount: number;
  estimatedCount: number;
  hypotheticalCount: number;
  acceptedRecommendations: number;
  rejectedRecommendations: number;
  acceptanceRatePct: number | null;
  reworkRatePct: number | null;
  measuredMinutesRecovered: number;
  estimatedMinutesRecovered: number;
  correctionCount: number;
  policyDisclosure: string;
}

export function computeImpactSummary(records: OutcomeRecord[]): ImpactSummary {
  const measuredCount = records.filter((r) => r.metricBasis === 'measured').length;
  const userReportedCount = records.filter((r) => r.metricBasis === 'user_reported').length;
  const estimatedCount = records.filter((r) => r.metricBasis === 'estimated').length;
  const hypotheticalCount = records.filter((r) => r.metricBasis === 'hypothetical').length;

  const decided = records.filter((r) => typeof r.recommendationAccepted === 'boolean');
  const acceptedRecommendations = decided.filter((r) => r.recommendationAccepted === true).length;
  const rejectedRecommendations = decided.filter((r) => r.recommendationAccepted === false).length;
  const acceptanceRatePct =
    decided.length > 0 ? Number(((acceptedRecommendations / decided.length) * 100).toFixed(1)) : null;

  const reworkCount = records.filter((r) => r.reworkRequired).length;
  const reworkRatePct =
    records.length > 0 ? Number(((reworkCount / records.length) * 100).toFixed(1)) : null;

  let measuredMinutesRecovered = 0;
  let estimatedMinutesRecovered = 0;
  for (const r of records) {
    if (typeof r.baselineMinutes === 'number' && typeof r.actualMinutes === 'number') {
      const saved = Math.max(0, r.baselineMinutes - r.actualMinutes);
      if (r.metricBasis === 'measured') measuredMinutesRecovered += saved;
      else estimatedMinutesRecovered += saved;
    }
  }

  const correctionCount = records.filter((r) => Boolean(r.userCorrection?.trim())).length;

  return {
    totalOutcomesLogged: records.length,
    measuredCount,
    userReportedCount,
    estimatedCount,
    hypotheticalCount,
    acceptedRecommendations,
    rejectedRecommendations,
    acceptanceRatePct,
    reworkRatePct,
    measuredMinutesRecovered: Math.round(measuredMinutesRecovered),
    estimatedMinutesRecovered: Math.round(estimatedMinutesRecovered),
    correctionCount,
    policyDisclosure:
      'Capacity recovered (minutes) is reported separately from cash savings. Measured logs are never blended with estimates or hypothetical projections.',
  };
}

export async function listOutcomesForOrg(
  principal: RequestPrincipal
): Promise<{ outcomes: OutcomeRecord[]; summary: ImpactSummary }> {
  const state = await loadPlatformState();
  const orgOutcomes = state.outcomes.filter((o) => o.orgId === principal.orgId);
  return {
    outcomes: orgOutcomes,
    summary: computeImpactSummary(orgOutcomes),
  };
}

export async function recordOutcomeAndFeedback(
  principal: RequestPrincipal,
  input: {
    runId?: string;
    entityId?: string;
    category: string;
    metricBasis: MetricBasis;
    recommendationAccepted?: boolean;
    reworkRequired?: boolean;
    baselineMinutes?: number;
    actualMinutes?: number;
    expectedOutcome: string;
    actualOutcome: string;
    userCorrection?: string;
    suggestedImprovement?: string;
  }
): Promise<OutcomeRecord> {
  if (!input.expectedOutcome.trim() || !input.actualOutcome.trim()) {
    throw new Error('Both expectedOutcome and actualOutcome are required.');
  }

  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    const record: OutcomeRecord = {
      id: `out_${crypto.randomBytes(5).toString('hex')}`,
      orgId: principal.orgId,
      runId: input.runId,
      entityId: input.entityId,
      category: input.category.trim() || 'workflow-outcome',
      metricBasis: input.metricBasis,
      recommendationAccepted: input.recommendationAccepted,
      reworkRequired: Boolean(input.reworkRequired),
      baselineMinutes: input.baselineMinutes,
      actualMinutes: input.actualMinutes,
      expectedOutcome: input.expectedOutcome.trim(),
      actualOutcome: input.actualOutcome.trim(),
      userCorrection: input.userCorrection?.trim() || undefined,
      suggestedImprovement: input.suggestedImprovement?.trim() || undefined,
      recordedBy: principal.email,
      createdAt: now,
    };

    state.outcomes.unshift(record);

    // Loop E: Preserve explicit user correction in episodic memory for future human-approved review.
    // NEVER auto-mutates production code, permissions, or core policies.
    if (record.userCorrection) {
      state.memories.unshift({
        id: `mem_fb_${crypto.randomBytes(4).toString('hex')}`,
        orgId: principal.orgId,
        layer: 'episodic',
        entityId: record.entityId,
        title: `Outcome Correction (${record.category})`,
        content: `Expected: ${record.expectedOutcome} | Actual: ${record.actualOutcome} | User Correction: ${record.userCorrection}`,
        tags: ['outcome-feedback', record.category, record.metricBasis],
        sourceRef: `outcome:${record.id}`,
        immutableOriginal: true,
        createdBy: principal.userId,
        createdAt: now,
      });
    }

    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'outcome.recorded',
      resourceType: 'outcome',
      resourceId: record.id,
      details: {
        metricBasis: record.metricBasis,
        accepted: record.recommendationAccepted,
        hasCorrection: Boolean(record.userCorrection),
      },
    });
    return record;
  });
}

export function buildMonthlyImpactReportMarkdown(
  orgName: string,
  appName: string,
  outcomes: OutcomeRecord[],
  summary: ImpactSummary
): string {
  const lines = [
    `# ${appName} — Monthly Business Impact & Outcome Report`,
    `**Organisation:** ${orgName}`,
    `**Generated:** ${new Date().toISOString()}`,
    '',
    '## Executive Impact Summary (Epistemically Separated)',
    `- **Total Logged Outcomes:** ${summary.totalOutcomesLogged}`,
    `- **Measured Outcomes:** ${summary.measuredCount} | **User-Reported:** ${summary.userReportedCount} | **Estimated:** ${summary.estimatedCount} | **Hypothetical:** ${summary.hypotheticalCount}`,
    `- **Recommendation Acceptance Rate:** ${summary.acceptanceRatePct !== null ? `${summary.acceptanceRatePct}%` : 'Insufficient data'} (${summary.acceptedRecommendations} accepted / ${summary.rejectedRecommendations} rejected)`,
    `- **Rework Rate:** ${summary.reworkRatePct !== null ? `${summary.reworkRatePct}%` : 'Insufficient data'}`,
    `- **Measured Analyst/Operator Time Recovered:** ${summary.measuredMinutesRecovered} minutes (${(summary.measuredMinutesRecovered / 60).toFixed(1)} hrs)`,
    `- **Estimated Time Recovered (Separate):** ${summary.estimatedMinutesRecovered} minutes`,
    `- **User Corrections Captured for Learning Loop E:** ${summary.correctionCount}`,
    '',
    `> **Methodology Note:** ${summary.policyDisclosure}`,
    '',
    '## Recorded Outcomes Ledger',
    ...outcomes.slice(0, 25).map(
      (o) =>
        `- **[${o.metricBasis.toUpperCase()}] ${o.category}** (${o.createdAt.slice(0, 10)}) — Expected: ${o.expectedOutcome} → Actual: ${o.actualOutcome}${o.userCorrection ? ` | Correction: ${o.userCorrection}` : ''}`
    ),
  ];
  return lines.join('\n');
}
