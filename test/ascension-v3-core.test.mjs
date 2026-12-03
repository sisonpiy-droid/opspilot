// Project Ascension V3 — Shared Core Architectural Verification Suite
// Proves every Section 2 & 3 fix:
//   2.1 Real executable handler invocation (missing/failing handler fails run, step dependency output chaining)
//   2.2 Zero fabricated telemetry (no 420 tokens / $0.0008 / 75% fake coverage when 0 evidence)
//   2.3 Durable worker lease & checkpoint resume across simulated crash/restart
//   2.4 Normalized relational SQL tables + strict DB fail-closed mode
//   2.5 Real external monitor snapshot diffing & WAF reporting
//   2.6 Security remediation (no unauthenticated admin escalation, tenant isolation, SSRF block, AES-256-GCM, HMAC)
//   3.0 Strict empty-workspace integrity for newly registered organisations

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ascension-v3-core-'));
process.env.ASCENSION_DATA_DIR = tmpDir;
delete process.env.DATABASE_URL;
delete process.env.OPENROUTER_API_KEY;

import { registerUserAndOrg, resolvePrincipal } from '../src/lib/platform/auth.ts';
import {
  claimAndExecutePendingRuns,
  createControlPlaneRun,
  executeRunWithLease,
  registerDefaultStepHandlers,
  registerStepHandler,
  unregisterStepHandler,
} from '../src/lib/platform/controlPlane.ts';
import {
  decryptSecretJson,
  encryptSecretJson,
  signWebhookPayload,
  verifyWebhookSignature,
} from '../src/lib/platform/crypto.ts';
import { getDb, resetDbConnectionForTest } from '../src/lib/platform/db.ts';
import { listOrgIntegrations } from '../src/lib/platform/integrations.ts';
import { registerExternalMonitor, runContinuousMonitorTick } from '../src/lib/platform/monitor.ts';
import { assertSafeExternalUrl } from '../src/lib/platform/ssrf.ts';
import {
  getDomainRecord,
  listDomainRecords,
  loadPlatformState,
  upsertDomainRecord,
} from '../src/lib/platform/store.ts';

test('2.6 Security: unauthenticated visitor gets viewer-only anonymous guest with ZERO restricted rooms', async () => {
  const guest = await resolvePrincipal();
  assert.equal(guest.authenticated, false);
  assert.equal(guest.authMode, 'anonymous-guest');
  assert.equal(guest.role, 'viewer');
  assert.deepEqual(guest.restrictedRoomIds, []);
});

test('3.0 Strict Empty Workspace + Tenant Isolation across two registered organisations', async () => {
  const alpha = await registerUserAndOrg({
    email: 'founder@alpha-fund.test',
    password: 'StrongPassword#2026',
    displayName: 'Alpha Partner',
    orgName: 'Alpha Capital',
  });
  const beta = await registerUserAndOrg({
    email: 'founder@beta-fund.test',
    password: 'StrongPassword#2026',
    displayName: 'Beta Partner',
    orgName: 'Beta Ventures',
  });

  const state = await loadPlatformState();
  // Brand new orgs MUST have zero fabricated seed companies, evidence, memories, runs, or outcomes
  assert.equal(state.entities.filter((e) => e.orgId === alpha.principal.orgId).length, 0);
  assert.equal(state.evidence.filter((e) => e.orgId === alpha.principal.orgId).length, 0);
  assert.equal(state.outcomes.filter((o) => o.orgId === alpha.principal.orgId).length, 0);

  // Write confidential record to Alpha and confirm Beta cannot read it
  await upsertDomainRecord(alpha.principal, 'confidential_memo', 'deal_001', { secretVal: 99 }, 'room_ic_confidential');
  const alphaRead = await getDomainRecord(alpha.principal, 'confidential_memo', 'deal_001');
  const betaRead = await getDomainRecord(beta.principal, 'confidential_memo', 'deal_001');
  const betaList = await listDomainRecords(beta.principal, 'confidential_memo');
  assert.equal(alphaRead?.payload.secretVal, 99);
  assert.equal(betaRead, null);
  assert.equal(betaList.length, 0);
});

