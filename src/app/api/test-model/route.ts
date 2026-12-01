import { NextResponse } from "next/server";
import { testModelConnectivity } from "@/lib/agent/llm.ts";
import type { LlmProvider } from "@/lib/agent/types.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      provider?: LlmProvider;
      apiKey?: string;
      model?: string;
    };

    const provider: LlmProvider =
      body.provider && ["local", "gemini", "openai", "anthropic"].includes(body.provider)
        ? body.provider
        : "local";

    const result = await testModelConnectivity({
      provider,
      apiKey: body.apiKey,
      model: body.model,
    });

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        provider: "local",
        model: "unknown",
        latencyMs: 0,
        message: "Failed to run model connectivity check.",
      },
      { status: 500 }
    );
  }
}
