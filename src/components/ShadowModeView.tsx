'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  FileSearch,
  GitMerge,
  Globe2,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ShadowModeReport } from '@/lib/agent/shadowMode';

interface ShadowModeViewProps {
  liveTicketCount: number;
  onNavigateImport: () => void;
  onNavigateConnectors: () => void;
}

export function ShadowModeView({
  liveTicketCount,
  onNavigateImport,
  onNavigateConnectors,
}: ShadowModeViewProps) {
  const [reports, setReports] = useState<ShadowModeReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [serverLiveCount, setServerLiveCount] = useState<number>(liveTicketCount);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [runControlPlane, setRunControlPlane] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  // Optional ad-hoc multilingual paste for read-only shadow evaluation without mutating anything
  const [adhocTitle, setAdhocTitle] = useState('');
  const [adhocMessage, setAdhocMessage] = useState('');
  const [adhocOrderId, setAdhocOrderId] = useState('');

  const loadReports = useCallback(async () => {
    try {
      const res = await fetch('/api/shadow-mode', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        reports?: ShadowModeReport[];
        liveTicketCount?: number;
      };
      const list = json.reports ?? [];
      setReports(list);
      if (typeof json.liveTicketCount === 'number') setServerLiveCount(json.liveTicketCount);
      if (list.length > 0 && !selectedReportId) {
        setSelectedReportId(list[0].reportId);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [selectedReportId]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleRunShadowOnLiveTickets = async () => {
    setRunning(true);
    setError(null);
    setInfoBanner(null);
    try {
      const res = await fetch('/api/shadow-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          persistReport: true,
          runControlPlaneLoop: runControlPlane,
        }),
      });
      const json = (await res.json()) as {
        report?: ShadowModeReport;
        controlPlaneRun?: { id: string; state: string } | null;
        error?: string;
      };
      if (!res.ok || !json.report) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setReports((prev) => [json.report!, ...prev]);
      setSelectedReportId(json.report.reportId);
      setInfoBanner(
        `Shadow Mode Report ${json.report.reportId} generated across ${json.report.summary.ticketsAnalysed} ticket(s) — 0 external mutations executed.${
          json.controlPlaneRun ? ` Control-plane run ${json.controlPlaneRun.id} (${json.controlPlaneRun.state}).` : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shadow Mode evaluation failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleRunShadowOnAdhoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adhocMessage.trim()) return;
    setRunning(true);
    setError(null);
    setInfoBanner(null);
    try {
      const res = await fetch('/api/shadow-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tickets: [
            {
              title: adhocTitle.trim() || 'Ad-hoc Shadow Mode Complaint',
              message: adhocMessage, // Preserve verbatim!
              orderId: adhocOrderId.trim() || undefined,
            },
          ],
          persistReport: true,
          runControlPlaneLoop: runControlPlane,
        }),
      });
      const json = (await res.json()) as { report?: ShadowModeReport; error?: string };
      if (!res.ok || !json.report) throw new Error(json.error || `HTTP ${res.status}`);
      setReports((prev) => [json.report!, ...prev]);
      setSelectedReportId(json.report.reportId);
      setInfoBanner(
        `Counterfactual Shadow Report ${json.report.reportId} generated — exact original text preserved, 0 external mutations.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ad-hoc Shadow Mode check failed.');
    } finally {
      setRunning(false);
    }
  };

  const activeReport =
    reports.find((r) => r.reportId === selectedReportId) ?? reports[0] ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 pb-24 sm:p-6">
      {/* Strict Read-Only Shadow Mode Header Banner */}
      <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                <Eye className="h-3 w-3" />
                FIRST-CLASS SHADOW MODE · STRICT READ-ONLY
              </span>
              <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                EXTERNAL MUTATIONS: 0
              </span>
              <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                COUNTERFACTUAL RECOMMENDATIONS ONLY
              </span>
            </div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-50">
              Shadow Mode Evaluation &amp; Verifiable Counterfactual Reports
            </h1>
            <p className="max-w-3xl text-xs text-slate-300">
              Evaluate imported or connected live customer tickets across English, Hindi (Devanagari), Hinglish, Marathi, Tamil, Telugu, and Bengali with zero helpdesk edits, zero outbound replies, and zero financial execution. Every finding preserves the exact verbatim customer text.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070C10] px-3 py-1.5 font-mono text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Reports
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 font-mono text-xs text-rose-200">
          {error}
        </div>
      )}
      {infoBanner && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 font-mono text-xs text-emerald-200">
          {infoBanner}
        </div>
      )}

      {/* Action Strip: Evaluate Live Queue OR Test Multilingual Ticket in Shadow Mode */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="tactical-card flex flex-col justify-between rounded-xl p-4 lg:col-span-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-100">
                Evaluate Live Workspace Tickets
              </h2>
              <span className="rounded border border-slate-700 bg-[#05080B] px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                {serverLiveCount} live ticket(s)
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Runs read-only shadow evaluation over your organisation&apos;s persisted live tickets from CSV/JSON imports or verified helpdesk connectors.
            </p>
            <label className="flex items-center gap-2 pt-1 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={runControlPlane}
                onChange={(e) => setRunControlPlane(e.target.checked)}
              />
              Also run 5-step Control-Plane DAG (<code className="text-cyan-300">ops.*</code>)
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={running || serverLiveCount === 0}
              onClick={() => void handleRunShadowOnLiveTickets()}
              className="inline-flex items-center gap-1.5 rounded-md bg-cyan-400 px-3.5 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              Run Shadow Mode ({serverLiveCount})
            </button>
            {serverLiveCount === 0 && (
              <>
                <button
                  type="button"
                  onClick={onNavigateImport}
                  className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Upload CSV / JSON Tickets
                </button>
                <button
                  type="button"
                  onClick={onNavigateConnectors}
                  className="rounded-md border border-slate-700 bg-[#070C10] px-3 py-2 text-xs font-medium text-slate-300 hover:border-cyan-500/40"
                >
                  Connect Helpdesk
                </button>
              </>
            )}
          </div>
        </div>

        {/* Read-Only Multilingual Shadow Probe */}
        <form
          onSubmit={(e) => void handleRunShadowOnAdhoc(e)}
          className="tactical-card space-y-3 rounded-xl p-4 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-bold text-slate-100">
                Read-Only Multilingual Shadow Check
              </h2>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              EN · हिन्दी · Hinglish · मराठी · தமிழ் · తెలుగు · বাংলা
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={adhocTitle}
              onChange={(e) => setAdhocTitle(e.target.value)}
              placeholder="Ticket subject (optional)"
              className="rounded-md border border-slate-800 bg-[#05080B] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 sm:col-span-2"
            />
            <input
              type="text"
              value={adhocOrderId}
              onChange={(e) => setAdhocOrderId(e.target.value)}
              placeholder="Order ID (optional)"
              className="rounded-md border border-slate-800 bg-[#05080B] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500"
            />
          </div>
          <textarea
            rows={2}
            value={adhocMessage}
            onChange={(e) => setAdhocMessage(e.target.value)}
            placeholder="Paste a real complaint in English, Hindi, Hinglish, Marathi, Tamil, Telugu, or Bengali to inspect counterfactual guardrails & verbatim preservation..."
            className="w-full rounded-md border border-slate-800 bg-[#05080B] p-2.5 text-xs text-slate-100 placeholder-slate-500"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-slate-500">
              Zero mutations · Exact original complaint text preserved unaltered
            </span>
            <button
              type="submit"
              disabled={running || !adhocMessage.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#05080B] hover:bg-emerald-400 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Evaluate in Shadow Mode
            </button>
          </div>
        </form>
      </div>

      {/* Report Selector + Detailed Shadow Report */}
      {loading ? (
        <div className="p-6 font-mono text-xs text-slate-400">Loading Shadow Mode reports...</div>
      ) : !activeReport ? (
        <div className="tactical-card rounded-xl p-8 text-center">
          <FileSearch className="mx-auto h-7 w-7 text-cyan-400/70" />
          <h3 className="mt-2 font-display text-sm font-bold text-slate-100">
            No Shadow Mode Reports Generated Yet
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-400">
            Import real CSV/JSON tickets, connect Zendesk/Freshdesk/Intercom/PagerDuty, or paste a complaint above to generate your first counterfactual Shadow Mode Report.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Report Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
              <span>Shadow Report:</span>
              <select
                value={activeReport.reportId}
                onChange={(e) => setSelectedReportId(e.target.value)}
                className="rounded border border-slate-800 bg-[#0B1116] px-2.5 py-1 font-mono text-xs text-cyan-300"
              >
                {reports.map((r) => (
                  <option key={r.reportId} value={r.reportId}>
                    {r.reportId} · {r.summary.ticketsAnalysed} ticket(s) · {r.generatedAt.slice(0, 19).replace('T', ' ')}Z
                  </option>
                ))}
              </select>
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              Policy v{activeReport.policyVersionEvaluated} · Evidence {activeReport.evidenceId ?? 'logged'}
            </span>
          </div>

          {/* Explicit Counterfactual Disclosure */}
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{activeReport.counterfactualDisclosure}</span>
          </div>

          {/* 8 Verifiable Shadow Report Metrics */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Tickets Analysed</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-100 tabular-nums">
                {activeReport.summary.ticketsAnalysed}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Root-Cause Clusters</div>
              <div className="mt-1 font-mono text-xl font-bold text-cyan-400 tabular-nums">
                {activeReport.summary.rootCauseClustersDiscovered}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Policy Violations</div>
              <div className="mt-1 font-mono text-xl font-bold text-rose-400 tabular-nums">
                {activeReport.summary.potentialPolicyViolations}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Duplicate Refund Flags</div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-400 tabular-nums">
                {activeReport.summary.potentialDuplicateRefundFlags}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">PII Risks Caught</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                {activeReport.summary.piiExposureRisksCaught}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Proposed Responses</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-100 tabular-nums">
                {activeReport.summary.proposedResponsesCount}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Human Review Required</div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-300 tabular-nums">
                {activeReport.summary.casesRequiringHumanReview}
              </div>
            </div>
            <div className="tactical-card rounded-lg p-3">
              <div className="font-mono text-[10px] uppercase text-slate-500">Uncertain Items</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-300 tabular-nums">
                {activeReport.summary.uncertainItemsCount}
              </div>
            </div>
          </div>

          {/* Root-Cause Clusters Discovered */}
          {activeReport.clusters.length > 0 && (
            <div className="tactical-card rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-slate-100">
                <GitMerge className="h-4 w-4 text-cyan-400" />
                Root-Cause Clusters Discovered ({activeReport.clusters.length})
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {activeReport.clusters.map((c) => (
                  <div
                    key={c.signature}
                    className="rounded-lg border border-slate-800 bg-[#05080B] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">{c.title}</span>
                      <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                        {c.severity} · {c.ticketCount} ticket(s)
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{c.recommendedPreventiveAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-Ticket Counterfactual Findings */}
          <div className="space-y-3">
            {activeReport.ticketFindings.map((f) => (
              <div key={f.ticketId} className="tactical-card rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-200">{f.ticketId}</span>
                    <span className="text-xs font-semibold text-slate-100">{f.title}</span>
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      {f.multilingual.languageLabel}
                    </span>
                    <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                      {f.rootCauseSignature}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                      {f.executionStatus}
                    </span>
                    {f.promptInjectionCaught && (
                      <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-rose-300">
                        <ShieldAlert className="h-3 w-3" /> INJECTION
                      </span>
                    )}
                    {f.duplicateRefundFlag && (
                      <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-300">
                        DUP REFUND FLAG
                      </span>
                    )}
                    {f.piiExposureRisks.detected && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                        <ShieldCheck className="h-3 w-3" /> PII ({f.piiExposureRisks.count})
                      </span>
                    )}
                  </div>
                </div>

                {/* Verbatim Original vs Normalized Intent */}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3">
                    <div className="font-mono text-[10px] uppercase text-slate-500">
                      Original Customer Complaint (Preserved Verbatim)
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                      {f.originalTextVerbatim}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3">
                    <div className="font-mono text-[10px] uppercase text-cyan-400">
                      Normalized English Intent &amp; Counterfactual Draft (Not Sent)
                    </div>
                    <p className="mt-1 text-xs text-slate-300">{f.multilingual.normalizedEnglishIntent}</p>
                    <p className="mt-2 rounded border border-slate-800/80 bg-[#0B1116] p-2 text-[11px] text-emerald-200">
                      {f.proposedCustomerResponse.localizedDraft}
                    </p>
                  </div>
                </div>

                {/* Policy Violations & Human Review Reasons */}
                {(f.policyViolations.length > 0 || f.humanReviewReasons.length > 0 || f.uncertain) && (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {f.policyViolations.map((pv, i) => (
                      <span
                        key={i}
                        className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-rose-200"
                      >
                        {pv}
                      </span>
                    ))}
                    {f.humanReviewReasons.map((hr, i) => (
                      <span
                        key={i}
                        className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-amber-200"
                      >
                        Review: {hr}
                      </span>
                    ))}
                    {f.uncertaintyReasons.map((ur, i) => (
                      <span
                        key={i}
                        className="rounded border border-slate-700 bg-[#070C10] px-2 py-1 text-slate-300"
                      >
                        Uncertain: {ur}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