test('2.1 & 2.2 Real executable handlers: dependency output chaining, 0% coverage on 0 evidence, NO fake tokens', async () => {
  const reg = await registerUserAndOrg({
    email: 'exec@real-handlers.test',
    password: 'StrongPassword#2026',
    displayName: 'Exec Test',
    orgName: 'Handler Verification Org',
  });

  let step2SawStep1Output = false;
  registerStepHandler('test.step_producer', async () => ({
    status: 'completed',
    summary: 'Produced real structured payload',
    output: { computedMultiplier: 42, sector: 'pet-nutrition' },
    claimsProduced: 1,
    claimsSupported: 0, // intentionally unsupported -> must yield 0% coverage!
    toolCallsExecuted: 1,
  }));
  registerStepHandler('test.step_consumer', async (ctx) => {
    const dep = ctx.dependencyOutputs['s1'];
    step2SawStep1Output = dep?.computedMultiplier === 42 && dep?.sector === 'pet-nutrition';
    return {
      status: 'completed',
      summary: `Consumed multiplier=${dep?.computedMultiplier}`,
      output: { doubled: Number(dep?.computedMultiplier ?? 0) * 2 },
      claimsProduced: 1,
      claimsSupported: 0,
      toolCallsExecuted: 1,
    };
  });

  const { run } = await createControlPlaneRun(reg.principal, {
    workflowType: 'dependency_chain_proof',
    loopType: 'A_research',
    objective: 'Prove step 2 consumes step 1 output with zero fabricated telemetry',
    approvalRequired: false,
    customSteps: [
      { stepId: 's1', handlerKey: 'test.step_producer', name: 'Produce Value', dependsOn: [] },
      { stepId: 's2', handlerKey: 'test.step_consumer', name: 'Consume Value', dependsOn: ['s1'] },
    ],
  });

  assert.equal(run.state, 'completed');
  assert.equal(step2SawStep1Output, true);
  assert.equal(run.steps[1].output.doubled, 84);
  // Zero fabricated telemetry checks:
  assert.equal(run.resourceUsage.tokensInput, null);
  assert.equal(run.resourceUsage.tokensOutput, null);
  assert.equal(run.resourceUsage.costUsd, null);
  assert.equal(run.resourceUsage.tokensEstimated, null);
  // Zero evidence -> MUST report 0% coverage (NEVER 75%!)
  assert.equal(run.validation.evidenceCoveragePct, 0);
});

test('2.1 Handler removal / failure MUST fail the workflow (never fake completion)', async () => {
  const reg = await registerUserAndOrg({
    email: 'failproof@real-handlers.test',
    password: 'StrongPassword#2026',
    displayName: 'Fail Proof',
    orgName: 'Failure Propagation Org',
  });

  // Unregister handler and prove workflow fails instead of blindly completing
  unregisterStepHandler('test.missing_handler');
  const missingRes = await createControlPlaneRun(reg.principal, {
    workflowType: 'missing_handler_test',
    loopType: 'A_research',
    objective: 'Must fail when handler is missing',
    approvalRequired: false,
    customSteps: [
      { stepId: 's1', handlerKey: 'test.missing_handler', name: 'Missing Step', dependsOn: [] },
    ],
  });
  assert.equal(missingRes.run.state, 'failed');
  assert.equal(missingRes.run.steps[0].status, 'failed');
  assert.match(missingRes.run.steps[0].error || '', /HANDLER_NOT_REGISTERED/);

  // Throwing handler must also fail and block downstream dependent step
  registerStepHandler('test.throwing_handler', async () => {
    throw new Error('REAL_UPSTREAM_FAILURE');
  });
  const throwRes = await createControlPlaneRun(reg.principal, {
    workflowType: 'throwing_handler_test',
    loopType: 'A_research',
    objective: 'Must fail when handler throws',
    approvalRequired: false,
    customSteps: [
      { stepId: 's1', handlerKey: 'test.throwing_handler', name: 'Throw Step', dependsOn: [] },
      { stepId: 's2', handlerKey: 'core.retrieve_context', name: 'Downstream Step', dependsOn: ['s1'] },
    ],
  });
  assert.equal(throwRes.run.state, 'failed');
  assert.equal(throwRes.run.steps[0].status, 'failed');
  assert.equal(throwRes.run.steps[1].status, 'pending');
  registerDefaultStepHandlers();
});

test('2.3 Durable worker lease & crash-restart checkpoint recovery', async () => {
  const reg = await registerUserAndOrg({
    email: 'worker@durable-resume.test',
    password: 'StrongPassword#2026',
    displayName: 'Worker Test',
    orgName: 'Durable Worker Org',
  });

  // Queue without inline execution (survives browser close)
  const { run: queued } = await createControlPlaneRun(reg.principal, {
    workflowType: 'durable_checkpoint_test',
    loopType: 'A_research',
    objective: 'Checkpoint after step 1, simulate restart, finish remaining steps',
    approvalRequired: false,
    queueOnly: true,
    customSteps: [
      { stepId: 'stp_1', handlerKey: 'core.retrieve_context', name: 'Step 1', dependsOn: [] },
      { stepId: 'stp_2', handlerKey: 'core.audit_evidence', name: 'Step 2', dependsOn: ['stp_1'] },
    ],
  });
  assert.equal(queued.state, 'queued');

  // Worker 1 executes ONLY 1 step and exits (simulating restart)
  const partial = await executeRunWithLease(queued.id, 'worker_a', { maxStepsPerTick: 1 });
  assert.equal(partial?.checkpointStepIndex, 1);
  assert.equal(partial?.steps[0].status, 'completed');
  assert.equal(partial?.steps[1].status, 'pending');

  // Force DB reconnect (simulates full app restart!) and set lease expired so Worker 2 recovers it
  await resetDbConnectionForTest();
  const db = await getDb();
  await db.query("UPDATE agent_runs SET state = 'running', lease_expires_at = '2020-01-01T00:00:00.000Z' WHERE id = $1", [queued.id]);

  const recovery = await claimAndExecutePendingRuns('worker_b_restarted', 5);
  assert.ok(recovery.completedRunIds.includes(queued.id));
});

