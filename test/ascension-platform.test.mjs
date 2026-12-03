import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

// Isolate durable store to a clean temp dir for deterministic automated tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "opspilot-ascension-test-"));
process.env.ASCENSION_DATA_DIR = tmpDir;

const {
  getSessionCookieName,
  inviteOrgMember,
  loginWithPassword,
  registerUserAndOrg,
  resolvePrincipal,
} = await import("../src/lib/platform/auth.ts");
const {
  controlRunLifecycle,
  createControlPlaneRun,
  executeRunWithLease,
  listControlPlaneRuns,
  registerStepHandler,
} = await import("../src/lib/platform/controlPlane.ts");
const {
  auditEvidenceIntegrity,
  listEvidenceForPrincipal,
  recordEvidence,
} = await import("../src/lib/platform/evidence.ts");
const {
  searchOrgMemory,
  upsertEntityNode,
  writeOrgMemory,
} = await import("../src/lib/platform/memory.ts");
const { resetPlatformStoreCacheForTests } = await import("../src/lib/platform/store.ts");
const {
  assignClusterOwner,
  buildDualLanguageDraft,
  classifyRootCauseSignature,
  clusterIncidentsForOrg,
  deleteOrgSopDocument,
  detectComplaintLanguage,
  evaluateDeploymentModeGate,
  getOrgDeploymentMode,
  listOrgSopDocuments,
  listPreventionState,
  markClusterMitigated,
  resolveEffectivePolicy,
  retrieveRelevantSopSections,
  setOrgDeploymentMode,
  upsertOrgSopDocument,
  verifyClusterRecurrence,
  verifyExternalResolution,
} = await import("../src/lib/agent/preventionEngine.ts");
const { runTriageLoop } = await import("../src/lib/agent/engine.ts");
const healthRoute = await import("../src/app/api/health/route.ts");
const triageRoute = await import("../src/app/api/triage/route.ts");
const preventionRoute = await import("../src/app/api/prevention/route.ts");

test.after(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on Windows
  }
});

function makeCookieRequest(url, signedToken, init = {}) {
  const headers = new Headers(init.headers || {});
  if (signedToken) {
    headers.set("cookie", `${getSessionCookieName()}=${encodeURIComponent(signedToken)}`);
  }
  return new NextRequest(url, { ...init, headers });
}

test("A1. Auth registration, password login, signed session cookie & RBAC enforcement", async () => {
  resetPlatformStoreCacheForTests();
  const reg = await registerUserAndOrg({
    email: "admin@shieldops.io",
    password: "StrongPassword#2026",
    displayName: "Shield Admin",
    orgName: "ShieldOps Inc",
  });
  assert.equal(reg.principal.authenticated, true);
  assert.equal(reg.principal.role, "admin");

  // Invite analyst & viewer into the same org
  await inviteOrgMember(reg.principal, {
    email: "analyst@shieldops.io",
    displayName: "Shift Analyst",
    role: "analyst",
    temporaryPassword: "AnalystPass#2026",
  });
  await inviteOrgMember(reg.principal, {
    email: "viewer@shieldops.io",
    displayName: "Audit Viewer",
    role: "viewer",
    temporaryPassword: "ViewerPass#2026",
  });

  const analystLogin = await loginWithPassword({
    email: "analyst@shieldops.io",
    password: "AnalystPass#2026",
  });
  assert.equal(analystLogin.principal.role, "analyst");
  assert.equal(analystLogin.principal.orgId, reg.principal.orgId);

  // Verify signed session cookie resolves the exact authenticated principal
  const resolvedFromCookie = await resolvePrincipal(
    makeCookieRequest("http://localhost/api/auth/me", analystLogin.signedToken)
  );
  assert.equal(resolvedFromCookie.authenticated, true);
  assert.equal(resolvedFromCookie.email, "analyst@shieldops.io");

  // RBAC: Analyst MUST be blocked from inviting members or switching org deployment mode
  await assert.rejects(
    () =>
      inviteOrgMember(analystLogin.principal, {
        email: "extra@shieldops.io",
        displayName: "Extra",
        role: "viewer",
      }),
    /FORBIDDEN/
  );
  await assert.rejects(
    () => setOrgDeploymentMode(analystLogin.principal, "authorised_low_risk"),
    /FORBIDDEN/
  );

  // RBAC: Viewer MUST be blocked from editing SOPs
  const viewerLogin = await loginWithPassword({
    email: "viewer@shieldops.io",
    password: "ViewerPass#2026",
  });
  await assert.rejects(
    () =>
      upsertOrgSopDocument(viewerLogin.principal, {
        code: "SOP-VIEWER-BLOCK",
        title: "Unauthorized SOP",
        category: "general",
        sections: [{ sectionId: "1.1", heading: "H", body: "Body", tags: [] }],
      }),
    /FORBIDDEN/
  );
});

