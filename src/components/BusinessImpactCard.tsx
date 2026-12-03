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
      className="rounded-xl border border-emerald-500/20 bg-[#0B1116] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            <Activity className="h-3 w-3" />
            Measured Operational KPIs · /api/outcomes
          </span>
          <h2 className="mt-2 font-display text-lg font-bold tracking-tight text-white">
            Verified Support Operations Impact (Zero Fabricated Savings)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Tracks real measured AHT / minutes recovered, recommendation acceptance, reopen/rework rate, recurring incidents, and prevented unsafe actions directly from your organisation&apos;s outcome ledger.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLogForm((v) => !v)}
            className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            {showLogForm ? 'Cancel' : '+ Record Measured Outcome'}
          </button>
          <button
            type="button"
            onClick={() => void loadOutcomes()}
            className="rounded-md border border-slate-800 bg-[#05080B] p-1.5 text-slate-400 transition hover:border-emerald-500/35 hover:text-slate-100"
            title="Refresh operational outcomes"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="mt-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 font-mono text-[11px] text-emerald-300">
          {feedbackMsg}
        </div>
      )}

      {showLogForm && (
        <form
          onSubmit={(e) => void handleLogOutcome(e)}
          className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-800 bg-[#05080B] p-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase text-slate-400">
              KPI Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="ticket-triage-aht">Ticket Triage AHT / SLA</option>
              <option value="unsafe-action-prevented">Prevented Unsafe Action</option>
              <option value="escalation-reduction">Reopen / Escalation Reduction</option>
              <option value="root-cause-recurrence">Recurring Incident Prevention</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-slate-400">
                Baseline Min
              </label>
              <input
                type="number"
                min={0}
                value={baselineMin}
                onChange={(e) => setBaselineMin(e.target.value)}
                className="w-full rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-slate-400">
                Actual Min
              </label>
              <input
                type="number"
                min={0}
                value={actualMin}
                onChange={(e) => setActualMin(e.target.value)}
                className="w-full rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100"
              />
            </div>
          </div>
          <input
            type="text"
            value={expectedOutcome}
            onChange={(e) => setExpectedOutcome(e.target.value)}
            placeholder="Expected operational outcome (e.g. Triage within 15m P1 SLA)"
            className="rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500"
          />
          <input
            type="text"
            value={actualOutcome}
            onChange={(e) => setActualOutcome(e.target.value)}
            placeholder="Observed actual outcome (e.g. Verified internal note synced in 6m)"
            className="rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <div className="flex items-center gap-4 text-xs text-slate-300">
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
              className="rounded-md bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {logging ? 'Saving...' : 'Save Measured Outcome'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
            <Clock className="h-3.5 w-3.5 text-cyan-400" />
            Measured AHT Saved
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-cyan-400 tabular-nums">
            {loading ? '—' : `${summary?.measuredMinutesRecovered ?? 0}m`}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary?.measuredCount ?? 0} measured log(s) · capacity only
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Acceptance Rate
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {summary?.acceptanceRatePct !== null && summary?.acceptanceRatePct !== undefined
              ? `${summary.acceptanceRatePct}%`
              : '—'}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {totalLogged > 0
              ? `${summary?.acceptedRecommendations ?? 0} accepted / ${summary?.rejectedRecommendations ?? 0} rejected`
              : 'No outcomes logged yet'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
            Reopen / Rework
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {summary?.reworkRatePct !== null && summary?.reworkRatePct !== undefined
              ? `${summary.reworkRatePct}%`
              : '—'}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {totalLogged > 0 ? `${totalLogged} verified record(s)` : 'Awaiting verified outcomes'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
            Unsafe Actions Blocked
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-rose-400 tabular-nums">
            {preventedUnsafeCount}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {liveTicketCount} live ticket(s) · {shadowReportsCount} shadow report(s)
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Recurring Clusters
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-100 tabular-nums">
            {recurringClustersCount}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Tracked in org prevention engine
          </p>
        </div>
      </div>

      {totalLogged === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-800 bg-[#05080B]/70 px-4 py-3 text-xs text-slate-400">
          <strong className="text-slate-200">Honest Empty State:</strong> Zero operational outcomes have been recorded for this organisation yet. Connect a helpdesk or upload real CSV/JSON tickets, run Shadow Mode, approve permitted non-financial actions, and log measured ticket outcomes to populate verified SLA, AHT, and reopen KPIs.
        </div>
      ) : (
        <div className="mt-4 space-y-1.5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
            Recent Measured Outcomes ({outcomes.length})
          </div>
          {outcomes.slice(0, 4).map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800/80 bg-[#05080B] px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-emerald-300">
                  {o.metricBasis}
                </span>
                <span className="ml-2 font-medium text-slate-200">{o.category}</span>
                <span className="ml-2 text-slate-400">{o.actualOutcome}</span>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                {o.createdAt.slice(0, 10)}
              </span>
            </div>
          ))}
        </div>
      )}

      {summary?.policyDisclosure && (
        <div className="mt-3 font-mono text-[10px] text-slate-500">
          {summary.policyDisclosure}
        </div>
      )}
    </section>
  );
}
