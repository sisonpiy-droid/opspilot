// Project Ascension V3 — Real External Continuous Monitoring Loop (Loop F)

import crypto from 'node:crypto';
import { createControlPlaneRun } from './controlPlane';
import { extractCanonicalReadableText, safeFetchExternal } from './ssrf';
import {
  appendAuditLog,
  listMonitorSnapshots,
  loadPlatformState,
  mutatePlatformState,
  recordMonitorSnapshotRow,
} from './store';
import type {
  MonitorSchedule,
  MonitorSnapshot,
  NotificationItem,
  RequestPrincipal,
} from './types';

export const DEPLOYED_CRON_SCHEDULE = '0 6 * * *';

export interface CreateMonitorInput {
  label: string;
  sourceKey: string;
  targetUrl: string;
  sourceType?: MonitorSchedule['sourceType'];
  cadenceMinutes?: number;
}

export async function listMonitorsAndNotifications(principal: RequestPrincipal): Promise<{
  monitors: MonitorSchedule[];
  notifications: NotificationItem[];
  recentSnapshots: MonitorSnapshot[];
  deployedCronSchedule: string;
}> {
  const state = await loadPlatformState();
  const snapshots = await listMonitorSnapshots(principal.orgId, undefined, 20);
  return {
    monitors: state.monitors.filter((m) => m.orgId === principal.orgId),
    notifications: state.notifications.filter((n) => n.orgId === principal.orgId).slice(0, 40),
    recentSnapshots: snapshots,
    deployedCronSchedule: DEPLOYED_CRON_SCHEDULE,
  };
}

export async function registerExternalMonitor(
  principal: RequestPrincipal,
  input: CreateMonitorInput
): Promise<MonitorSchedule> {
  if (!input.label.trim()) throw new Error('Monitor label is required.');
  if (!input.targetUrl.trim()) throw new Error('A public HTTP(S) target URL is required.');
  const parsed = new URL(input.targetUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP(S) URLs can be monitored.');
  }

  return mutatePlatformState((state) => {
    const now = new Date().toISOString();
    const mon: MonitorSchedule = {
      id: `mon_${crypto.randomBytes(5).toString('hex')}`,
      orgId: principal.orgId,
      sourceKey: input.sourceKey.trim() || parsed.hostname,
      label: input.label.trim(),
      targetUrl: parsed.toString(),
      sourceType: input.sourceType ?? 'webpage',
      cadenceMinutes: Math.max(60, input.cadenceMinutes ?? 1440),
      cronExpression: DEPLOYED_CRON_SCHEDULE,
      enabled: true,
      lastStatus: 'idle',
      lastDeltaCount: 0,
      seenFingerprints: [],
      createdAt: now,
    };
    state.monitors.unshift(mon);
    appendAuditLog(state, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'monitor.created',
      resourceType: 'monitor',
      resourceId: mon.id,
      details: { targetUrl: mon.targetUrl, sourceType: mon.sourceType },
    });
    return structuredClone(mon);
  });
}

function computeLineDiff(prevText: string, nextText: string): {
  addedLines: string[];
  removedLines: string[];
  materialityScore: number;
  summary: string;
} {
  const norm = (s: string) =>
    s
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length >= 12);

  const prevSet = new Set(norm(prevText));
  const nextSet = new Set(norm(nextText));

  const addedLines = [...nextSet].filter((l) => !prevSet.has(l));
  const removedLines = [...prevSet].filter((l) => !nextSet.has(l));

  const totalChanged = addedLines.length + removedLines.length;
  const baselineSize = Math.max(1, prevSet.size);
  const ratio = totalChanged / baselineSize;

  const materialKeywords =
    /price|pricing|plan|₹|\$|crore|million|funding|raised|bis|regulation|launch|deprecated|enterprise|tariff/i;
  const keywordHits = [...addedLines, ...removedLines].filter((l) => materialKeywords.test(l)).length;

  let materialityScore = Math.min(100, Math.round(ratio * 65 + keywordHits * 18));
  if (totalChanged === 0) materialityScore = 0;

  const summary =
    totalChanged === 0
      ? 'No meaningful content change detected.'
      : `${addedLines.length} added line(s), ${removedLines.length} removed line(s) (${keywordHits} high-signal match(es)).`;

  return {
    addedLines: addedLines.slice(0, 8),
    removedLines: removedLines.slice(0, 8),
    materialityScore,
    summary,
  };
}

