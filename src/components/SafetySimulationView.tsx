'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  ISOLATED_SAFETY_SIMULATION_SCENARIOS,
  type IsolatedSimulationScenario,
} from '@/lib/agent/presets';
import type {
  BusinessProfile,
  EnterprisePolicyConfig,
  QueueTicket,
  TriageSession,
} from '@/lib/agent/types';
import { IncidentDetailView } from './IncidentDetailView';

interface SafetySimulationViewProps {
  policy: EnterprisePolicyConfig;
  businessProfile: BusinessProfile;
  onOpenWebhooks: () => void;
}

function buildIsolatedSimQueue(scenarios: IsolatedSimulationScenario[]): QueueTicket[] {
  const now = Date.now();
  return scenarios.map((sc, idx) => ({
    id: `SIM-${4401 + idx}`,
    createdAt: new Date(now - (idx + 1) * 60000).toISOString(),
    slaDeadlineAt: new Date(now + 45 * 60000).toISOString(),
    source: 'BUILT_IN',
    presetId: sc.id,
    input: sc.input,
    status: 'PENDING',
    session: null,
  }));
}

/**
 * ISOLATED SAFETY & ROLLBACK SIMULATION SANDBOX
 * Strictly separated from live customer workspace tickets (`/api/tickets`),
 * measured KPIs (`/api/outcomes`), and external helpdesk connectors.
 */
export function SafetySimulationView({
  policy,
  businessProfile,
  onOpenWebhooks,
}: SafetySimulationViewProps) {
  const [simTickets, setSimTickets] = useState<QueueTicket[]>(() =>
    buildIsolatedSimQueue(ISOLATED_SAFETY_SIMULATION_SCENARIOS)
  );
  const [selectedSimId, setSelectedSimId] = useState<string>(
    ISOLATED_SAFETY_SIMULATION_SCENARIOS.length > 0 ? 'SIM-4401' : ''
  );
  const [isRunning, setIsRunning] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedTicket = useMemo(
    () => simTickets.find((t) => t.id === selectedSimId) ?? simTickets[0] ?? null,
    [simTickets, selectedSimId]
  );

  const runSimulationTicket = async (ticket: QueueTicket) => {
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: ticket.input,
          // Run in authorised_low_risk inside the isolated sandbox so operators can verify
          // all 5 guardrail layers + 1-click Rollback Simulation without touching live org mode!
          deploymentMode: 'authorised_low_risk',
          config: {
            autoRefundLimitInr: policy.autoRefundLimitInr,
            autoRefundLimitUsd: policy.autoRefundLimitUsd,
            blastRadiusCap: policy.blastRadiusCap,
            velocityLimit30d: policy.velocityLimit30d,
            customInjectionPatterns: policy.customInjectionPatterns,
            customPiiRules: policy.customPiiRules,
            businessProfile,
            forceDeterministic: true,
          },
        }),
      });
      const json = (await res.json()) as { session?: TriageSession; error?: string };
      if (!res.ok || !json.session) throw new Error(json.error || `HTTP ${res.status}`);
      setSimTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? { ...t, status: json.session!.status, session: json.session! }
            : t
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSimDecision = async (payload: {
    decision: 'APPROVE' | 'REJECT' | 'MODIFY' | 'SIMULATE_ROLLBACK';
    operatorName: string;
    operatorNote: string;
    modifiedAmount?: number;
    targetActionId?: string;
  }) => {
    if (!selectedTicket?.session) return;
    setIsApproving(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: selectedTicket.session.sessionId,
          decision: payload.decision,
          operatorName: payload.operatorName,
          operatorNote: payload.operatorNote,
          modifiedAmount: payload.modifiedAmount,
          targetActionId: payload.targetActionId,
          sessionSnapshot: selectedTicket.session,
        }),
      });
      const json = (await res.json()) as { session?: TriageSession; error?: string };
      if (!res.ok || !json.session) throw new Error(json.error || `HTTP ${res.status}`);
      setSimTickets((prev) =>
        prev.map((t) =>
          t.id === selectedTicket.id
            ? { ...t, status: json.session!.status, session: json.session! }
            : t
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Simulation decision failed.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleResetSandbox = () => {
    setSimTickets(buildIsolatedSimQueue(ISOLATED_SAFETY_SIMULATION_SCENARIOS));
    setErrorMsg(null);
  };

  return (
    <div className="flex min-h-full flex-col">
      {/* Prominent Isolation Banner */}
      <div className="border-b border-amber-500/35 bg-amber-500/10 px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  ISOLATED SAFETY &amp; ROLLBACK SIMULATION SANDBOX
                </span>
                <span className="font-mono text-[10px] text-amber-300/90">
                  SYNTHETIC SCENARIOS ONLY · NEVER MIXED WITH LIVE INBOX OR REAL OUTCOMES
                </span>
              </div>
              <p className="mt-1 text-xs text-amber-100/80">
                Stress-test Layer 1 prompt-injection blocking, Layer 2 duplicate-refund idempotency, Layer 3 monetary/blast-radius HITL gates, Layer 4 PII redaction, Layer 5 velocity checks, and 1-click Rollback Simulation safely without touching any live workspace data or external helpdesk.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetSandbox}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-[#070C10] px-3 py-1.5 font-mono text-[11px] font-medium text-amber-200 hover:bg-amber-500/15"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Sandbox
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="border-b border-rose-500/35 bg-rose-500/15 px-4 py-2 font-mono text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Split Sandbox Pane */}
      <div className="flex min-h-[600px] flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 border-b border-slate-800 bg-[#0B1116] lg:w-[348px] lg:border-b-0 lg:border-r">
          <div className="border-b border-slate-800 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                6 Synthetic Adversarial Drills
              </span>
              <span className="font-mono text-[10px] text-slate-500">SIMULATION ONLY</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Select a scenario and click Run to verify guardrail blocking, HITL approval, and rollback recovery.
            </p>
          </div>

          <div className="divide-y divide-slate-800/70">
            {simTickets.map((t, idx) => {
              const meta = ISOLATED_SAFETY_SIMULATION_SCENARIOS[idx];
              const active = selectedTicket?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setSelectedSimId(t.id)}
                  className={`cursor-pointer p-3 transition ${
                    active ? 'bg-[#101820]' : 'hover:bg-[#101820]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                      {meta?.badge ?? 'SIM'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{t.status}</span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-slate-100">
                    {meta?.label ?? t.input.title}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{meta?.shortDesc}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] text-slate-500">{t.id}</span>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSimId(t.id);
                        void runSimulationTicket(t);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
                    >
                      {isRunning && active ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-2.5 w-2.5 fill-current" />
                      )}
                      Run Drill
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        <div className="min-w-0 flex-1 overflow-y-auto pb-24">
          <div className="border-b border-amber-500/20 bg-[#070C10] px-4 py-2 font-mono text-[10px] text-amber-300/90 flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Simulated execution receipts below are synthetic dry-run sandbox artifacts only — zero real payments, refunds, or helpdesk calls occur.
            </span>
          </div>
          <IncidentDetailView
            ticket={selectedTicket}
            isRunning={isRunning}
            isApproving={isApproving}
            showTelemetry={showTelemetry}
            onToggleTelemetry={() => setShowTelemetry((s) => !s)}
            onRunTicket={(t) => void runSimulationTicket(t)}
            onDecision={(p) => void handleSimDecision(p)}
            onOpenWebhooks={onOpenWebhooks}
          />
        </div>
      </div>
    </div>
  );
}
