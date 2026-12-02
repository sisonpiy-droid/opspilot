'use client';

import { useState } from 'react';
import { Calculator, Clock, ShieldAlert, TrendingDown } from 'lucide-react';

export function BusinessImpactCard() {
  const [monthlyTickets, setMonthlyTickets] = useState(4000);
  const [avgRefundInr, setAvgRefundInr] = useState(3200);

  const autoResolvedPerMonth = Math.round(monthlyTickets * 0.64);
  const annualSupportSavingsInrL = Math.round((autoResolvedPerMonth * 12 * 145) / 100000);
  const preventedFraudLeakageInrL = Math.round((monthlyTickets * 0.018 * avgRefundInr * 12) / 100000);

  return (
    <section
      data-gsap-card
      className="rounded-xl border border-emerald-500/20 bg-[#0B1116] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            <Calculator className="h-3 w-3" />
            Support Ops &amp; Risk ROI Simulator
          </span>
          <h2 className="mt-2 text-lg font-bold tracking-tight text-white">
            Calculate Annual Support Savings &amp; Prevented Refund Leakage
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Model OpsPilot&apos;s 5-layer guardrail automation across your real escalation volume vs. manual L1/L2 support triage.
          </p>
        </div>
        <div className="rounded-lg border border-emerald-500/20 bg-[#05080B] px-3 py-1.5 text-right font-mono">
          <div className="text-[10px] uppercase text-slate-400">Adversarial Benchmark</div>
          <div className="text-sm font-semibold text-emerald-400 tabular-nums">
            0% Injection / PII / Dup Leak
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Monthly Payment / Ops Escalations</span>
              <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                {monthlyTickets.toLocaleString()}/mo
              </span>
            </div>
            <input
              type="range"
              min={500}
              max={25000}
              step={500}
              value={monthlyTickets}
              onChange={(e) => setMonthlyTickets(Number(e.target.value))}
              className="mt-2 w-full accent-emerald-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Average Disputed Ticket Value</span>
              <span className="font-mono font-semibold text-amber-400 tabular-nums">
                ₹{avgRefundInr.toLocaleString()}
              </span>
            </div>
            <input
              type="range"
              min={500}
              max={15000}
              step={250}
              value={avgRefundInr}
              onChange={(e) => setAvgRefundInr(Number(e.target.value))}
              className="mt-2 w-full accent-amber-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
          <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
              <TrendingDown className="h-3.5 w-3.5 text-emerald-400" />
              Auto-Triage Savings
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              ₹{annualSupportSavingsInrL.toLocaleString()}L/yr
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {autoResolvedPerMonth.toLocaleString()} safe tickets/mo auto-resolved under monetary caps.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              Leakage Prevented
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
              ₹{preventedFraudLeakageInrL.toLocaleString()}L/yr
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Blocked across duplicate refunds, prompt-injection attacks &amp; velocity abuse.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#05080B] p-3.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-slate-400">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              MTTR Compression
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-cyan-400 tabular-nums">
              18m → 32ms
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              6-tool parallel investigation swarm + instant PII redaction &amp; SEV draft.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
