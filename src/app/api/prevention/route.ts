import { NextRequest, NextResponse } from "next/server";
import { resolvePrincipal } from "@/lib/platform/auth";
import {
  assignClusterOwner,
  buildDualLanguageDraft,
  classifyRootCauseSignature,
  clusterIncidentsForOrg,
  deleteOrgSopDocument,
  getOrgDeploymentMode,
  isValidDeploymentMode,
  listOrgSopDocuments,
  listPreventionState,
  markClusterMitigated,
  retrieveRelevantSopSections,
  setOrgDeploymentMode,
  upsertOrgSopDocument,
  verifyClusterRecurrence,
  type OrgSopDocument,
  type RootCauseSignature,
  type SopSection,
  type TicketClusterInput,
} from "@/lib/agent/preventionEngine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  const signatureParam = req.nextUrl.searchParams.get("signature") || undefined;
  const sopQuery = req.nextUrl.searchParams.get("q") || undefined;

  try {
    const data = await listPreventionState(principal, {
      signature: signatureParam as RootCauseSignature | undefined,
      sopQuery,
    });
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load prevention state." },
      { status: 500 }
    );
  }
}

interface PreventionPostBody {
  action?: string;
  tickets?: TicketClusterInput[];
  deploymentMode?: string;
  mode?: string;
  reason?: string;
  id?: string;
  code?: string;
  title?: string;
  category?: OrgSopDocument["category"];
  strictCapInr?: number;
  strictCapUsd?: number;
  sections?: SopSection[];
  query?: string;
  limit?: number;
  message?: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  externalResolutionVerified?: boolean;
  errorCode?: string;
  logsHint?: string;
  ledgerStatus?: string;
  trackingStatus?: string;
}

interface PreventionPatchBody {
  action?: string;
  clusterId?: string;
  owner?: string;
  ownerRole?: string;
  mitigationNote?: string;
  postFixTicketCount?: number;
  observationWindowHours?: number;
  verificationNote?: string;
  deploymentMode?: string;
  mode?: string;
  reason?: string;
  docId?: string;
}

