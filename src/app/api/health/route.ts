import { NextRequest, NextResponse } from "next/server";
import { resolveDefaultMode } from "@/lib/agent/llm.ts";
import { getOrgDeploymentMode } from "@/lib/agent/preventionEngine";
import { isAuthSecretConfigured, resolvePrincipal } from "@/lib/platform/auth";
import { getStorageMode, loadPlatformState } from "@/lib/platform/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const defaultMode = resolveDefaultMode();
  const [principal, state] = await Promise.all([
    resolvePrincipal(req),
    loadPlatformState(),
  ]);
  const deploymentMode = await getOrgDeploymentMode(principal);

  return NextResponse.json(
    {
      status: "ok",
      service: "opspilot",
      version: "3.0.0",
      defaultMode,
      serverLlmConfigured: defaultMode !== "LOCAL_POLICY_ENGINE",
      storageMode: getStorageMode(),
      schemaVersion: state.schemaVersion,
      authSecretConfigured: isAuthSecretConfigured(),
      deploymentMode,
      activeOrgId: principal.orgId,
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
        "systemic_root_cause_prevention_clustering",
        "four_safe_deployment_modes",
        "editable_org_sop_knowledge_base",
        "multilingual_dual_language_intake",
      ],
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
