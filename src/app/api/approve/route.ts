import { NextResponse } from "next/server";
import { resolveApproval } from "@/lib/agent/engine.ts";
import type { ApprovalRequest } from "@/lib/agent/types.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: ApprovalRequest | null = null;
  try {
    body = (await request.json()) as ApprovalRequest;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  try {
    if (!body?.sessionId || !body?.decision) {
      return NextResponse.json(
        { error: "Missing required sessionId or decision (APPROVE | REJECT | MODIFY | SIMULATE_ROLLBACK)" },
        { status: 400 }
      );
    }

    if (!["APPROVE", "REJECT", "MODIFY", "SIMULATE_ROLLBACK"].includes(body.decision)) {
      return NextResponse.json(
        { error: "Invalid decision. Expected APPROVE, REJECT, MODIFY, or SIMULATE_ROLLBACK." },
        { status: 400 }
      );
    }

    if (
      body.decision === "MODIFY" &&
      (typeof body.modifiedAmount !== "number" ||
        !Number.isFinite(body.modifiedAmount) ||
        body.modifiedAmount <= 0)
    ) {
      return NextResponse.json(
        { error: "MODIFY decision requires a positive numeric modifiedAmount." },
        { status: 400 }
      );
    }

    const session = resolveApproval(body);
    return NextResponse.json({ session }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