export async function POST(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  let body: PreventionPostBody | null = null;

  try {
    body = (await req.json()) as PreventionPostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  try {
    if (body.action === "ingest_tickets" || body.action === "cluster_tickets") {
      if (!Array.isArray(body.tickets) || body.tickets.length === 0) {
        return NextResponse.json(
          { error: "Non-empty tickets array is required." },
          { status: 400 }
        );
      }
      const result = await clusterIncidentsForOrg(principal, body.tickets);
      return NextResponse.json(result, { status: 201 });
    }

    if (body.action === "set_deployment_mode") {
      const requestedMode = body.deploymentMode ?? body.mode;
      if (!isValidDeploymentMode(requestedMode)) {
        return NextResponse.json(
          {
            error:
              "Invalid deploymentMode. Expected observation | recommendation | human_approved | authorised_low_risk.",
          },
          { status: 400 }
        );
      }
      const updated = await setOrgDeploymentMode(
        principal,
        requestedMode,
        body.reason
      );
      return NextResponse.json(updated, { status: 200 });
    }

    if (body.action === "upsert_sop") {
      const doc = await upsertOrgSopDocument(principal, {
        id: body.id,
        code: body.code || "",
        title: body.title || "",
        category: body.category || "general",
        strictCapInr: body.strictCapInr,
        strictCapUsd: body.strictCapUsd,
        sections: Array.isArray(body.sections) ? body.sections : [],
      });
      return NextResponse.json({ document: doc }, { status: 201 });
    }

    if (body.action === "search_sop") {
      const docs = await listOrgSopDocuments(principal);
      const results = retrieveRelevantSopSections(
        body.query || "",
        docs,
        typeof body.limit === "number" ? Math.max(1, Math.min(20, body.limit)) : 5
      );
      return NextResponse.json({ results }, { status: 200 });
    }

    if (body.action === "analyze_multilingual") {
      const msg = typeof body.message === "string" ? body.message.trim() : "";
      if (!msg) {
        return NextResponse.json(
          { error: "Non-empty message string is required for multilingual analysis." },
          { status: 400 }
        );
      }
      const [deploymentMode, sopDocs] = await Promise.all([
        getOrgDeploymentMode(principal),
        listOrgSopDocuments(principal),
      ]);
      const classification = classifyRootCauseSignature({
        title: body.title || "",
        message: msg,
        errorCode: body.errorCode,
        logsHint: body.logsHint,
        ledgerStatus: body.ledgerStatus,
        trackingStatus: body.trackingStatus,
      });
      const dualDraft = buildDualLanguageDraft({
        message: msg,
        orderId: body.orderId,
        amount: body.amount,
        currency: body.currency,
        rootCauseSignature: classification.signature,
        sopDocuments: sopDocs,
        deploymentMode,
        externalResolutionVerified: Boolean(body.externalResolutionVerified),
      });
      return NextResponse.json(
        {
          classification,
          dualDraft,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Unknown action. Expected ingest_tickets | set_deployment_mode | upsert_sop | search_sop | analyze_multilingual.",
      },
      { status: 400 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Prevention operation failed.";
    const status = msg.startsWith("FORBIDDEN")
      ? 403
      : msg.includes("not found")
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  const principal = await resolvePrincipal(req);
  let body: PreventionPatchBody | null = null;

  try {
    body = (await req.json()) as PreventionPatchBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  try {
    if (body.action === "assign_owner") {
      if (!body.clusterId || !body.owner) {
        return NextResponse.json(
          { error: "clusterId and owner are required." },
          { status: 400 }
        );
      }
      const cluster = await assignClusterOwner(principal, {
        clusterId: body.clusterId,
        owner: body.owner,
        ownerRole: body.ownerRole,
      });
      return NextResponse.json({ cluster }, { status: 200 });
    }

    if (body.action === "mark_mitigated") {
      if (!body.clusterId) {
        return NextResponse.json({ error: "clusterId is required." }, { status: 400 });
      }
      const cluster = await markClusterMitigated(principal, {
        clusterId: body.clusterId,
        mitigationNote: body.mitigationNote,
      });
      return NextResponse.json({ cluster }, { status: 200 });
    }

    if (body.action === "verify_recurrence") {
      if (!body.clusterId || typeof body.postFixTicketCount !== "number") {
        return NextResponse.json(
          { error: "clusterId and numeric postFixTicketCount are required." },
          { status: 400 }
        );
      }
      const result = await verifyClusterRecurrence(principal, {
        clusterId: body.clusterId,
        postFixTicketCount: body.postFixTicketCount,
        observationWindowHours: body.observationWindowHours,
        verificationNote: body.verificationNote,
      });
      return NextResponse.json(result, { status: 200 });
    }

    if (body.action === "set_deployment_mode") {
      const requestedMode = body.deploymentMode ?? body.mode;
      if (!isValidDeploymentMode(requestedMode)) {
        return NextResponse.json(
          {
            error:
              "Invalid deploymentMode. Expected observation | recommendation | human_approved | authorised_low_risk.",
          },
          { status: 400 }
        );
      }
      const updated = await setOrgDeploymentMode(
        principal,
        requestedMode,
        body.reason
      );
      return NextResponse.json(updated, { status: 200 });
    }

    if (body.action === "delete_sop") {
      if (!body.docId) {
        return NextResponse.json({ error: "docId is required." }, { status: 400 });
      }
      const res = await deleteOrgSopDocument(principal, body.docId);
      return NextResponse.json(res, { status: 200 });
    }

    return NextResponse.json(
      {
        error:
          "Unknown PATCH action. Expected assign_owner | mark_mitigated | verify_recurrence | set_deployment_mode | delete_sop.",
      },
      { status: 400 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Prevention update failed.";
    const status = msg.startsWith("FORBIDDEN")
      ? 403
      : msg.includes("not found")
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
