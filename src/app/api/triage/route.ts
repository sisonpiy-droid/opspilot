import { NextResponse } from "next/server";
import { runTriageLoop } from "@/lib/agent/engine.ts";
import type { AgentConfig, IncidentInput } from "@/lib/agent/types.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      input?: IncidentInput;
      config?: AgentConfig;
    };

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

    const session = await runTriageLoop(sanitizedInput, body.config ?? {});
    return NextResponse.json({ session }, { status: 200 });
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