export interface MonitorPollResult {
  monitorId: string;
  label: string;
  url: string;
  status: MonitorSchedule['lastStatus'];
  httpStatus: number;
  changed: boolean;
  materialityScore: number;
  diffSummary: string;
  snapshotId?: string;
  error?: string;
}

export async function runContinuousMonitorTick(
  principal: RequestPrincipal,
  options?: { forcePollAll?: boolean; monitorId?: string; customFetcher?: typeof safeFetchExternal }
): Promise<{
  tickId: string;
  deployedCronSchedule: string;
  checkedMonitors: number;
  newMaterialDeltas: number;
  results: MonitorPollResult[];
  triggeredRunIds: string[];
  notificationsCreated: NotificationItem[];
  note?: string;
}> {
  const tickId = `tick_${crypto.randomBytes(4).toString('hex')}`;
  const state = await loadPlatformState();
  const fetcher = options?.customFetcher ?? safeFetchExternal;

  const targetMonitors = state.monitors.filter((m) => {
    if (principal.authMode !== 'scheduler-token' && m.orgId !== principal.orgId) return false;
    if (!m.enabled) return false;
    if (options?.monitorId && m.id !== options.monitorId) return false;
    if (options?.forcePollAll || !m.lastRunAt) return true;
    const elapsedMin = (Date.now() - new Date(m.lastRunAt).getTime()) / 60_000;
    return elapsedMin >= m.cadenceMinutes;
  });

  if (targetMonitors.length === 0) {
    return {
      tickId,
      deployedCronSchedule: DEPLOYED_CRON_SCHEDULE,
      checkedMonitors: 0,
      newMaterialDeltas: 0,
      results: [],
      triggeredRunIds: [],
      notificationsCreated: [],
      note: 'No due external monitors configured. Register a public URL monitor to enable autonomous tracking.',
    };
  }

  const results: MonitorPollResult[] = [];
  const notificationsCreated: NotificationItem[] = [];
  const triggeredRunIds: string[] = [];
  let newMaterialDeltas = 0;

  for (const mon of targetMonitors) {
    const now = new Date().toISOString();
    if (!mon.targetUrl) {
      results.push({
        monitorId: mon.id,
        label: mon.label,
        url: '',
        status: 'blocked_no_credentials',
        httpStatus: 0,
        changed: false,
        materialityScore: 0,
        diffSummary: 'Monitor has no targetUrl configured.',
        error: 'No targetUrl configured.',
      });
      continue;
    }

    const fetched = await fetcher(mon.targetUrl, { timeoutMs: 9000 });
    const isWaf =
      fetched.status === 403 ||
      fetched.status === 429 ||
      /cloudflare|just a moment|captcha/i.test(fetched.body.slice(0, 1200));

    if (!fetched.ok) {
      const nextStatus: MonitorSchedule['lastStatus'] = isWaf ? 'blocked_waf' : 'error';
      await mutatePlatformState((st) => {
        const target = st.monitors.find((x) => x.id === mon.id);
        if (target) {
          target.lastRunAt = now;
          target.lastStatus = nextStatus;
          target.lastHttpStatus = fetched.status;
          target.lastError = fetched.error || `HTTP ${fetched.status}`;
        }
      });
      results.push({
        monitorId: mon.id,
        label: mon.label,
        url: mon.targetUrl,
        status: nextStatus,
        httpStatus: fetched.status,
        changed: false,
        materialityScore: 0,
        diffSummary: isWaf
          ? `Blocked by bot/WAF protection (HTTP ${fetched.status}); reported honestly without bypassing access controls.`
          : fetched.error || `Fetch failed (HTTP ${fetched.status}).`,
        error: fetched.error,
      });
      continue;
    }

    const extracted = extractCanonicalReadableText(fetched.body);
    const contentHash = crypto.createHash('sha256').update(extracted.text).digest('hex').slice(0, 24);
    const priorSnaps = await listMonitorSnapshots(mon.orgId, mon.id, 1);
    const prevSnap = priorSnaps[0];

    let changed = false;
    let materialityScore = 0;
    let diffSummary = 'Initial baseline snapshot captured.';

    if (prevSnap) {
      if (prevSnap.contentHash !== contentHash) {
        const diff = computeLineDiff(prevSnap.extractedText, extracted.text);
        changed = diff.addedLines.length > 0 || diff.removedLines.length > 0;
        materialityScore = diff.materialityScore;
        diffSummary = diff.summary;
      } else {
        diffSummary = 'Unchanged (SHA-256 canonical text matches prior snapshot).';
      }
    }

    const snapshot: MonitorSnapshot = {
      id: `snap_${crypto.randomBytes(5).toString('hex')}`,
      monitorId: mon.id,
      orgId: mon.orgId,
      url: fetched.finalUrl,
      contentHash,
      httpStatus: fetched.status,
      title: extracted.title || mon.label,
      extractedText: extracted.text.slice(0, 12_000),
      diffSummary,
      materialityScore,
      fetchedAt: now,
    };
    await recordMonitorSnapshotRow(snapshot);

    const isMaterialDelta = changed && materialityScore >= 35;

    await mutatePlatformState((st) => {
      const target = st.monitors.find((x) => x.id === mon.id);
      if (target) {
        target.lastRunAt = now;
        target.lastStatus = 'ok';
        target.lastHttpStatus = fetched.status;
        target.lastError = undefined;
        target.lastContentHash = contentHash;
        target.lastDeltaCount = isMaterialDelta ? 1 : 0;
        if (!target.seenFingerprints.includes(contentHash)) {
          target.seenFingerprints.push(contentHash);
        }
      }

      if (isMaterialDelta) {
        newMaterialDeltas += 1;
        const evId = `ev_${crypto.randomBytes(5).toString('hex')}`;
        st.evidence.unshift({
          id: evId,
          orgId: mon.orgId,
          claim: `External change on ${mon.label}: ${diffSummary}`,
          classification: 'verified_fact',
          sourceUrl: fetched.finalUrl,
          documentRef: `snapshot:${snapshot.id}`,
          excerpt: extracted.text.slice(0, 500),
          sourceType: 'live_web',
          sourceReliability: 80,
          extractionMethod: 'monitor-snapshot-diff',
          evidenceVersion: 1,
          retrievedAt: now,
          citedEvidenceIds: [],
          contradictsEvidenceIds: [],
          reviewStatus: 'unreviewed',
          contentHash,
        });

        const notif: NotificationItem = {
          id: `ntf_${crypto.randomBytes(4).toString('hex')}`,
          orgId: mon.orgId,
          severity: materialityScore >= 70 ? 'critical' : 'warning',
          title: `Material Change Detected: ${mon.label}`,
          body: `${diffSummary} (${fetched.finalUrl})`,
          createdAt: now,
        };
        st.notifications.unshift(notif);
        notificationsCreated.push(notif);
      }

      appendAuditLog(st, {
        orgId: mon.orgId,
        actorId: principal.userId,
        actorRole: principal.role,
        action: 'monitor.polled',
        resourceType: 'monitor',
        resourceId: mon.id,
        details: {
          httpStatus: fetched.status,
          changed,
          materialityScore,
          snapshotId: snapshot.id,
        },
      });
    });

    if (isMaterialDelta) {
      const runPrincipal: RequestPrincipal = { ...principal, orgId: mon.orgId };
      const runRes = await createControlPlaneRun(runPrincipal, {
        workflowType: 'monitor_delta_investigation',
        loopType: 'F_monitoring',
        trigger: 'scheduled',
        objective: `Investigate verified external change on ${mon.label}: ${diffSummary}`,
        idempotencyKey: `mon_${mon.id}_${contentHash}`,
        approvalRequired: false,
        inputRefs: { targetUrl: fetched.finalUrl, snapshotId: snapshot.id },
      });
      triggeredRunIds.push(runRes.run.id);
    }

    results.push({
      monitorId: mon.id,
      label: mon.label,
      url: fetched.finalUrl,
      status: 'ok',
      httpStatus: fetched.status,
      changed,
      materialityScore,
      diffSummary,
      snapshotId: snapshot.id,
    });
  }

  return {
    tickId,
    deployedCronSchedule: DEPLOYED_CRON_SCHEDULE,
    checkedMonitors: targetMonitors.length,
    newMaterialDeltas,
    results,
    triggeredRunIds,
    notificationsCreated,
  };
}
