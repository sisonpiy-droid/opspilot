"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck, Sparkles, X, Cpu } from "lucide-react";
import type { EngineMode, LlmProvider } from "@/lib/agent/types.ts";

interface ByokModalProps {
  open: boolean;
  onClose: () => void;
  provider: LlmProvider;
  apiKey: string;
  forceDeterministic: boolean;
  serverDefaultMode: EngineMode;
  onSave: (next: {
    provider: LlmProvider;
    apiKey: string;
    forceDeterministic: boolean;
  }) => void;
}

export function ByokModal({
  open,
  onClose,
  provider,
  apiKey,
  forceDeterministic,
  serverDefaultMode,
  onSave,
}: ByokModalProps) {
  const [draftProvider, setDraftProvider] = useState<LlmProvider>(provider);
  const [draftKey, setDraftKey] = useState<string>(apiKey);
  const [draftDeterministic, setDraftDeterministic] = useState<boolean>(forceDeterministic);

  if (!open) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      provider: draftProvider,
      apiKey: draftKey.trim(),
      forceDeterministic: draftDeterministic,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Dual-Mode Engine Configuration (BYOK)
              </h2>
              <p className="text-xs text-slate-400">
                Switch between Hybrid Deterministic and Live LLM synthesis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="space-y-4 p-5">
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-200">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Defense-in-Depth Guarantee
            </div>
            Regardless of engine mode, all 5 safety guardrail layers (Prompt-Injection Defense,
            Idempotency Check, Monetary/Blast-Radius HITL Gate, PII Redaction, and Layer 5 Fraud
            Velocity Rate Limit) execute deterministically in backend code.
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setDraftDeterministic(true)}
              className={`flex flex-col items-start rounded-lg border p-3 text-left transition ${
                draftDeterministic
                  ? "border-cyan-400/70 bg-cyan-500/10 text-white"
                  : "border-slate-800 bg-[#070B14] text-slate-400 hover:border-slate-700"
              }`}
            >
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                Hybrid Deterministic
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Zero-latency local tool-calling + policy state machine. Works offline with no key.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDraftDeterministic(false)}
              className={`flex flex-col items-start rounded-lg border p-3 text-left transition ${
                !draftDeterministic
                  ? "border-violet-400/70 bg-violet-500/10 text-white"
                  : "border-slate-800 bg-[#070B14] text-slate-400 hover:border-slate-700"
              }`}
            >
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                Live LLM Mode
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Uses Gemini or OpenAI for RCA & empathetic reply drafting + code guardrails.
              </p>
            </button>
          </div>

          {!draftDeterministic && (
            <div className="space-y-3 rounded-lg border border-slate-800 bg-[#070B14] p-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  LLM Provider
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftProvider("gemini")}
                    className={`rounded-md border px-3 py-2 text-xs font-medium ${
                      draftProvider === "gemini"
                        ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                        : "border-slate-800 bg-[#0F172A] text-slate-400"
                    }`}
                  >
                    Google Gemini (2.0 Flash)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftProvider("openai")}
                    className={`rounded-md border px-3 py-2 text-xs font-medium ${
                      draftProvider === "openai"
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                        : "border-slate-800 bg-[#0F172A] text-slate-400"
                    }`}
                  >
                    OpenAI (GPT-4o mini)
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  BYOK API Key{" "}
                  <span className="font-normal text-slate-500">
                    (memory-only, never stored on server)
                  </span>
                </label>
                <input
                  type="password"
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder={
                    draftProvider === "gemini"
                      ? "AIza... (or leave blank to use server GEMINI_API_KEY)"
                      : "sk-... (or leave blank to use server OPENAI_API_KEY)"
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Server env default:{" "}
                  <span className="font-mono text-slate-300">{serverDefaultMode}</span>
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              Apply Engine Mode
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
