import { NextResponse } from "next/server";
import { runTriageLoop } from "@/lib/agent/engine.ts";
import { analyzeMultilingualTicket } from "@/lib/agent/multilingual";
import {
  classifyRootCauseSignature,
  detectComplaintLanguage,
  getOrgDeploymentMode,
  isValidDeploymentMode,
  listOrgSopDocuments,
  retrieveRelevantSopSections,
} from "@/lib/agent/preventionEngine";
import "@/lib/agent/v3Handlers";
import type { AgentConfig, DeploymentMode, IncidentInput } from "@/lib/agent/types.ts";
import { resolvePrincipal } from "@/lib/platform/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: {
    input?: IncidentInput;
    config?: AgentConfig;
    deploymentMode?: DeploymentMode;
  } | null = null;
  try {
    body = (await request.json()) as {
      input?: IncidentInput;
      config?: AgentConfig;
      deploymentMode?: DeploymentMode;
    };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  try {
    const input = body.input;
    if (!input || !input.message || typeof input.message !== "string") {
      return NextResponse.json(
        { error: "Missing required incident input.message" },
        { status: 400 }
      );
    }

    const sanitizedInput: IncidentInput = {
      presetId: input.presetId,
      title: input.title?.trim() || "Customer Support Escalation",
      customerEmail: input.customerEmail?.trim() || undefined,
      orderId: input.orderId?.trim() || undefined,
      paymentId: input.paymentId?.trim() || undefined,
      message: input.message.trim(),
      channel: input.channel || "intercom",
    };

    const requestedMode = body.deploymentMode ?? body.config?.deploymentMode;
    if (requestedMode !== undefined && !isValidDeploymentMode(requestedMode)) {
      return NextResponse.json(
        {
          error:
            "Invalid deploymentMode. Expected observation | recommendation | human_approved | authorised_low_risk.",
        },
        { status: 400 }
      );
    }

    const principal = await resolvePrincipal(request);
    const activeDeploymentMode: DeploymentMode =
      requestedMode ?? (await getOrgDeploymentMode(principal));

    const effectiveConfig: AgentConfig = {
      ...(body.config ?? {}),
      deploymentMode: activeDeploymentMode,
    };

    const [session, sopDocs, multilingualAnalysis] = await Promise.all([
      runTriageLoop(sanitizedInput, effectiveConfig),
      listOrgSopDocuments(principal),
      analyzeMultilingualTicket(input.message, {
        title: sanitizedInput.title,
        customInjectionPatterns: effectiveConfig.customInjectionPatterns,
        customPiiRules: effectiveConfig.customPiiRules,
      }),
    ]);

    const languageAnalysis = detectComplaintLanguage(
      `${sanitizedInput.title} ${sanitizedInput.message}`
    );
    const rootCauseClassification = classifyRootCauseSignature({
      title: sanitizedInput.title,
      message: sanitizedInput.message,
      errorCode: session.entities.errorCode ?? undefined,
    });
    const matchedSops = retrieveRelevantSopSections(
      `${rootCauseClassification.signature.replace(/_/g, " ")} ${sanitizedInput.title} ${sanitizedInput.message}`,
      sopDocs,
      3
    );

    return NextResponse.json(
      {
        session,
        deploymentMode: activeDeploymentMode,
        languageAnalysis,
        multilingualAnalysis,
        rootCauseClassification,
        matchedSops,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to run OpsPilot triage loop",
        detail: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