test("A2. Strict multi-tenant isolation across orgs & restricted room ACLs", async () => {
  const org1 = await registerUserAndOrg({
    email: "lead@tenant-one.io",
    password: "TenantOne#2026",
    displayName: "One Lead",
    orgName: "Tenant One Ops",
  });
  const org2 = await registerUserAndOrg({
    email: "lead@tenant-two.io",
    password: "TenantTwo#2026",
    displayName: "Two Lead",
    orgName: "Tenant Two Ops",
  });

  await recordEvidence(org1.principal, {
    claim: "Tenant One private incident claim",
    classification: "verified_fact",
    documentRef: "t1-log.txt",
    excerpt: "HTTP 504 on T1 checkout",
    sourceType: "internal_eval",
    sourceReliability: 95,
    extractionMethod: "unit-test",
    restrictedRoomId: "room_board_sensitive",
  });
  await writeOrgMemory(org1.principal, {
    layer: "semantic",
    title: "Tenant One Secret Rule",
    content: "Never expose T1 settlement accounts.",
    sourceRef: "t1-runbook",
  });
  const c1 = await clusterIncidentsForOrg(org1.principal, [
    {
      ticketId: "T1-900",
      title: "T1 courier hub stall",
      trackingStatus: "COURIER_HUB_STALL",
      message: "Shipment stuck at T1 hub.",
    },
  ]);

  const org2Ev = await listEvidenceForPrincipal(org2.principal);
  const org2Mem = await searchOrgMemory(org2.principal, { query: "Secret Rule" });
  const org2Prev = await listPreventionState(org2.principal);

  assert.equal(org2Ev.items.length, 0);
  assert.equal(org2Mem.memories.length, 0);
  assert.equal(org2Prev.clusters.length, 0);

  // Restricted room ACL: analyst inside org1 without room_board_sensitive cannot see restricted evidence
  await inviteOrgMember(org1.principal, {
    email: "junior@tenant-one.io",
    displayName: "Junior Analyst",
    role: "analyst",
    restrictedRoomIds: [],
    temporaryPassword: "JuniorPass#2026",
  });
  const junior = await loginWithPassword({
    email: "junior@tenant-one.io",
    password: "JuniorPass#2026",
  });
  const juniorEv = await listEvidenceForPrincipal(junior.principal);
  assert.equal(juniorEv.items.length, 0);

  // Cross-org mutation blocked
  await assert.rejects(
    () =>
      assignClusterOwner(org2.principal, {
        clusterId: c1.clusters[0].id,
        owner: "Unauthorized",
      }),
    /not found/i
  );
});

