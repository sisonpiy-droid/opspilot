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
    <div className="flex min-h-full flex-col bg-[#0C0E12]">
      {/* Operational Isolation Header Strip */}
      <div className="border-b border-[#242934] bg-[#13161C] px-4 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FBBF24]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                  ISOLATED SAFETY &amp; ROLLBACK SANDBOX
                </span>
                <span className="font-mono text-[10px] text-[#A1A8B3]">
                  SYNTHETIC DRILLS ONLY · NEVER MIXED WITH LIVE QUEUE OR REAL OUTCOMES
                </span>
              </div>
              <p className="mt-1 text-xs text-[#A1A8B3]">
                Stress-test Layer 1 prompt-injection blocking, Layer 2 duplicate-refund idempotency, Layer 3 HITL gates, Layer 4 PII redaction, Layer 5 velocity checks, and 1-click Rollback Simulation without touching live workspace data.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetSandbox}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-1.5 font-mono text-[11px] font-medium text-[#A1A8B3] transition-colors hover:border-[#323946] hover:text-[#F3F4F6]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Sandbox
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="border-b border-[#EF4444]/35 bg-[#13161C] px-4 py-2 font-mono text-xs text-[#F87171]">
          {errorMsg}
        </div>
      )}

      {/* Split Sandbox Pane */}
      <div className="flex min-h-[600px] flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 border-b border-[#242934] bg-[#13161C] lg:w-[348px] lg:border-b-0 lg:border-r">
          <div className="border-b border-[#242934] p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FBBF24]">
                <ShieldAlert className="h-3.5 w-3.5" />
                6 Synthetic Adversarial Drills
              </span>
              <span className="font-mono text-[10px] text-[#6E7685]">SIMULATION ONLY</span>
            </div>
            <p className="mt-1 text-[11px] text-[#A1A8B3]">
              Select a scenario and click Run Drill to verify guardrail blocking, HITL approval, and rollback recovery.
            </p>
          </div>

          <div className="divide-y divide-[#242934]">
            {simTickets.map((t, idx) => {
              const meta = ISOLATED_SAFETY_SIMULATION_SCENARIOS[idx];
              const active = selectedTicket?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setSelectedSimId(t.id)}
                  className={`cursor-pointer p-3 transition-colors ${
                    active ? 'bg-[#1A1F28]' : 'hover:bg-[#1A1F28]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-[3px] border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#FBBF24]">
                      {meta?.badge ?? 'SIM'}
                    </span>
                    <span className="font-mono text-[10px] text-[#A1A8B3]">{t.status}</span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#F3F4F6]">
                    {meta?.label ?? t.input.title}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#A1A8B3]">{meta?.shortDesc}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[#6E7685]">{t.id}</span>
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSimId(t.id);
                        void runSimulationTicket(t);
                      }}
                      className="inline-flex items-center gap-1 rounded-[4px] bg-[#2563EB] px-2.5 py-1 font-mono text-[10px] font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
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

        <div className="min-w-0 flex-1 overflow-y-auto bg-[#0C0E12] pb-24">
          <div className="flex items-center gap-2 border-b border-[#242934] bg-[#090B0E] px-4 py-2 font-mono text-[10px] text-[#A1A8B3]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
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
