import { NextRequest, NextResponse } from "next/server";
import { resolveDefaultMode } from "@/lib/agent/llm.ts";
import { getOrgDeploymentMode } from "@/lib/agent/preventionEngine";
import { OPS_V3_HANDLER_KEYS } from "@/lib/agent/v3Handlers";
import { isAuthSecretConfigured, resolvePrincipal } from "@/lib/platform/auth";
import { listRegisteredStepHandlers } from "@/lib/platform/controlPlane";
import { getDbStatusSummary, getStorageMode, loadPlatformState } from "@/lib/platform/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const defaultMode = resolveDefaultMode();
  const [principal, state] = await Promise.all([
    resolvePrincipal(req),
    loadPlatformState(),
  ]);
  const deploymentMode = await getOrgDeploymentMode(principal);
  const databaseStatus = getDbStatusSummary();

  return NextResponse.json(
    {
      status: "ok",
      service: "opspilot",
      version: "3.0.0",
      defaultMode,
      serverLlmConfigured: defaultMode !== "LOCAL_POLICY_ENGINE",
      llmRoutingPolicy: "google-only-openrouter",
      storageMode: getStorageMode(),
      schemaVersion: state.schemaVersion,
      databaseStatus,
      authSecretConfigured: isAuthSecretConfigured(),
      deploymentMode,
      activeOrgId: principal.orgId,
      providers: ["local", "gemini"],
      paymentExecutionPermitted: false,
      shadowModeAvailable: true,
      registeredV3Handlers: [...OPS_V3_HANDLER_KEYS],
      registeredStepHandlersCount: listRegisteredStepHandlers().length,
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
        "strict_empty_workspace_zero_fake_tickets",
        "multilingual_en_hi_hinglish_regional_verbatim_preserved",
        "configurable_org_policy_engine_domain_records",
        "two_way_least_privilege_helpdesk_connectors",
        "first_class_read_only_shadow_mode_reports",
        "real_executable_control_plane_v3_handlers",
        "isolated_safety_and_rollback_simulation_sandbox",
        "ssrf_hardened_webhooks",
        "opentelemetry_span_waterfall",
        "immutable_audit_ledger",
        "systemic_root_cause_prevention_clustering",
        "four_safe_deployment_modes",
      ],
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
