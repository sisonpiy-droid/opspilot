import { NextResponse } from "next/server";
import { resolveDefaultMode } from "@/lib/agent/llm.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  const defaultMode = resolveDefaultMode();
  return NextResponse.json(
    {
      status: "ok",
      service: "opspilot",
      version: "3.0.0",
      defaultMode,
      serverLlmConfigured: defaultMode !== "LOCAL_POLICY_ENGINE",
      providers: ["local", "gemini", "openai", "anthropic"],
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
      features: [
        "multi_ticket_inbox_batch_triage",
        "csv_zendesk_intercom_importer",
        "editable_custom_guardrails",
        "ssrf_hardened_webhooks",
        "opentelemetry_span_waterfall",
        "immutable_audit_ledger",
        "reproducible_3way_ablation_evals",
      ],
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