test("A3. Control Plane: idempotency, bounded approval gate, RBAC approval & DLQ retry", async () => {
  const reg = await registerUserAndOrg({
    email: "cp-admin@ctrlops.io",
    password: "CtrlPassword#2026",
    displayName: "CP Admin",
    orgName: "ControlPlane Ops",
  });

  // Duplicate idempotencyKey returns existing run
  const r1 = await createControlPlaneRun(reg.principal, {
    workflowType: "prevention_decision",
    loopType: "C_decision",
    objective: "Approve systemic checkout patch rollout",
    idempotencyKey: "idem-patch-001",
    approvalRequired: true,
  });
  const r2 = await createControlPlaneRun(reg.principal, {
    workflowType: "prevention_decision",
    loopType: "C_decision",
    objective: "Approve systemic checkout patch rollout",
    idempotencyKey: "idem-patch-001",
    approvalRequired: true,
  });
  assert.equal(r1.deduplicated, false);
  assert.equal(r2.deduplicated, true);
  assert.equal(r1.run.id, r2.run.id);
  assert.equal(r1.run.state, "awaiting_approval");

  // Approve gated run -> completes cleanly
  const approved = await controlRunLifecycle(
    reg.principal,
    r1.run.id,
    "approve",
    "Verified blast radius safe"
  );
  assert.equal(approved.state, "completed");
  assert.equal(approved.approvedBy, "cp-admin@ctrlops.io");

  // Real handler transient failure -> dead_letter -> retry_dlq -> completed
  let failCount = 0;
  registerStepHandler("test.dlq_transient_step", async () => {
    failCount += 1;
    if (failCount <= 2) {
      throw new Error("Simulated transient upstream 503");
    }
    return {
      status: "completed",
      summary: "Recovered cleanly after DLQ retry",
      output: { recovered: true },
      claimsProduced: 1,
      claimsSupported: 1,
    };
  });
  const dlq = await createControlPlaneRun(reg.principal, {
    workflowType: "monitor_retry_test",
    loopType: "A_research",
    objective: "Test DLQ recovery",
    approvalRequired: false,
    customSteps: [
      {
        stepId: "transient_1",
        name: "Transient Step",
        agentId: "ops_intake_classifier",
        handlerKey: "test.dlq_transient_step",
      },
    ],
  });
  // First execution fails -> 'failed' (retryCount=1); retry_dlq fails again -> retryCount=2 === maxRetries -> 'dead_letter'
  assert.equal(dlq.run.state, "failed");
  const dlq2 = await controlRunLifecycle(reg.principal, dlq.run.id, "retry_dlq");
  assert.equal(dlq2.state, "dead_letter");
  const recovered = await controlRunLifecycle(reg.principal, dlq.run.id, "retry_dlq");
  assert.equal(recovered.state, "completed");

  const listed = await listControlPlaneRuns(reg.principal);
  assert.ok(listed.summary.completed >= 2);
});

test("A4. 4-Layer Org Memory hybrid search, immutable supersession & entity deduplication", async () => {
  const reg = await registerUserAndOrg({
    email: "mem@memops.io",
    password: "MemPassword#2026",
    displayName: "Memory Lead",
    orgName: "Memory Ops",
  });

  const m1 = await writeOrgMemory(reg.principal, {
    layer: "procedural",
    title: "UPI Gateway 504 Retry Rule v1",
    content: "Wait 30 seconds before retrying UPI 504 transactions.",
    tags: ["upi", "504"],
    sourceRef: "SOP-1",
  });
  const m2 = await writeOrgMemory(reg.principal, {
    layer: "procedural",
    title: "UPI Gateway 504 Retry Rule v2",
    content: "Always require Idempotency-Key and wait 90 seconds before retrying UPI 504.",
    tags: ["upi", "504", "idempotency"],
    sourceRef: "SOP-2",
    supersedesMemoryId: m1.id,
  });

  const search = await searchOrgMemory(reg.principal, { query: "UPI 504 idempotency" });
  assert.ok(search.memories.length >= 2);
  assert.equal(search.memories[0].id, m2.id);
  const original = search.memories.find((m) => m.id === m1.id);
  assert.equal(original?.supersededBy, m2.id);

  // Entity resolution deduplication preserves temporal snapshots
  const e1 = await upsertEntityNode(reg.principal, {
    entityType: "vendor",
    name: "Razorpay Technologies Pvt Ltd",
    domainOrAlias: "https://www.razorpay.com/",
    sourceRef: "intake-1",
  });
  const e2 = await upsertEntityNode(reg.principal, {
    entityType: "vendor",
    name: "Razorpay",
    domainOrAlias: "razorpay.com",
    sourceRef: "intake-2",
  });
  assert.equal(e1.deduplicated, false);
  assert.equal(e2.deduplicated, true);
  assert.equal(e1.entity.id, e2.entity.id);
  assert.equal(e2.entity.snapshots.length, 2);
});

