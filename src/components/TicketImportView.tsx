"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Play,
  Plus,
  Send,
} from "lucide-react";
import {
  parseTicketImport,
  SAMPLE_SUPPORT_CSV,
  SAMPLE_ZENDESK_JSON,
} from "@/lib/agent/importer.ts";
import type { IncidentInput } from "@/lib/agent/types.ts";

interface TicketImportViewProps {
  onAddTickets: (
    tickets: IncidentInput[],
    source: "MANUAL" | "CSV_IMPORT" | "JSON_IMPORT",
    autoTriage: boolean
  ) => void;
}

export function TicketImportView({ onAddTickets }: TicketImportViewProps) {
  const [mode, setMode] = useState<"bulk" | "single">("bulk");

  // Bulk import state — starts empty (strict empty-workspace data policy; zero auto-filled sample tickets)
  const [rawPayload, setRawPayload] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Single ticket form state
  const [title, setTitle] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [orderId, setOrderId] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [channel, setChannel] = useState<NonNullable<IncidentInput["channel"]>>("intercom");
  const [message, setMessage] = useState("");

  const parsedBulk = useMemo(() => {
    if (!rawPayload.trim()) {
      return { ok: false as const, error: "Paste CSV rows or Zendesk/Intercom JSON above." };
    }
    try {
      const result = parseTicketImport(rawPayload);
      return { ok: true as const, result };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Failed to parse tickets.",
      };
    }
  }, [rawPayload]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawPayload(text);
    e.target.value = "";
  };

  const handleSingleSubmit = (autoTriage: boolean) => {
    if (!message.trim()) return;
    const ticket: IncidentInput = {
      title: title.trim() || "Customer Support Escalation",
      customerEmail: customerEmail.trim() || undefined,
      orderId: orderId.trim() || undefined,
      paymentId: paymentId.trim() || undefined,
      channel,
      message: message.trim(),
    };
    onAddTickets([ticket], "MANUAL", autoTriage);
    setTitle("");
    setCustomerEmail("");
    setOrderId("");
    setPaymentId("");
    setMessage("");
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/15 pb-4">
        <div>
          <h1 className="font-display text-lg font-bold tracking-tight text-slate-100">
            Import &amp; Create Support Tickets
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Ingest real Zendesk JSON, Intercom exports, RFC-4180 CSV batches, or file a manual
            incident directly into the operations queue.
          </p>
        </div>

        <div className="flex rounded-md border border-slate-800/90 bg-[#0B1116] p-0.5">
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={`rounded px-3 py-1.5 text-xs font-medium transition ${
              mode === "bulk"
                ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                : "border border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Bulk CSV / JSON Import
          </button>
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`rounded px-3 py-1.5 text-xs font-medium transition ${
              mode === "single"
                ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                : "border border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            New Single Ticket
          </button>
        </div>
      </div>

      {mode === "bulk" ? (
        <div className="space-y-5">
          {/* Upload / Sample Controls */}
          <div className="tactical-card rounded-lg p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-sm font-semibold text-slate-100">
                  Paste CSV / Zendesk / Intercom JSON or Upload File
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRawPayload(SAMPLE_ZENDESK_JSON)}
                  className="rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1 font-mono text-[11px] text-slate-300 transition hover:border-emerald-500/35 hover:bg-[#101820]"
                >
                  Insert Format Example (JSON)
                </button>
                <button
                  type="button"
                  onClick={() => setRawPayload(SAMPLE_SUPPORT_CSV)}
                  className="rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1 font-mono text-[11px] text-slate-300 transition hover:border-emerald-500/35 hover:bg-[#101820]"
                >
                  Insert Format Example (CSV)
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#070C10] px-2.5 py-1 text-xs font-medium text-slate-100 transition hover:border-emerald-500/35 hover:bg-[#101820]"
                >
                  <FileUp className="h-3.5 w-3.5 text-emerald-400" />
                  Upload .csv / .json
                </button>
              </div>
            </div>

            <textarea
              rows={10}
              value={rawPayload}
              onChange={(e) => setRawPayload(e.target.value)}
              spellCheck={false}
              placeholder="Paste CSV with headers (title,customer_email,order_id,message) or Zendesk/Intercom JSON..."
              className="w-full rounded-md border border-slate-800/90 bg-[#070C10] p-3 font-mono text-xs leading-relaxed text-slate-200 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />

            {/* Validation Status */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              {parsedBulk.ok ? (
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Detected <strong className="font-mono">{parsedBulk.result.format}</strong> ·{" "}
                    <strong className="font-mono">{parsedBulk.result.tickets.length}</strong> valid
                    ticket(s) ready to enqueue
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-rose-400">
                  <AlertCircle className="h-4 w-4" />
                  <span>{parsedBulk.error}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!parsedBulk.ok}
                  onClick={() => {
                    if (!parsedBulk.ok) return;
                    onAddTickets(
                      parsedBulk.result.tickets,
                      parsedBulk.result.format === "CSV" ? "CSV_IMPORT" : "JSON_IMPORT",
                      false
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#101820] px-3.5 py-2 text-xs font-medium text-slate-100 transition hover:border-emerald-500/35 hover:bg-[#15202B] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add to Inbox Queue
                </button>
                <button
                  type="button"
                  disabled={!parsedBulk.ok}
                  onClick={() => {
                    if (!parsedBulk.ok) return;
                    onAddTickets(
                      parsedBulk.result.tickets,
                      parsedBulk.result.format === "CSV" ? "CSV_IMPORT" : "JSON_IMPORT",
                      true
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Import &amp; Batch Auto-Triage
                </button>
              </div>
            </div>
          </div>

          {/* Parsed Preview Table */}
          {parsedBulk.ok && (
            <div className="tactical-card rounded-lg p-4">
              <div className="mb-2.5 font-mono text-xs font-medium uppercase tracking-wider text-slate-400">
                Parsed Ticket Preview ({parsedBulk.result.tickets.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800/90 font-mono text-[10px] uppercase text-slate-500">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Channel</th>
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Requester</th>
                      <th className="py-2">Message Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {parsedBulk.result.tickets.map((t, idx) => (
                      <tr key={idx} className="hover:bg-[#101820]/60">
                        <td className="py-2.5 pr-3 font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded border border-slate-800 bg-[#070C10] px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-200">
                            {t.channel ?? "intercom"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-100">{t.title}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                          {t.customerEmail ?? "—"}
                        </td>
                        <td className="max-w-md truncate py-2.5 text-slate-400">{t.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="tactical-card rounded-lg p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-200">
                Incident Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Duplicate UPI debit on ORD-88120"
                className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-200">
                Customer Email
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="ops@company.com"
                className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-200">
                Order ID (optional)
              </label>
              <input
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="ORD-88120"
                className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-200">
                  Payment ID (optional)
                </label>
                <input
                  type="text"
                  value={paymentId}
                  onChange={(e) => setPaymentId(e.target.value)}
                  placeholder="PAY-UPI-9921"
                  className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-200">Channel</label>
                <select
                  value={channel}
                  onChange={(e) =>
                    setChannel(e.target.value as NonNullable<IncidentInput["channel"]>)
                  }
                  className="w-full rounded-md border border-slate-800/90 bg-[#070C10] px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="intercom">Intercom</option>
                  <option value="zendesk">Zendesk</option>
                  <option value="pagerduty">PagerDuty</option>
                  <option value="slack">Slack</option>
                  <option value="email">Email</option>
                </select>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-medium text-slate-200">
              Customer Message / Escalation Payload
            </label>
            <textarea
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Paste raw customer message, stack trace, or escalation text..."
              className="w-full rounded-md border border-slate-800/90 bg-[#070C10] p-3 text-xs leading-relaxed text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={!message.trim()}
              onClick={() => handleSingleSubmit(false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-[#101820] px-3.5 py-2 text-xs font-medium text-slate-100 transition hover:border-emerald-500/35 hover:bg-[#15202B] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Queue
            </button>
            <button
              type="button"
              disabled={!message.trim()}
              onClick={() => handleSingleSubmit(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#05080B] transition hover:bg-[#34D399] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Create &amp; Triage Immediately
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
