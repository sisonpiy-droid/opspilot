import { NextResponse } from "next/server";
import { resolveDefaultMode } from "@/lib/agent/llm.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  const defaultMode = resolveDefaultMode();
  return NextResponse.json(
    {
      status: "ok",
      service: "opspilot",
      version: "2.0.0",
      defaultMode,
      serverLlmConfigured: defaultMode !== "HYBRID_DETERMINISTIC",
      nodes: 7,
      investigationTools: [
        "lookup_payments_ledger",
        "query_server_logs",
        "search_policy_kb",
        "get_customer_profile",
        "check_upstream_status_page",
        "detect_correlated_incidents",
      ],
      guardrails: [
        "PROMPT_INJECTION_DEFENSE",
        "IDEMPOTENCY_LEDGER_CHECK",
        "MONETARY_THRESHOLD_HITL_GATE",
        "PII_REDACTION_COMPLIANCE",
        "FRAUD_VELOCITY_RATE_LIMIT",
      ],
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