test("A5. Evidence Integrity Auditor detects stale, duplicate, circular, unsupported & contradictory claims", () => {
  const oldDate = new Date(Date.now() - 120 * 86_400_000).toISOString();
  const now = new Date().toISOString();

  const report = auditEvidenceIntegrity([
    {
      id: "EV-1",
      orgId: "org_x",
      claim: "Old claim",
      classification: "verified_fact",
      documentRef: "old.pdf",
      excerpt: "Same excerpt",
      sourceType: "uploaded_document",
      sourceReliability: 90,
      extractionMethod: "test",
      evidenceVersion: 1,
      publishedAt: oldDate,
      retrievedAt: now,
      citedEvidenceIds: ["EV-2"],
      contradictsEvidenceIds: ["EV-3"],
      contentHash: "dup_hash_1",
    },
    {
      id: "EV-2",
      orgId: "org_x",
      claim: "Circular claim",
      classification: "model_inference",
      documentRef: "note.md",
      excerpt: "Same excerpt",
      sourceType: "user_input",
      sourceReliability: 60,
      extractionMethod: "test",
      evidenceVersion: 1,
      retrievedAt: now,
      citedEvidenceIds: ["EV-1"],
      contradictsEvidenceIds: [],
      contentHash: "dup_hash_1",
    },
    {
      id: "EV-3",
      orgId: "org_x",
      claim: "Unsupported forecast",
      classification: "forecast",
      documentRef: "guess.txt",
      excerpt: "Guessing zero tickets next week",
      sourceType: "user_input",
      sourceReliability: 50,
      extractionMethod: "test",
      evidenceVersion: 1,
      retrievedAt: now,
      citedEvidenceIds: [],
      contradictsEvidenceIds: ["EV-1"],
      contentHash: "unique_hash_3",
    },
  ]);

  assert.ok(report.staleIds.includes("EV-1"));
  assert.equal(report.duplicateGroups.length, 1);
  assert.ok(report.circularCitationChains.length >= 1);
  assert.ok(report.unsupportedIds.includes("EV-3"));
  assert.equal(report.contradictionPairs.length, 1);
});

