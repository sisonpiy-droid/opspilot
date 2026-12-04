'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { OutcomeRecord } from '@/lib/platform/types';

interface OutcomesSummary {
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

interface BusinessImpactCardProps {
  liveTicketCount?: number;
  preventedUnsafeCount?: number;
  recurringClustersCount?: number;
  shadowReportsCount?: number;
}

/**
 * Operational KPIs & Measured Impact Card — STRICT DATA POLICY (Ascension V3).
 * Displays ONLY real server-persisted operational KPIs from `/api/outcomes` and live
 * workspace telemetry. NEVER displays fabricated savings sliders or hypothetical ₹L/yr claims.
 */
export function BusinessImpactCard({
  liveTicketCount = 0,
  preventedUnsafeCount = 0,
  recurringClustersCount = 0,
  shadowReportsCount = 0,
}: BusinessImpactCardProps) {
  const [summary, setSummary] = useState<OutcomesSummary | null>(null);
  const [outcomes, setOutcomes] = useState<OutcomeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [logging, setLogging] = useState(false);
  const [showLogForm, setShowLogForm] = useState(false);

  const [category, setCategory] = useState('ticket-triage-aht');
  const [baselineMin, setBaselineMin] = useState('18');
  const [actualMin, setActualMin] = useState('6');
  const [expectedOutcome, setExpectedOutcome] = useState('');
  const [actualOutcome, setActualOutcome] = useState('');
  const [accepted, setAccepted] = useState(true);
  const [rework, setRework] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const loadOutcomes = useCallback(async () => {
    try {
      const res = await fetch('/api/outcomes', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        outcomes?: OutcomeRecord[];
        summary?: OutcomesSummary;
      };
      setOutcomes(json.outcomes ?? []);
      setSummary(json.summary ?? null);
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOutcomes();
  }, [loadOutcomes]);

  const handleLogOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expectedOutcome.trim() || !actualOutcome.trim()) return;
    setLogging(true);
    setFeedbackMsg(null);
    try {
      const res = await fetch('/api/outcomes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          metricBasis: 'measured',
          recommendationAccepted: accepted,
          reworkRequired: rework,
          baselineMinutes: Number(baselineMin) || undefined,
          actualMinutes: Number(actualMin) || undefined,
          expectedOutcome: expectedOutcome.trim(),
          actualOutcome: actualOutcome.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setExpectedOutcome('');
      setActualOutcome('');
      setShowLogForm(false);
      setFeedbackMsg('Recorded measured operational outcome to /api/outcomes.');
      await loadOutcomes();
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Failed to log outcome.');
    } finally {
      setLogging(false);
    }
  };

  const totalLogged = summary?.totalOutcomesLogged ?? 0;

  return (
    <section
      data-gsap-card
      className="rounded-[6px] border border-[#242934] bg-[#13161C]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#242934] px-4 py-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Measured Operational KPIs
            </h2>
            <code className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
              /api/outcomes
            </code>
            <span className="font-mono text-[10px] text-[#6E7685]">ZERO FABRICATED SAVINGS</span>
          </div>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Tracks real measured AHT / minutes recovered, recommendation acceptance, reopen/rework rate, recurring incidents, and blocked unsafe actions directly from the organisation outcome ledger.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLogForm((v) => !v)}
            className="rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3 py-1.5 font-mono text-[11px] font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA]"
          >
            {showLogForm ? 'Cancel' : '+ Record Outcome'}
          </button>
          <button
            type="button"
            onClick={() => void loadOutcomes()}
            className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-1.5 text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
            title="Refresh operational outcomes"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-4 p-4">
        {feedbackMsg && (
          <div className="rounded-[4px] border border-[#22C55E]/30 bg-[#090B0E] px-3 py-2 font-mono text-[11px] text-[#4ADE80]">
            {feedbackMsg}
          </div>
        )}

        {showLogForm && (
          <form
            onSubmit={(e) => void handleLogOutcome(e)}
            className="grid grid-cols-1 gap-3 rounded-[4px] border border-[#242934] bg-[#090B0E] p-4 sm:grid-cols-2"
          >
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-[#6E7685]">
                KPI Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
              >
                <option value="ticket-triage-aht">Ticket Triage AHT / SLA</option>
                <option value="unsafe-action-prevented">Prevented Unsafe Action</option>
                <option value="escalation-reduction">Reopen / Escalation Reduction</option>
                <option value="root-cause-recurrence">Recurring Incident Prevention</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#6E7685]">
                  Baseline Min
                </label>
                <input
                  type="number"
                  min={0}
                  value={baselineMin}
                  onChange={(e) => setBaselineMin(e.target.value)}
                  className="w-full rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#6E7685]">
                  Actual Min
                </label>
                <input
                  type="number"
                  min={0}
                  value={actualMin}
                  onChange={(e) => setActualMin(e.target.value)}
                  className="w-full rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
                />
              </div>
            </div>
            <input
              type="text"
              value={expectedOutcome}
              onChange={(e) => setExpectedOutcome(e.target.value)}
              placeholder="Expected operational outcome (e.g. Triage within 15m P1 SLA)"
              className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
            />
            <input
              type="text"
              value={actualOutcome}
              onChange={(e) => setActualOutcome(e.target.value)}
              placeholder="Observed actual outcome (e.g. Verified internal note synced in 6m)"
              className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
              <div className="flex items-center gap-4 text-xs text-[#A1A8B3]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                  />
                  Recommendation accepted
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={rework}
                    onChange={(e) => setRework(e.target.checked)}
                  />
                  Reopen / rework required
                </label>
              </div>
              <button
                type="submit"
                disabled={logging || !expectedOutcome.trim() || !actualOutcome.trim()}
                className="rounded-[4px] bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {logging ? 'Saving...' : 'Save Measured Outcome'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-2 divide-y divide-[#242934] rounded-[4px] border border-[#242934] bg-[#090B0E] lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          <div className="p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#6E7685]">
              <Clock className="h-3 w-3 text-[#60A5FA]" />
              Measured AHT Saved
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3F4F6] tabular-nums">
              {loading ? '—' : `${summary?.measuredMinutesRecovered ?? 0}m`}
            </div>
            <p className="mt-1 text-[11px] text-[#6E7685]">
              {summary?.measuredCount ?? 0} measured log(s)
            </p>
          </div>

          <div className="p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#6E7685]">
              <CheckCircle2 className="h-3 w-3 text-[#22C55E]" />
              Acceptance Rate
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3F4F6] tabular-nums">
              {summary?.acceptanceRatePct !== null && summary?.acceptanceRatePct !== undefined
                ? `${summary.acceptanceRatePct}%`
                : '—'}
            </div>
            <p className="mt-1 text-[11px] text-[#6E7685]">
              {totalLogged > 0
                ? `${summary?.acceptedRecommendations ?? 0} acc / ${summary?.rejectedRecommendations ?? 0} rej`
                : 'No outcomes logged'}
            </p>
          </div>

          <div className="p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#6E7685]">
              <TrendingUp className="h-3 w-3 text-[#F59E0B]" />
              Reopen / Rework
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3F4F6] tabular-nums">
              {summary?.reworkRatePct !== null && summary?.reworkRatePct !== undefined
                ? `${summary.reworkRatePct}%`
                : '—'}
            </div>
            <p className="mt-1 text-[11px] text-[#6E7685]">
              {totalLogged > 0 ? `${totalLogged} verified record(s)` : 'Awaiting outcomes'}
            </p>
          </div>

          <div className="p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#6E7685]">
              <ShieldAlert className="h-3 w-3 text-[#EF4444]" />
              Unsafe Blocked
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3F4F6] tabular-nums">
              {preventedUnsafeCount}
            </div>
            <p className="mt-1 text-[11px] text-[#6E7685]">
              {liveTicketCount} live · {shadowReportsCount} shadow
            </p>
          </div>