test('2.4 Normalized relational tables exist & strict DB mode fails closed without DATABASE_URL', async () => {
  const db = await getDb();
  const tables = await db.query(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
  );
  const names = tables.rows.map((r) => r.name);
  for (const expected of [
    'organisations',
    'users',
    'agent_runs',
    'agent_run_steps',
    'evidence_ledger',
    'monitor_snapshots',
    'integrations',
    'domain_records',
  ]) {
    assert.ok(names.includes(expected), `Missing normalized table: ${expected}`);
  }
  assert.ok(!names.includes('ascension_app_state'), 'Legacy single-row JSONB blob table must not exist');

  // Strict DB mode check
  await resetDbConnectionForTest();
  process.env.ASCENSION_STRICT_DB = '1';
  await assert.rejects(() => getDb(), /DATABASE_NOT_CONFIGURED/);
  delete process.env.ASCENSION_STRICT_DB;
});

test('2.5 Real external monitor snapshot diffing detects material change & reports WAF honestly', async () => {
  const reg = await registerUserAndOrg({
    email: 'mon@external-diff.test',
    password: 'StrongPassword#2026',
    displayName: 'Monitor Test',
    orgName: 'External Monitoring Org',
  });

  const mon = await registerExternalMonitor(reg.principal, {
    label: 'Pricing Watch Target',
    sourceKey: 'pricing-watch',
    targetUrl: 'https://example.com/pricing',
    sourceType: 'webpage',
  });

  // Poll 1: baseline snapshot
  const poll1 = await runContinuousMonitorTick(reg.principal, {
    forcePollAll: true,
    customFetcher: async (url) => ({
      ok: true,
      url,
      finalUrl: url,
      status: 200,
      contentType: 'text/html',
      body: '<html><title>Pricing</title><body><p>Standard Pro plan is $25 per seat monthly.</p></body></html>',
      latencyMs: 12,
    }),
  });
  assert.equal(poll1.checkedMonitors, 1);
  assert.equal(poll1.newMaterialDeltas, 0);

  // Poll 2: material pricing change -> detects real diff & triggers run
  const poll2 = await runContinuousMonitorTick(reg.principal, {
    forcePollAll: true,
    customFetcher: async (url) => ({
      ok: true,
      url,
      finalUrl: url,
      status: 200,
      contentType: 'text/html',
      body: '<html><title>Pricing</title><body><p>Enterprise plan pricing raised to $49 per seat with BIS compliance.</p></body></html>',
      latencyMs: 14,
    }),
  });
  assert.equal(poll2.checkedMonitors, 1);
  assert.equal(poll2.newMaterialDeltas, 1);
  assert.equal(poll2.triggeredRunIds.length, 1);

  // Poll 3: Cloudflare 403 WAF -> reported honestly as blocked_waf
  const poll3 = await runContinuousMonitorTick(reg.principal, {
    forcePollAll: true,
    monitorId: mon.id,
    customFetcher: async (url) => ({
      ok: false,
      url,
      finalUrl: url,
      status: 403,
      contentType: 'text/html',
      body: 'Just a moment... Cloudflare security check',
      latencyMs: 10,
      error: 'Upstream returned HTTP 403',
    }),
  });
  assert.equal(poll3.results[0].status, 'blocked_waf');
});

test('2.6 Crypto, Webhook HMAC, SSRF guard & unverified integrations default to unconnected', async () => {
  // SSRF private/metadata URL rejection
  await assert.rejects(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), /SSRF_BLOCKED/);
  await assert.rejects(() => assertSafeExternalUrl('http://127.0.0.1:5432/'), /SSRF_BLOCKED/);
  await assert.rejects(() => assertSafeExternalUrl('file:///etc/passwd'), /SSRF_BLOCKED/);

  // AES-256-GCM encryption roundtrip
  const enc = encryptSecretJson({ apiKey: 'secret-token-123' });
  assert.ok(enc.startsWith('v1:'));
  assert.ok(!enc.includes('secret-token-123'));
  assert.equal(decryptSecretJson(enc).apiKey, 'secret-token-123');

  // Webhook HMAC verification
  const payload = JSON.stringify({ event: 'deal.updated', id: 'evt_1' });
  const sig = signWebhookPayload(payload, 'whsec_test_999');
  assert.equal(verifyWebhookSignature(payload, sig, 'whsec_test_999'), true);
  assert.equal(verifyWebhookSignature(payload, sig, 'wrong_secret'), false);

  // Integrations never show fake green "connected" status by default
  const reg = await registerUserAndOrg({
    email: 'int@vault.test',
    password: 'StrongPassword#2026',
    displayName: 'Vault Test',
    orgName: 'Integration Vault Org',
  });
  const list = await listOrgIntegrations(reg.principal);
  assert.ok(list.length >= 10);
  assert.ok(list.every((i) => i.status === 'unconnected'));
});