test("A6. Prevention Clustering, Recurrence Tracking & 4-Mode Deployment Enforcement", async () => {
  const reg = await registerUserAndOrg({
    email: "prev@prevops.io",
    password: "PrevPassword#2026",
    displayName: "Prevention VP",
    orgName: "Prevention Ops",
  });

  // Default mode starts at human_approved
  assert.equal(await getOrgDeploymentMode(reg.principal), "human_approved");

  // Switch modes server-side
  await setOrgDeploymentMode(reg.principal, "observation", "Shadow onboarding");
  assert.equal(await getOrgDeploymentMode(reg.principal), "observation");

  // Run triage under observation -> zero executed actions
  const obsSession = await runTriageLoop(
    {
      title: "Failed checkout ORD-T-01",
      customerEmail: "a@b.in",
      message: "Order ORD-T-01 failed after ₹1,100 payment. Refund please.",
    },
    { forceDeterministic: true, deploymentMode: "observation" }
  );
  assert.equal(
    obsSession.actions.filter((a) => a.status === "EXECUTED").length,
    0
  );
  assert.equal(obsSession.customerReply.sent, false);
  assert.notEqual(obsSession.status, "RESOLVED");

  // Verify external resolution honesty gate
  const failedExt = verifyExternalResolution({
    integrationName: "Stripe",
    attemptedAction: "issue_refund",
    confirmationStatus: "TIMEOUT",
    httpStatus: 504,
  });
  assert.equal(failedExt.externalResolutionVerified, false);
  assert.equal(failedExt.claimResolutionAllowed, false);

  const okExt = verifyExternalResolution({
    integrationName: "Stripe",
    attemptedAction: "issue_refund",
    confirmationStatus: "CONFIRMED",
    receiptId: "re_verified_123",
    httpStatus: 200,
  });
  assert.equal(okExt.externalResolutionVerified, true);

  // Cluster tickets + full mitigation/verification flow
  const clustered = await clusterIncidentsForOrg(reg.principal, [
    {
      ticketId: "P-1",
      title: "Promo SAVE10 not applied",
      errorCode: "PROMO_ENGINE_MISMATCH",
      message: "Coupon SAVE10 discount missing.",
    },
    {
      ticketId: "P-2",
      title: "Coupon SAVE10 mismatch on checkout",
      message: "Promo code SAVE10 didn't apply discount at checkout.",
    },
  ]);
  const promoCluster = clustered.clusters.find(
    (c) => c.signature === "promo_coupon_mismatch"
  );
  assert.ok(promoCluster);
  assert.equal(promoCluster.linkedTicketIds.length, 2);

  await assignClusterOwner(reg.principal, {
    clusterId: promoCluster.id,
    owner: "Pricing Squad",
  });
  const mit = await markClusterMitigated(reg.principal, {
    clusterId: promoCluster.id,
  });
  assert.equal(mit.status, "MITIGATED_UNVERIFIED");

  const ver = await verifyClusterRecurrence(reg.principal, {
    clusterId: promoCluster.id,
    postFixTicketCount: 0,
  });
  assert.equal(ver.verifiedResolved, true);
  assert.equal(ver.cluster.status, "VERIFIED_RESOLVED");
});

test("A7. Editable Org SOP Knowledge Base CRUD, Provenance Citations & Multilingual Drafts", async () => {
  const reg = await registerUserAndOrg({
    email: "sop@sopops.io",
    password: "SopPassword#2026",
    displayName: "SOP Admin",
    orgName: "SOP Ops",
  });

  const initialSops = await listOrgSopDocuments(reg.principal);
  assert.ok(initialSops.length >= 5);

  const created = await upsertOrgSopDocument(reg.principal, {
    code: "SOP-CUSTOM-99",
    title: "Fast-Track Hinglish UPI Escalation",
    category: "payments",
    strictCapInr: 1500,
    sections: [
      {
        sectionId: "9.1",
        heading: "Dual-Language UTR Confirmation",
        body: "Always reply in Hinglish and English when customer reports double debit with UTR verification.",
        tags: ["hinglish", "upi", "utr", "double-debit"],
        mandatoryGuardrail: true,
      },
    ],
  });
  assert.equal(created.version, 1);

  // Version bump on update
  const updated = await upsertOrgSopDocument(reg.principal, {
    code: "SOP-CUSTOM-99",
    title: "Fast-Track Hinglish UPI Escalation (Revised)",
    category: "payments",
    strictCapInr: 1500,
    sections: created.sections,
  });
  assert.equal(updated.version, 2);

  const sops = await listOrgSopDocuments(reg.principal);
  const citations = retrieveRelevantSopSections("hinglish upi utr double debit", sops, 3);
  assert.ok(citations.length >= 1);
  assert.equal(citations[0].docCode, "SOP-CUSTOM-99");
  assert.equal(citations[0].citationTag, "[SOP-CUSTOM-99 §9.1 v2]");

  // Multilingual detection + dual-language draft
  const detDevanagari = detectComplaintLanguage("नमस्ते मेरा पैसा दो बार कट गया कृपया मदद करें");
  assert.equal(detDevanagari.language, "hi");

  const draft = buildDualLanguageDraft({
    message: "Hola, tuve un cobro duplicado en mi pedido ORD-ES-99. Por favor reembolso.",
    orderId: "ORD-ES-99",
    amount: 75,
    currency: "USD",
    sopDocuments: sops,
    deploymentMode: "recommendation",
    externalResolutionVerified: false,
  });
  assert.equal(draft.detected.language, "es");
  assert.equal(draft.honestyGuardApplied, true);
  assert.ok(draft.localizedDraft.includes("Hola"));
  assert.ok(draft.englishDraft.includes("ORD-ES-99"));

  // Delete SOP cleanly
  const del = await deleteOrgSopDocument(reg.principal, "SOP-CUSTOM-99");
  assert.equal(del.deleted, true);
});

