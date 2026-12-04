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
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#242934] pb-4">
        <div>
          <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            Import &amp; Create Support Tickets
          </h1>
          <p className="mt-1 text-xs text-[#A1A8B3]">
            Ingest Zendesk JSON, Intercom exports, RFC-4180 CSV batches, or file a manual incident directly into the queue.
          </p>
        </div>

        <div className="flex rounded-[4px] border border-[#242934] bg-[#090B0E] p-0.5">
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={`rounded-[3px] px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === "bulk"
                ? "bg-[#2563EB] text-white"
                : "text-[#A1A8B3] hover:text-[#F3F4F6]"
            }`}
          >
            Bulk CSV / JSON Import
          </button>
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`rounded-[3px] px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === "single"
                ? "bg-[#2563EB] text-white"
                : "text-[#A1A8B3] hover:text-[#F3F4F6]"
            }`}
          >
            New Single Ticket
          </button>
        </div>
      </div>

      {mode === "bulk" ? (
        <div className="space-y-4">
          {/* Upload / Sample Controls */}
          <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#60A5FA]" />
                <span className="text-sm font-semibold text-[#F3F4F6]">
                  Paste CSV / Zendesk / Intercom JSON or Upload File
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRawPayload(SAMPLE_ZENDESK_JSON)}
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
                >
                  Insert Format Example (JSON)
                </button>
                <button
                  type="button"
                  onClick={() => setRawPayload(SAMPLE_SUPPORT_CSV)}
                  className="rounded-[4px] border border-[#242934] bg-[#090B0E] px-2.5 py-1 font-mono text-[11px] text-[#A1A8B3] transition-colors hover:border-[#323946] hover:bg-[#1A1F28] hover:text-[#F3F4F6]"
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-2.5 py-1 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA]"
                >
                  <FileUp className="h-3.5 w-3.5 text-[#60A5FA]" />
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
              className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 font-mono text-xs leading-relaxed text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
            />

            {/* Validation Status */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              {parsedBulk.ok ? (
                <div className="flex items-center gap-2 text-xs text-[#4ADE80]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    Detected <strong className="font-mono">{parsedBulk.result.format}</strong> ·{" "}
                    <strong className="font-mono">{parsedBulk.result.tickets.length}</strong> valid
                    ticket(s) ready to enqueue
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#F87171]">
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3.5 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] disabled:cursor-not-allowed disabled:opacity-40"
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
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Import &amp; Batch Auto-Triage
                </button>
              </div>
            </div>
          </div>

          {/* Parsed Preview Table */}
          {parsedBulk.ok && (
            <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4">
              <div className="mb-2.5 font-mono text-xs font-medium uppercase tracking-wider text-[#A1A8B3]">
                Parsed Ticket Preview ({parsedBulk.result.tickets.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#242934] font-mono text-[10px] uppercase text-[#6E7685]">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Channel</th>
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Requester</th>
                      <th className="py-2">Message Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#242934]">
                    {parsedBulk.result.tickets.map((t, idx) => (
                      <tr key={idx} className="hover:bg-[#1A1F28]">
                        <td className="py-2.5 pr-3 font-mono text-[#6E7685]">{idx + 1}</td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded-[3px] border border-[#242934] bg-[#090B0E] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#F3F4F6]">
                            {t.channel ?? "intercom"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-[#F3F4F6]">{t.title}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#A1A8B3]">
                          {t.customerEmail ?? "—"}
                        </td>
                        <td className="max-w-md truncate py-2.5 text-[#A1A8B3]">{t.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-[6px] border border-[#242934] bg-[#13161C] p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                Incident Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Duplicate UPI debit on ORD-88120"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                Customer Email
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="ops@company.com"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                Order ID (optional)
              </label>
              <input
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="ORD-88120"
                className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
                  Payment ID (optional)
                </label>
                <input
                  type="text"
                  value={paymentId}
                  onChange={(e) => setPaymentId(e.target.value)}
                  placeholder="PAY-UPI-9921"
                  className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">Channel</label>
                <select
                  value={channel}
                  onChange={(e) =>
                    setChannel(e.target.value as NonNullable<IncidentInput["channel"]>)
                  }
                  className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] px-3 py-2 text-xs text-[#F3F4F6] focus:border-[#323946] focus:outline-none"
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
            <label className="mb-1.5 block text-xs font-medium text-[#F3F4F6]">
              Customer Message / Escalation Payload
            </label>
            <textarea
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Paste raw customer message, stack trace, or escalation text..."
              className="w-full rounded-[4px] border border-[#242934] bg-[#090B0E] p-3 text-xs leading-relaxed text-[#F3F4F6] placeholder-[#6E7685] focus:border-[#323946] focus:outline-none"
            />
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={!message.trim()}
              onClick={() => handleSingleSubmit(false)}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#323946] bg-[#1A1F28] px-3.5 py-1.5 text-xs font-medium text-[#F3F4F6] transition-colors hover:border-[#60A5FA] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Queue
            </button>
            <button
              type="button"
              disabled={!message.trim()}
              onClick={() => handleSingleSubmit(true)}
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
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
