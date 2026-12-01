import { NextResponse } from "next/server";
import { resolveDefaultMode } from "@/lib/agent/llm.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  const defaultMode = resolveDefaultMode();
  return NextResponse.json(
    {
      status: "ok",
      service: "opspilot",
      version: "1.0.0",
      defaultMode,
      serverLlmConfigured: defaultMode !== "HYBRID_DETERMINISTIC",
      guardrails: [
        "PROMPT_INJECTION_DEFENSE",
        "IDEMPOTENCY_LEDGER_CHECK",
        "MONETARY_THRESHOLD_HITL_GATE",
        "PII_REDACTION_COMPLIANCE",
      ],
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