test("A8. HTTP Route Handlers: /api/health, /api/triage (400 + mode awareness), /api/prevention", async () => {
  const reg = await registerUserAndOrg({
    email: "http@apiops.io",
    password: "HttpPassword#2026",
    displayName: "API Admin",
    orgName: "API Ops",
  });

  // 1. /api/health includes storageMode, schemaVersion, authSecretConfigured, deploymentMode
  const healthRes = await healthRoute.GET(
    makeCookieRequest("http://localhost/api/health", reg.signedToken)
  );
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.status, "ok");
  assert.ok(
    ["postgresql", "sqlite-local-dev", "unconfigured-ephemeral-preview"].includes(
      healthJson.storageMode
    )
  );
  assert.equal(healthJson.schemaVersion, "0002_ascension_v3_normalized");
  assert.equal(typeof healthJson.databaseStatus, "object");
  assert.equal(typeof healthJson.authSecretConfigured, "boolean");
  assert.equal(healthJson.deploymentMode, "human_approved");

  // 2. /api/triage malformed JSON MUST return HTTP 400
  const badJsonRes = await triageRoute.POST(
    makeCookieRequest("http://localhost/api/triage", reg.signedToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad json",
    })
  );
  assert.equal(badJsonRes.status, 400);

  // 3. /api/triage reads active org deploymentMode ('human_approved') when omitted
  const triageRes = await triageRoute.POST(
    makeCookieRequest("http://localhost/api/triage", reg.signedToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: {
          title: "Low-value failed order ORD-HTTP-1",
          message: "Order ORD-HTTP-1 failed after ₹1,200 debit. Please refund.",
        },
        config: { forceDeterministic: true },
      }),
    })
  );
  assert.equal(triageRes.status, 200);
  const triageJson = await triageRes.json();
  assert.equal(triageJson.deploymentMode, "human_approved");
  assert.equal(triageJson.session.status, "AWAITING_APPROVAL");

  // 4. /api/prevention POST set_deployment_mode -> GET verifies persistence & SOP retrieval
  const modeRes = await preventionRoute.POST(
    makeCookieRequest("http://localhost/api/prevention", reg.signedToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "set_deployment_mode",
        deploymentMode: "recommendation",
      }),
    })
  );
  assert.equal(modeRes.status, 200);

  const getPrevRes = await preventionRoute.GET(
    makeCookieRequest("http://localhost/api/prevention?q=idempotency", reg.signedToken)
  );
  assert.equal(getPrevRes.status, 200);
  const prevJson = await getPrevRes.json();
  assert.equal(prevJson.deploymentMode, "recommendation");
  assert.ok(prevJson.sopSearchResults.length >= 1);

  // 5. /api/prevention PATCH malformed JSON returns 400
  const badPatch = await preventionRoute.PATCH(
    makeCookieRequest("http://localhost/api/prevention", reg.signedToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: "{not-json",
    })
  );
  assert.equal(badPatch.status, 400);
});
