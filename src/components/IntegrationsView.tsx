"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import type {
  QueueTicket,
  TriageSession,
  WebhookDeliveryRecord,
  WebhookProvider,
  WebhookTarget,
} from "@/lib/agent/types.ts";

interface IntegrationsViewProps {
  targets: WebhookTarget[];
  deliveries: WebhookDeliveryRecord[];
  tickets: QueueTicket[];
  activeSession: TriageSession | null;
  onUpdateTargets: (next: WebhookTarget[]) => void;
  onRecordDelivery: (delivery: WebhookDeliveryRecord) => void;
}

function buildClientPreviewPayload(provider: WebhookProvider, session: TriageSession | null) {
  if (!session) {
    return {
      note: "Select or triage an incident to inspect signed escalation payload.",
    };
  }
  const meta = {
    incident_id: session.postMortem.incidentId,
    session_id: session.sessionId,
    trace_id: session.traceId,
    severity: session.classification.severity,
    status: session.status,
    blast_radius_accounts: session.blastRadius.affectedAccountsCount,
    revenue_at_risk_inr: session.blastRadius.estimatedRevenueAtRiskInr,
  };
  if (provider === "slack") {
    return {
      text: `[${session.classification.severity}] OpsPilot ${session.status}: ${session.input.title}`,
      blocks: [
        { type: "header", text: `${session.classification.severity} · ${session.postMortem.incidentId}` },
        { type: "section", text: session.rootCause },
      ],
      metadata: meta,
    };
  }
  if (provider === "pagerduty") {
    return {
      event_action: session.status === "RESOLVED" ? "resolve" : "trigger",
      dedup_key: session.postMortem.incidentId,
      payload: {
        summary: `[${session.classification.severity}] ${session.input.title}`,
        source: "opspilot-v3",
        severity: session.classification.severity === "P0" ? "critical" : "error",
        custom_details: meta,
      },
    };
  }
  if (provider === "linear") {
    return {
      action: "create",
      type: "Issue",
      data: {
        teamKey: "OPS",
        title: `[${session.classification.severity}] ${session.input.title}`,
        metadata: meta,
      },
    };
  }
  return { event: "opspilot.incident.escalation", incident: meta, rootCause: session.rootCause };
}

