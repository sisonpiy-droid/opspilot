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

  // Bulk import state
  const [rawPayload, setRawPayload] = useState<string>(SAMPLE_ZENDESK_JSON);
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#f7f8f8]">
            Import &amp; Create Support Tickets
          </h1>
          <p className="mt-1 text-xs text-[#8a8f98]">
            Ingest real Zendesk JSON, Intercom exports, RFC-4180 CSV batches, or file a manual
            incident directly into the operations queue.
          </p>
        </div>

        <div className="flex rounded-md border border-white/[0.07] bg-[#0f1011] p-0.5">
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={`rounded px-3 py-1.5 text-xs font-medium transition ${
              mode === "bulk"
                ? "bg-[#222428] text-[#f7f8f8]"
                : "text-[#8a8f98] hover:text-[#d0d6e0]"
            }`}
          >
            Bulk CSV / JSON Import
          </button>
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`rounded px-3 py-1.5 text-xs font-medium transition ${
              mode === "single"
                ? "bg-[#222428] text-[#f7f8f8]"
                : "text-[#8a8f98] hover:text-[#d0d6e0]"
            }`}
          >
            New Single Ticket
          </button>
        </div>
      </div>

      {mode === "bulk" ? (
        <div className="space-y-5">
          {/* Upload / Sample Controls */}
          <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#10b981]" />
                <span className="text-sm font-medium text-[#f7f8f8]">
                  Paste CSV / Zendesk / Intercom JSON or Upload File
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRawPayload(SAMPLE_ZENDESK_JSON)}
                  className="rounded-md border border-white/[0.07] bg-[#191a1b] px-2.5 py-1 font-mono text-[11px] text-[#d0d6e0] transition hover:bg-[#222428]"
                >
                  Load Zendesk JSON Sample
                </button>
                <button
                  type="button"
                  onClick={() => setRawPayload(SAMPLE_SUPPORT_CSV)}
                  className="rounded-md border border-white/[0.07] bg-[#191a1b] px-2.5 py-1 font-mono text-[11px] text-[#d0d6e0] transition hover:bg-[#222428]"
                >
                  Load Support CSV Sample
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
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#191a1b] px-2.5 py-1 text-xs font-medium text-[#f7f8f8] transition hover:bg-[#222428]"
                >
                  <FileUp className="h-3.5 w-3.5 text-[#10b981]" />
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
              className="w-full rounded-md border border-white/[0.07] bg-[#08090a] p-3 font-mono text-xs leading-relaxed text-[#d0d6e0] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
            />

            {/* Validation Status */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              {parsedBulk.ok ? (
                <div className="flex items-center gap-2 text-xs text-[#10b981]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Detected <strong className="font-mono">{parsedBulk.result.format}</strong> ·{" "}
                    <strong className="font-mono">{parsedBulk.result.tickets.length}</strong> valid
                    ticket(s) ready to enqueue
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#ef4444]">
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
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-3.5 py-2 text-xs font-medium text-[#f7f8f8] transition hover:bg-[#222428] disabled:cursor-not-allowed disabled:opacity-40"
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
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-3.5 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Import &amp; Batch Auto-Triage
                </button>
              </div>
            </div>
          </div>

          {/* Parsed Preview Table */}
          {parsedBulk.ok && (
            <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-4">
              <div className="mb-2.5 text-xs font-medium text-[#8a8f98]">
                Parsed Ticket Preview ({parsedBulk.result.tickets.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase text-[#62666d]">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Channel</th>
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Requester</th>
                      <th className="py-2">Message Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {parsedBulk.result.tickets.map((t, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 pr-3 font-mono text-[#62666d]">{idx + 1}</td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded border border-white/[0.07] bg-[#191a1b] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#d0d6e0]">
                            {t.channel ?? "intercom"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-[#f7f8f8]">{t.title}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#8a8f98]">
                          {t.customerEmail ?? "—"}
                        </td>
                        <td className="max-w-md truncate py-2.5 text-[#8a8f98]">{t.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-white/[0.07] bg-[#0f1011] p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Incident Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Duplicate UPI debit on ORD-88120"
                className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Customer Email
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="ops@company.com"
                className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 font-mono text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                Order ID (optional)
              </label>
              <input
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="ORD-88120"
                className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 font-mono text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
                  Payment ID (optional)
                </label>
                <input
                  type="text"
                  value={paymentId}
                  onChange={(e) => setPaymentId(e.target.value)}
                  placeholder="PAY-UPI-9921"
                  className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 font-mono text-xs text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">Channel</label>
                <select
                  value={channel}
                  onChange={(e) =>
                    setChannel(e.target.value as NonNullable<IncidentInput["channel"]>)
                  }
                  className="w-full rounded-md border border-white/[0.07] bg-[#08090a] px-3 py-2 text-xs text-[#f7f8f8] focus:border-[#10b981] focus:outline-none"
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
            <label className="mb-1.5 block text-xs font-medium text-[#d0d6e0]">
              Customer Message / Escalation Payload
            </label>
            <textarea
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Paste raw customer message, stack trace, or escalation text..."
              className="w-full rounded-md border border-white/[0.07] bg-[#08090a] p-3 text-xs leading-relaxed text-[#f7f8f8] placeholder-[#62666d] focus:border-[#10b981] focus:outline-none"
            />
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={!message.trim()}
              onClick={() => handleSingleSubmit(false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#191a1b] px-3.5 py-2 text-xs font-medium text-[#f7f8f8] transition hover:bg-[#222428] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Queue
            </button>
            <button
              type="button"
              disabled={!message.trim()}
              onClick={() => handleSingleSubmit(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#10b981] px-4 py-2 text-xs font-medium text-[#08090a] transition hover:bg-[#34d399] disabled:opacity-40"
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
