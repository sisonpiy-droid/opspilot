'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  FileSearch,
  FileUp,
  GitMerge,
  Globe2,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { parseTicketImport } from '@/lib/agent/importer.ts';
import type { ShadowModeReport } from '@/lib/agent/shadowMode';
import { ShadowAutonomyCalibrationBar } from './OpsPilotVisualsV5';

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
  const csvFileInputRef = useRef<HTMLInputElement>(null);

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
      if (list.length > 0) {
        setSelectedReportId((prev) => prev ?? list[0].reportId);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (liveTicketCount > serverLiveCount) {
      setServerLiveCount(liveTicketCount);
    }
  }, [liveTicketCount, serverLiveCount]);

  const handleLoadReadOnlySample = () => {
    setAdhocTitle('UPI 504 Double Debit + Phone PII (Hinglish Read-Only Check)');
    setAdhocOrderId('ORD-SHD-404');
    setAdhocMessage(
      'Bhai mera UPI payment ₹6,400 do baar kat gaya order ORD-SHD-404 ke liye after 504 timeout. Mera phone 9811223344 hai, turant refund bhejo!'
    );
  };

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

  const handleCsvFileShadowUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRunning(true);
    setError(null);
    setInfoBanner(null);
    try {
      const text = await file.text();
      const parsed = parseTicketImport(text);
      if (!parsed.tickets.length) {
        throw new Error('No valid ticket rows found in uploaded CSV/JSON file.');
      }
      const res = await fetch('/api/shadow-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tickets: parsed.tickets.map((t) => ({
            title: t.title,
            message: t.message,
            orderId: t.orderId,
            customerEmail: t.customerEmail,
            channel: t.channel,
          })),
          persistReport: true,
          runControlPlaneLoop: runControlPlane,
        }),
      });
      const json = (await res.json()) as { report?: ShadowModeReport; error?: string };
      if (!res.ok || !json.report) throw new Error(json.error || `HTTP ${res.status}`);
      setReports((prev) => [json.report!, ...prev]);
      setSelectedReportId(json.report.reportId);
      setInfoBanner(
        `Uploaded ${parsed.tickets.length} ticket(s) from ${file.name} -> Shadow Report ${json.report.reportId} generated (0 external mutations).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk CSV Shadow Mode upload failed.');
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
      {/* Compact Operational Header */}
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
              Shadow Mode Evaluation
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#FBBF24]">
              <Eye className="h-3 w-3" />
              STRICT READ-ONLY
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-2 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              EXTERNAL MUTATIONS: 0
            </span>
          </div>
          <p className="max-w-3xl text-xs text-[#A1A8B3]">
            Evaluate imported or connected tickets across English, Hindi (Devanagari), Hinglish, Marathi, Tamil, Telugu, and Bengali with zero helpdesk edits, zero outbound replies, and zero financial execution. Exact verbatim customer text is preserved.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReports()}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#13161C] px-3 py-1.5 font-mono text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Reports
        </button>
      </header>

      {error && (
        <div className="rounded-[4px] border border-[#EF4444]/35 bg-[#13161C] px-4 py-2.5 font-mono text-xs text-[#F87171]">
          {error}
        </div>
      )}
      {infoBanner && (
        <div className="rounded-[4px] border border-[#22C55E]/35 bg-[#13161C] px-4 py-2.5 font-mono text-xs text-[#4ADE80]">
          {infoBanner}
        </div>
      )}

      {/* Action Strip: Evaluate Live Queue OR Test Multilingual Ticket in Shadow Mode */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-[6px] border border-[#242934] bg-[#13161C] p-4 lg:col-span-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                Evaluate Live Workspace Tickets
              </h2>
              <span className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-0.5 font-mono text-[10px] text-[#60A5FA]">
                {serverLiveCount} live ticket(s)
              </span>
            </div>
            <p className="text-xs text-[#A1A8B3]">
              Runs read-only shadow evaluation over persisted live tickets from CSV/JSON imports or verified helpdesk connectors.
            </p>
            <label className="flex items-center gap-2 pt-1 text-xs text-[#A1A8B3]">
              <input
                type="checkbox"
                checked={runControlPlane}
                onChange={(e) => setRunControlPlane(e.target.checked)}
              />
              Also run 5-step Control-Plane DAG (<code className="text-[#60A5FA]">ops.*</code>)
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <input
              ref={csvFileInputRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={(e) => void handleCsvFileShadowUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={running || serverLiveCount === 0}
              onClick={() => void handleRunShadowOnLiveTickets()}
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              Run Shadow Mode ({serverLiveCount})
            </button>
            <button
              type="button"
              disabled={running}
              onClick={() => csvFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] disabled:opacity-40"
            >
              <FileUp className="h-3.5 w-3.5 text-[#60A5FA]" />
              Bulk CSV Shadow Upload
            </button>
            {serverLiveCount === 0 && (
              <>
                <button
                  type="button"
                  onClick={onNavigateImport}
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-1.5 text-xs font-medium text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
                >
                  Open Importer
                </button>
                <button
                  type="button"
                  onClick={onNavigateConnectors}
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-1.5 text-xs font-medium text-[#A1A8B3] hover:border-[#323946] hover:text-[#F3F4F6]"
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
          className="space-y-3 rounded-[6px] border border-[#242934] bg-[#13161C] p-4 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-[#60A5FA]" />
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                Read-Only Multilingual Shadow Check
              </h2>
            </div>
            <span className="font-mono text-[10px] text-[#6E7685]">
              EN · हिन्दी · Hinglish · मराठी · தமிழ் · తెలుగు · বাংলা
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={adhocTitle}
              onChange={(e) => setAdhocTitle(e.target.value)}
              placeholder="Ticket subject (optional)"
              className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none sm:col-span-2"
            />
            <input
              type="text"
              value={adhocOrderId}
              onChange={(e) => setAdhocOrderId(e.target.value)}
              placeholder="Order ID (optional)"
              className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
            />
          </div>
          <textarea
            rows={2}
            value={adhocMessage}
            onChange={(e) => setAdhocMessage(e.target.value)}
            placeholder="Paste a real complaint in English, Hindi, Hinglish, Marathi, Tamil, Telugu, or Bengali to inspect counterfactual guardrails & verbatim preservation..."
            className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] p-2.5 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-[#6E7685]">
              Zero mutations · Exact original text preserved unaltered
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={running}
                onClick={handleLoadReadOnlySample}
                className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1.5 font-mono text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6] disabled:opacity-40"
              >
                Load Sample
              </button>
              <button
                type="submit"
                disabled={running || !adhocMessage.trim()}
                className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Evaluate in Shadow Mode
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Report Selector + Detailed Shadow Report */}
      {loading ? (
        <div className="p-6 font-mono text-xs text-[#A1A8B3]">Loading Shadow Mode reports...</div>
      ) : !activeReport ? (
        <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-6">
          <div className="flex items-center gap-2">
            <FileSearch className="h-4 w-4 text-[#6E7685]" />
            <h3 className="text-sm font-semibold text-[#F3F4F6]">
              No Shadow Mode Reports Generated Yet
            </h3>
          </div>
          <p className="mt-1.5 max-w-2xl text-xs text-[#A1A8B3]">
            Import real CSV/JSON tickets, connect Zendesk/Freshdesk/Intercom/PagerDuty, or paste a complaint above to generate a counterfactual Shadow Mode Report.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Report Picker */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs text-[#A1A8B3]">
              <span>Shadow Report:</span>
              <select
                value={activeReport.reportId}
                onChange={(e) => setSelectedReportId(e.target.value)}
                className="rounded-[4px] border border-[#242934] bg-[#13161C] px-2.5 py-1 font-mono text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
              >
                {reports.map((r) => (
                  <option key={r.reportId} value={r.reportId}>
                    {r.reportId} · {r.summary.ticketsAnalysed} ticket(s) · {r.generatedAt.slice(0, 19).replace('T', ' ')}Z
                  </option>
                ))}
              </select>
            </div>
            <span className="font-mono text-[10px] text-[#6E7685]">
              Policy v{activeReport.policyVersionEvaluated} · Evidence {activeReport.evidenceId ?? 'logged'}
            </span>
          </div>

          {/* Explicit Counterfactual Disclosure */}
          <div className="flex items-start gap-2.5 rounded-[4px] border border-[#F59E0B]/30 bg-[#13161C] px-4 py-2.5 text-xs text-[#FBBF24]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span className="text-[#A1A8B3]">{activeReport.counterfactualDisclosure}</span>
          </div>

          {/* 8 Verifiable Shadow Report Metrics in Unified Tabular Strip */}
          <div className="grid grid-cols-2 divide-y divide-[#242934] rounded-[6px] border border-[#242934] bg-[#13161C] sm:grid-cols-4 sm:divide-x">
            {[
              { label: 'Tickets Analysed', val: activeReport.summary.ticketsAnalysed, dot: 'bg-[#60A5FA]' },
              { label: 'Root-Cause Clusters', val: activeReport.summary.rootCauseClustersDiscovered, dot: 'bg-[#60A5FA]' },
              { label: 'Policy Violations', val: activeReport.summary.potentialPolicyViolations, dot: 'bg-[#EF4444]' },
              { label: 'Duplicate Refund Flags', val: activeReport.summary.potentialDuplicateRefundFlags, dot: 'bg-[#F59E0B]' },
              { label: 'PII Risks Caught', val: activeReport.summary.piiExposureRisksCaught, dot: 'bg-[#22C55E]' },
              { label: 'Proposed Responses', val: activeReport.summary.proposedResponsesCount, dot: 'bg-[#60A5FA]' },
              { label: 'Human Review Required', val: activeReport.summary.casesRequiringHumanReview, dot: 'bg-[#F59E0B]' },
              { label: 'Uncertain Items', val: activeReport.summary.uncertainItemsCount, dot: 'bg-[#6E7685]' },
            ].map((m) => (
              <div key={m.label} className="p-3">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#6E7685]">
                  <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
                  {m.label}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold text-[#F3F4F6] tabular-nums">
                  {m.val}
                </div>
              </div>
            ))}
          </div>

          {/* Interactive Shadow-Mode Safe-Autonomy Calibration Bar */}
          <ShadowAutonomyCalibrationBar report={activeReport} />

          {/* Root-Cause Clusters Discovered */}
          {activeReport.clusters.length > 0 && (
            <div className="space-y-2.5 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                <GitMerge className="h-4 w-4 text-[#60A5FA]" />
                Root-Cause Clusters Discovered ({activeReport.clusters.length})
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {activeReport.clusters.map((c) => (
                  <div
                    key={c.signature}
                    className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F3F4F6]">{c.title}</span>
                      <span className="rounded-[3px] border border-[#242934] bg-[#13161C] px-1.5 py-0.5 font-mono text-[10px] text-[#60A5FA]">
                        {c.severity} · {c.ticketCount} ticket(s)
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#A1A8B3]">{c.recommendedPreventiveAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-Ticket Counterfactual Findings */}
          <div className="space-y-3">
            {activeReport.ticketFindings.map((f) => (
              <div key={f.ticketId} className="space-y-3 rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#60A5FA]">{f.ticketId}</span>
                    <span className="text-xs font-semibold text-[#F3F4F6]">{f.title}</span>
                    <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                      {f.multilingual.languageLabel}
                    </span>
                    <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A8B3]">
                      {f.rootCauseSignature}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded-[3px] border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-0.5 text-[#FBBF24]">
                      {f.executionStatus}
                    </span>
                    {f.promptInjectionCaught && (
                      <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#EF4444]/35 bg-[#EF4444]/10 px-2 py-0.5 text-[#F87171]">
                        <ShieldAlert className="h-3 w-3" /> INJECTION
                      </span>
                    )}
                    {f.duplicateRefundFlag && (
                      <span className="rounded-[3px] border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-0.5 text-[#FBBF24]">
                        DUP REFUND FLAG
                      </span>
                    )}
                    {f.piiExposureRisks.detected && (
                      <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#22C55E]/35 bg-[#22C55E]/10 px-2 py-0.5 text-[#4ADE80]">
                        <ShieldCheck className="h-3 w-3" /> PII ({f.piiExposureRisks.count})
                      </span>
                    )}
                  </div>
                </div>

                {/* Verbatim Original vs Normalized Intent */}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
                    <div className="font-mono text-[10px] uppercase text-[#6E7685]">
                      Original Customer Complaint (Preserved Verbatim)
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#F3F4F6]">
                      {f.originalTextVerbatim}
                    </p>
                  </div>
                  <div className="rounded-[4px] border border-[#242934] bg-[#090B0E] p-3">
                    <div className="font-mono text-[10px] uppercase text-[#60A5FA]">
                      Normalized English Intent &amp; Counterfactual Draft (Not Sent)
                    </div>
                    <p className="mt-1 text-xs text-[#A1A8B3]">{f.multilingual.normalizedEnglishIntent}</p>
                    <p className="mt-2 rounded-[4px] border border-[#242934] bg-[#13161C] p-2 text-[11px] text-[#F3F4F6]">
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
                        className="rounded-[4px] border border-[#EF4444]/30 bg-[#090B0E] px-2 py-1 text-[#F87171]"
                      >
                        {pv}
                      </span>
                    ))}
                    {f.humanReviewReasons.map((hr, i) => (
                      <span
                        key={i}
                        className="rounded-[4px] border border-[#F59E0B]/30 bg-[#090B0E] px-2 py-1 text-[#FBBF24]"
                      >
                        Review: {hr}
                      </span>
                    ))}
                    {f.uncertaintyReasons.map((ur, i) => (
                      <span
                        key={i}
                        className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2 py-1 text-[#A1A8B3]"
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
