import { NextResponse } from "next/server";
import { dispatchEscalationWebhook } from "@/lib/agent/webhook.ts";
import type { TriageSession, WebhookProvider } from "@/lib/agent/types.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      targetName?: string;
      provider?: WebhookProvider;
      url?: string;
      secret?: string;
      dryRun?: boolean;
      session?: TriageSession;
    };

    if (!body?.url || typeof body.url !== "string") {
      return NextResponse.json(
        { error: "Missing required webhook target URL." },
        { status: 400 }
      );
    }

    if (!body.session || !body.session.sessionId) {
      return NextResponse.json(
        { error: "Missing required triage session payload." },
        { status: 400 }
      );
    }

    const provider: WebhookProvider =
      body.provider && ["slack", "pagerduty", "linear", "custom"].includes(body.provider)
        ? body.provider
        : "slack";

    const delivery = await dispatchEscalationWebhook({
      targetName: body.targetName?.trim() || `${provider.toUpperCase()} Escalation`,
      provider,
      url: body.url,
      secret: body.secret,
      dryRun: body.dryRun !== false,
      session: body.session,
    });

    const httpStatus = delivery.status === "BLOCKED_SSRF" ? 403 : 200;
    return NextResponse.json({ delivery }, { status: httpStatus });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to dispatch escalation webhook",
        detail: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