export function IntegrationsView({
  targets,
  deliveries,
  tickets,
  activeSession,
  onUpdateTargets,
  onRecordDelivery,
}: IntegrationsViewProps) {
  const triagedTickets = useMemo(() => tickets.filter((t) => t.session !== null), [tickets]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    activeSession?.sessionId ?? triagedTickets[0]?.session?.sessionId ?? ""
  );
  const [selectedTargetId, setSelectedTargetId] = useState<string>(targets[0]?.id ?? "");
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  // Add target form
  const [newName, setNewName] = useState("");
  const [newProvider, setNewProvider] = useState<WebhookProvider>("slack");
  const [newUrl, setNewUrl] = useState("");
  const [newSecret, setNewSecret] = useState("");

  const resolvedSession: TriageSession | null = useMemo(() => {
    const found = triagedTickets.find((t) => t.session?.sessionId === selectedSessionId)?.session;
    return found ?? activeSession ?? triagedTickets[0]?.session ?? null;
  }, [triagedTickets, selectedSessionId, activeSession]);

  const selectedTarget = useMemo(
    () => targets.find((t) => t.id === selectedTargetId) ?? targets[0] ?? null,
    [targets, selectedTargetId]
  );

  const previewPayload = useMemo(
    () => buildClientPreviewPayload(selectedTarget?.provider ?? "slack", resolvedSession),
    [selectedTarget, resolvedSession]
  );

  const handleDispatch = async (target: WebhookTarget, dryRun: boolean) => {
    if (!resolvedSession) {
      setLastFeedback({
        tone: "err",
        text: "Triage at least one incident in the Inbox before dispatching a webhook.",
      });
      return;
    }
    setDispatchingId(`${target.id}-${dryRun ? "dry" : "live"}`);
    setLastFeedback(null);
    try {
      const res = await fetch("/api/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetName: target.name,
          provider: target.provider,
          url: target.url,
          secret: target.secret,
          dryRun,
          session: resolvedSession,
        }),
      });
      const data = (await res.json()) as { delivery?: WebhookDeliveryRecord; error?: string };
      if (!data.delivery) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      onRecordDelivery(data.delivery);
      if (data.delivery.status === "BLOCKED_SSRF") {
        setLastFeedback({
          tone: "err",
          text: `SSRF Guard Blocked: ${data.delivery.error}`,
        });
      } else if (data.delivery.status === "FAILED") {
        setLastFeedback({
          tone: "err",
          text: `Dispatch failed: ${data.delivery.error}`,
        });
      } else {
        setLastFeedback({
          tone: "ok",
          text: `${dryRun ? "Dry-run signed & verified" : "Dispatched"} to ${target.name} (${data.delivery.latencyMs}ms · ${data.delivery.signature.slice(0, 19)}...)`,
        });
      }
    } catch (err) {
      setLastFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Webhook dispatch error",
      });
    } finally {
      setDispatchingId(null);
    }
  };

  const handleAddTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) return;
    const item: WebhookTarget = {
      id: `wh_${Date.now().toString(36)}`,
      name: newName.trim(),
      provider: newProvider,
      url: newUrl.trim(),
      secret: newSecret.trim() || "whsec_opspilot_v3",
      enabled: true,
      triggerOn: ["P0_P1", "HITL_GATE"],
    };
    const next = [...targets, item];
    onUpdateTargets(next);
    setSelectedTargetId(item.id);
    setNewName("");
    setNewUrl("");
    setNewSecret("");
  };

  const handleRemoveTarget = (id: string) => {
    const next = targets.filter((t) => t.id !== id);
    onUpdateTargets(next);
    if (selectedTargetId === id) {
      setSelectedTargetId(next[0]?.id ?? "");
    }
  };

  const handleUrlChange = (id: string, url: string) => {
    onUpdateTargets(targets.map((t) => (t.id === id ? { ...t, url } : t)));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
              Outbound Escalation Webhooks
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-white/[0.07] bg-[#191a1b] px-2 py-0.5 font-mono text-[10px] text-[#10b981]">
              <Lock className="h-3 w-3" />
              SSRF GUARD + HMAC-SHA256
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8a8f98]">
            Dispatch signed SEV post-mortems and escalations to Slack, PagerDuty, or Linear via{" "}
            <code className="font-mono text-[#d0d6e0]">POST /api/webhook</code>. Private, loopback,
            and cloud metadata IPs are strictly blocked.
          </p>
        </div>

        {/* Select Incident Session to Test */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-[#8a8f98]">Incident Payload:</label>
          <select
            value={resolvedSession?.sessionId ?? ""}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="rounded-md border border-white/[0.07] bg-[#0f1011] px-2.5 py-1.5 font-mono text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none"
          >
            {triagedTickets.length === 0 ? (
              <option value="">No triaged incidents yet</option>
            ) : (
              triagedTickets.map((t) => (
                <option key={t.id} value={t.session!.sessionId}>
                  {t.session!.classification.severity} · {t.session!.entities.orderId ?? t.id} (
                  {t.session!.status})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {lastFeedback && (
        <div
          className={`flex items-center gap-2 rounded-md border px-3.5 py-2.5 font-mono text-xs ${
            lastFeedback.tone === "ok"
              ? "border-[#10b981]/30 bg-[#10b981]/10 text-[#10b981]"
              : "border-[#ef4444]/30 bg-[#ef4444]/10 text-[#ef4444]"
          }`}
        >
          {lastFeedback.tone === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{lastFeedback.text}</span>
        </div>
      )}

      {/* Main Split: Targets & Signed Payload Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Webhook Targets */}
        <div className="space-y-3 lg:col-span-7">
          {targets.map((target) => {
            const isSelected = selectedTarget?.id === target.id;
            return (
              <div
                key={target.id}
                onClick={() => setSelectedTargetId(target.id)}
                className={`cursor-pointer rounded-lg border p-4 transition ${
                  isSelected
                    ? "border-[#10b981]/40 bg-[#191a1b]"
                    : "border-white/[0.07] bg-[#0f1011] hover:bg-[#191a1b]/70"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Webhook className="h-4 w-4 text-[#10b981]" />
                    <span className="text-sm font-medium text-[#f7f8f8]">{target.name}</span>
                    <span className="rounded border border-white/[0.07] bg-[#08090a] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#8a8f98]">
                      {target.provider}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveTarget(target.id);
                    }}
                    className="rounded p-1 text-[#62666d] transition hover:bg-[#222428] hover:text-[#ef4444]"
                    title="Delete endpoint"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-3">
                  <input
                    type="url"
                    value={target.url}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => handleUrlChange(target.id, e.target.value)}
                    className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 font-mono text-[11px] text-[#d0d6e0] focus:border-[#10b981] focus:outline-none"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {target.triggerOn.map((tr) => (
                      <span
                        key={tr}
                        className="rounded border border-white/[0.05] bg-[#08090a] px-1.5 py-0.5 font-mono text-[10px] text-[#8a8f98]"
                      >
                        {tr}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={dispatchingId !== null}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDispatch(target, true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#0f1011] px-2.5 py-1 text-xs font-medium text-[#d0d6e0] transition hover:bg-[#222428] disabled:opacity-40"
                    >
                      <FlaskConical className="h-3 w-3 text-[#10b981]" />
                      Dry-Run
                    </button>
                    <button
                      type="button"
                      disabled={dispatchingId !== null}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDispatch(target, false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-2.5 py-1 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:opacity-40"
                    >
                      <Send className="h-3 w-3" />
                      Dispatch Live
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Add New Webhook Target */}
          <form
            onSubmit={handleAddTarget}
            className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4"
          >
            <div className="mb-3 text-xs font-medium text-[#d0d6e0]">
              Add Webhook Destination (or test SSRF guard with e.g.{" "}
              <code className="font-mono text-[#8a8f98]">https://169.254.169.254/latest</code>)
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name (e.g. SRE Slack)"
                className="rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none sm:col-span-4"
              />
              <select
                value={newProvider}
                onChange={(e) => setNewProvider(e.target.value as WebhookProvider)}
                className="rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none sm:col-span-3"
              >
                <option value="slack">Slack</option>
                <option value="pagerduty">PagerDuty</option>
                <option value="linear">Linear</option>
                <option value="custom">Custom JSON</option>
              </select>
              <input
                type="text"
                value={newSecret}
                onChange={(e) => setNewSecret(e.target.value)}
                placeholder="HMAC secret"
                className="rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 font-mono text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none sm:col-span-5"
              />
              <input
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                className="rounded-md border border-white/[0.07] bg-[#08090a] px-2.5 py-1.5 font-mono text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none sm:col-span-9"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#10b981] px-3 py-1.5 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] sm:col-span-3"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Target
              </button>
            </div>
          </form>
        </div>

        {/* Right: Signed JSON Payload Inspector */}
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-[#f7f8f8]">
              Signed Payload Preview ({selectedTarget?.provider.toUpperCase() ?? "SLACK"})
            </span>
            <span className="font-mono text-[10px] text-[#8a8f98]">
              X-OpsPilot-Signature: sha256=...
            </span>
          </div>
          <pre className="max-h-[420px] overflow-auto rounded-md border border-white/[0.06] bg-[#08090a] p-3 font-mono text-[11px] leading-relaxed text-[#d0d6e0]">
            {JSON.stringify(previewPayload, null, 2)}
          </pre>
        </div>
      </div>

      {/* Delivery Log Table */}
      <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8a8f98]">
            Webhook Delivery Log ({deliveries.length})
          </h2>
        </div>

        {deliveries.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#62666d]">
            No webhook deliveries recorded yet. Click Dry-Run or Dispatch Live on any destination
            above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase text-[#62666d]">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">HMAC Signature</th>
                  <th className="py-2 pr-3 text-right">Latency</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] text-[#8a8f98]">
                      {d.timestamp.slice(11, 19)}Z
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-[#f7f8f8]">{d.targetName}</td>
                    <td className="py-2.5 pr-3 font-mono text-[10px] text-[#8a8f98]">
                      {d.dryRun ? "DRY_RUN" : "LIVE"}
                    </td>
                    <td className="py-2.5 pr-3">
                      {d.status === "DELIVERED" || d.status === "DRY_RUN_OK" ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#10b981]">
                          <CheckCircle2 className="h-3 w-3" /> {d.status}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#ef4444]">
                          <XCircle className="h-3 w-3" /> {d.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[10px] text-[#62666d]">
                      {d.signature.slice(0, 22)}…
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[11px] text-[#8a8f98]">
                      {d.latencyMs}ms
                    </td>
                    <td className="max-w-xs truncate py-2.5 text-[11px] text-[#8a8f98]">
                      {d.error ?? `HTTP ${d.httpStatus ?? 200} · ${d.url}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