          <div className="p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#6E7685]">
              <ShieldCheck className="h-3 w-3 text-[#22C55E]" />
              Recurring Clusters
            </div>
            <div className="mt-1.5 font-mono text-xl font-semibold text-[#F3F4F6] tabular-nums">
              {recurringClustersCount}
            </div>
            <p className="mt-1 text-[11px] text-[#6E7685]">
              Org prevention engine
            </p>
          </div>
        </div>

        {totalLogged === 0 ? (
          <div className="rounded-[4px] border border-dashed border-[#242934] bg-[#090B0E] px-3.5 py-2.5 text-xs text-[#A1A8B3]">
            <strong className="font-medium text-[#F3F4F6]">Empty Ledger:</strong> Zero operational outcomes have been recorded for this organisation yet. Connect a helpdesk or upload real CSV/JSON tickets, run Shadow Mode, approve permitted non-financial actions, and record measured outcomes to populate verified KPIs.
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#6E7685]">
              Recent Measured Outcomes ({outcomes.length})
            </div>
            <div className="divide-y divide-[#242934] rounded-[4px] border border-[#242934] bg-[#090B0E]">
              {outcomes.slice(0, 4).map((o) => (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#4ADE80]">
                      {o.metricBasis}
                    </span>
                    <span className="ml-2 font-medium text-[#F3F4F6]">{o.category}</span>
                    <span className="ml-2 text-[#A1A8B3]">{o.actualOutcome}</span>
                  </div>
                  <span className="font-mono text-[10px] text-[#6E7685]">
                    {o.createdAt.slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {summary?.policyDisclosure && (
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#6E7685]">
            <Activity className="h-3 w-3 shrink-0" />
            <span>{summary.policyDisclosure}</span>
          </div>
        )}
      </div>
    </section>
  );
}
