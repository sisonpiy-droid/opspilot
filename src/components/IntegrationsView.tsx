"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Lock,
  Plug,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import type {
  HelpdeskConnectorStatus,
  HelpdeskProvider,
} from "@/lib/agent/helpdeskConnectors";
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

  // Two-Way Helpdesk Connectors state (/api/connectors)
  const [connectors, setConnectors] = useState<HelpdeskConnectorStatus[]>([]);
  const [activeConnector, setActiveConnector] = useState<HelpdeskProvider>("zendesk");
  const [credDrafts, setCredDrafts] = useState<Record<string, Record<string, string>>>({});
  const [webhookSecretDraft, setWebhookSecretDraft] = useState<Record<string, string>>({});
  const [connectorBusy, setConnectorBusy] = useState<string | null>(null);
  const [connectorFeedback, setConnectorFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const loadConnectors = useCallback(async () => {
    try {
      const res = await fetch("/api/connectors", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { connectors?: HelpdeskConnectorStatus[] };
      setConnectors(json.connectors ?? []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    void loadConnectors();
  }, [loadConnectors]);

  const handleSaveConnector = async (provider: HelpdeskProvider, disconnect = false) => {
    setConnectorBusy(`${provider}:${disconnect ? "disconnect" : "connect"}`);
    setConnectorFeedback(null);
    try {
      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: disconnect ? "disconnect" : "connect",
          provider,
          credentials: disconnect ? undefined : credDrafts[provider] ?? {},
          webhookSecret: disconnect ? undefined : webhookSecretDraft[provider] || undefined,
        }),
      });
      const json = (await res.json()) as { connector?: HelpdeskConnectorStatus; error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      await loadConnectors();
      setConnectorFeedback({
        tone: json.connector?.status === "connected" || disconnect ? "ok" : "err",
        text: disconnect
          ? `Disconnected ${provider} — status reset to unconnected.`
          : json.connector?.status === "connected"
            ? `${json.connector.displayName} live verification passed (encrypted in vault).`
            : `${json.connector?.displayName ?? provider} status: ${json.connector?.status} (${json.connector?.lastError ?? "verification failed"}).`,
      });
    } catch (err) {
      setConnectorFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Connector update failed.",
      });
    } finally {
      setConnectorBusy(null);
    }
  };

  const handleIngestFromConnector = async (provider: HelpdeskProvider) => {
    setConnectorBusy(`${provider}:ingest`);
    setConnectorFeedback(null);
    try {
      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ingest", provider, limit: 20 }),
      });
      const json = (await res.json()) as { ok?: boolean; ingestedCount?: number; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setConnectorFeedback({
        tone: "ok",
        text: `Ingested ${json.ingestedCount ?? 0} real ticket(s) from ${provider} into live workspace.`,
      });
      await loadConnectors();
    } catch (err) {
      setConnectorFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Ticket ingestion failed.",
      });
    } finally {
      setConnectorBusy(null);
    }
  };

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
      {/* ===================================================================
          TWO-WAY LEAST-PRIVILEGE HELPDESK & INCIDENT CONNECTORS
         =================================================================== */}
      <section className="tactical-card space-y-4 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Plug className="h-4 w-4 text-emerald-400" />
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-100">
                Two-Way Helpdesk &amp; Incident Connectors
              </h1>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                AES-256-GCM VAULT · NON-FINANCIAL ONLY
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Connect Zendesk, Freshdesk, Intercom, or PagerDuty for ticket ingestion, private notes, tags, status updates, and incident assignment. Connectors honestly report{" "}
              <code className="text-amber-300">unconnected</code> until live credentials pass verification. Payment/refund execution is permanently disabled.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadConnectors()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#070C10] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 hover:border-emerald-500/40"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {connectorFeedback && (
          <div
            className={`rounded-md border px-3.5 py-2 font-mono text-xs ${
              connectorFeedback.tone === "ok"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/35 bg-rose-500/10 text-rose-300"
            }`}
          >
            {connectorFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {connectors.map((c) => {
            const isSel = activeConnector === c.provider;
            const statusCls =
              c.status === "connected"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : c.status === "auth_error"
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "border-slate-700 bg-[#070C10] text-slate-400";
            return (
              <button
                key={c.provider}
                type="button"
                onClick={() => setActiveConnector(c.provider)}
                className={`rounded-lg border p-3.5 text-left transition ${
                  isSel
                    ? "border-emerald-500/45 bg-[#101820]"
                    : "border-slate-800 bg-[#070C10] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold text-slate-100">
                    {c.displayName}
                  </span>
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase ${statusCls}`}>
                    {c.status}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400 line-clamp-2">{c.docsNote}</p>
                <div className="mt-2 font-mono text-[9.5px] text-slate-500">
                  Webhook: {c.webhookPath}
                </div>
              </button>
            );
          })}
        </div>

        {connectors
          .filter((c) => c.provider === activeConnector)
          .map((c) => {
            const draft = credDrafts[c.provider] ?? {};
            return (
              <div
                key={c.provider}
                className="rounded-lg border border-slate-800/90 bg-[#070C10] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="font-display text-sm font-bold text-slate-100">
                        {c.displayName} Credentials &amp; HMAC Webhook
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[10px]">
                      <span className="text-emerald-400">
                        ALLOWED: {c.allowedOperations.join(", ")}
                      </span>
                      <span className="text-slate-600">|</span>
                      <span className="text-rose-400">
                        PROHIBITED: {c.prohibitedOperations.join(", ")}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={connectorBusy !== null || c.status !== "connected"}
                      onClick={() => void handleIngestFromConnector(c.provider)}
                      className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-40"
                    >
                      Sync Real Tickets
                    </button>
                    {c.hasCredentials && (
                      <button
                        type="button"
                        disabled={connectorBusy !== null}
                        onClick={() => void handleSaveConnector(c.provider, true)}
                        className="rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {c.requiredCredentialFields.map((field) => (
                    <div key={field.key}>
                      <label className="mb-1 block font-mono text-[10px] text-slate-400">
                        {field.label}
                      </label>
                      <input
                        type={field.secret ? "password" : "text"}
                        value={draft[field.key] ?? ""}
                        onChange={(e) =>
                          setCredDrafts((prev) => ({
                            ...prev,
                            [c.provider]: {
                              ...(prev[c.provider] ?? {}),
                              [field.key]: e.target.value,
                            },
                          }))
                        }
                        placeholder={field.placeholder}
                        className="w-full rounded-md border border-slate-800 bg-[#05080B] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="mb-1 block font-mono text-[10px] text-slate-400">
                      Inbound Webhook HMAC Secret (Optional)
                    </label>
                    <input
                      type="password"
                      value={webhookSecretDraft[c.provider] ?? ""}
                      onChange={(e) =>
                        setWebhookSecretDraft((prev) => ({
                          ...prev,
                          [c.provider]: e.target.value,
                        }))
                      }
                      placeholder="whsec_..."
                      className="w-full rounded-md border border-slate-800 bg-[#05080B] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[10px] text-slate-500">
                    {c.lastError
                      ? `Last probe: ${c.lastError}`
                      : c.lastVerifiedAt
                        ? `Verified at ${c.lastVerifiedAt}`
                        : "Partner or Admin sign-in required to save & verify live connector credentials."}
                  </span>
                  <button
                    type="button"
                    disabled={connectorBusy !== null}
                    onClick={() => void handleSaveConnector(c.provider, false)}
                    className="rounded-md bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-emerald-400 disabled:opacity-40"
                  >
                    {connectorBusy === `${c.provider}:connect`
                      ? "Verifying Live..."
                      : `Verify & Connect ${c.displayName}`}
                  </button>
                </div>
              </div>
            );
          })}
      </section>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/15 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-100">
              Outbound Escalation Webhooks
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              <Lock className="h-3 w-3 text-emerald-400" />
              SSRF GUARD + HMAC-SHA256
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Dispatch signed SEV post-mortems and escalations to Slack, PagerDuty, or Linear via{" "}
            <code className="font-mono text-emerald-300">POST /api/webhook</code>. Private, loopback,
            and cloud metadata IPs are strictly blocked.
          </p>
        </div>

        {/* Select Incident Session to Test */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">Incident Payload:</label>
          <select
            value={resolvedSession?.sessionId ?? ""}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="rounded-md border border-slate-800/90 bg-[#0B1116] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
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
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/35 bg-rose-500/10 text-rose-300"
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
          {targets.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-800 bg-[#070C10] p-5 text-center text-xs text-slate-400">
              No outbound escalation webhooks configured yet. Add your real Slack, PagerDuty, Linear, or custom HTTPS endpoint below.
            </div>
          )}
          {targets.map((target) => {
            const isSelected = selectedTarget?.id === target.id;
            return (
              <div
                key={target.id}
                onClick={() => setSelectedTargetId(target.id)}
                className={`cursor-pointer rounded-lg border p-4 transition ${
                  isSelected
                    ? "border-emerald-500/45 bg-[#101820] shadow-[0_0_24px_-12px_rgba(16,185,129,0.5)]"
                    : "border-slate-800/90 bg-[#0B1116] hover:border-emerald-500/25 hover:bg-[#101820]/70"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Webhook className="h-4 w-4 text-emerald-400" />
                    <span className="font-display text-sm font-semibold text-slate-100">
                      {target.name}
                    </span>
                    <span className="rounded border border-slate-800 bg-[#070C10] px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                      {target.provider}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveTarget(target.id);
                    }}
                    className="rounded p-1 text-slate-500 transition hover:bg-[#15202B] hover:text-rose-400"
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
                    className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {target.triggerOn.map((tr) => (
                      <span
                        key={tr}
                        className="rounded border border-slate-800 bg-[#070C10] px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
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
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-emerald-500/35 hover:bg-[#15202B] disabled:opacity-40"
                    >
                      <FlaskConical className="h-3 w-3 text-emerald-400" />
                      Dry-Run
                    </button>
                    <button
                      type="button"
                      disabled={dispatchingId !== null}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDispatch(target, false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-2.5 py-1 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] disabled:opacity-40"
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
          <form onSubmit={handleAddTarget} className="tactical-card rounded-lg p-4">
            <div className="mb-3 text-xs font-medium text-slate-200">
              Add Webhook Destination (or test SSRF guard with e.g.{" "}
              <code className="font-mono text-amber-400">https://169.254.169.254/latest</code>)
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name (e.g. SRE Slack)"
                className="rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none sm:col-span-4"
              />
              <select
                value={newProvider}
                onChange={(e) => setNewProvider(e.target.value as WebhookProvider)}
                className="rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none sm:col-span-3"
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
                className="rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none sm:col-span-5"
              />
              <input
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                className="rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none sm:col-span-9"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] sm:col-span-3"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Target
              </button>
            </div>
          </form>
        </div>

        {/* Right: Signed JSON Payload Inspector */}
        <div className="tactical-card rounded-lg p-4 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-display text-xs font-semibold text-slate-100">
              Signed Payload Preview ({selectedTarget?.provider.toUpperCase() ?? "SLACK"})
            </span>
            <span className="font-mono text-[10px] text-emerald-400/80">
              X-OpsPilot-Signature: sha256=...
            </span>
          </div>
          <pre className="max-h-[420px] overflow-auto rounded-md border border-slate-800/90 bg-[#070C10] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
            {JSON.stringify(previewPayload, null, 2)}
          </pre>
        </div>
      </div>

      {/* Delivery Log Table */}
      <div className="tactical-card rounded-lg p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-400">
            Webhook Delivery Log ({deliveries.length})
          </h2>
        </div>

        {deliveries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No webhook deliveries recorded yet. Click Dry-Run or Dispatch Live on any destination
            above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/90 font-mono text-[10px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">HMAC Signature</th>
                  <th className="py-2 pr-3 text-right">Latency</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {deliveries.map((d) => (
                  <tr key={d.id} className="hover:bg-[#101820]/60">
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] tabular-nums text-slate-400">
                      {d.timestamp.slice(11, 19)}Z
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-100">{d.targetName}</td>
                    <td className="py-2.5 pr-3 font-mono text-[10px] text-slate-400">
                      {d.dryRun ? "DRY_RUN" : "LIVE"}
                    </td>
                    <td className="py-2.5 pr-3">
                      {d.status === "DELIVERED" || d.status === "DRY_RUN_OK" ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> {d.status}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-rose-400">
                          <XCircle className="h-3 w-3" /> {d.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[10px] text-slate-500">
                      {d.signature.slice(0, 22)}…
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[11px] tabular-nums text-slate-400">
                      {d.latencyMs}ms
                    </td>
                    <td className="max-w-xs truncate py-2.5 text-[11px] text-slate-400">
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
