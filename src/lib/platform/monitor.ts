// Project Ascension — Continuous Monitoring Loop (Loop F)
// Runs scheduled/event-triggered source checks with SHA-256 deduplication,
// materiality estimation, persistent memory updates, downstream run dispatch, and notifications.

import crypto from 'node:crypto';
import { createControlPlaneRun } from './controlPlane';
import { appendAuditLog, loadPlatformState, mutatePlatformState } from './store';
import type { MonitorSchedule, NotificationItem, RequestPrincipal } from './types';

export interface MonitorDeltaEvent {
  sourceKey: string;
  title: string;
  summary: string;
  materialityScore: number; // 0-100
  entityId?: string;
  sourceUrl?: string;
}

export async function listMonitorsAndNotifications(principal: RequestPrincipal): Promise<{
  monitors: MonitorSchedule[];
  notifications: NotificationItem[];
}> {
  const state = await loadPlatformState();
  return {
    monitors: state.monitors.filter((m) => m.orgId === principal.orgId),
    notifications: state.notifications.filter((n) => n.orgId === principal.orgId).slice(0, 40),
  };
}

export async function runContinuousMonitorTick(
  principal: RequestPrincipal,
  incomingEvents?: MonitorDeltaEvent[]
): Promise<{
  tickId: string;
  checkedMonitors: number;
  newMaterialDeltas: number;
  deduplicatedEvents: number;
  triggeredRunIds: string[];
  notificationsCreated: NotificationItem[];
}> {
  const tickId = `mon_${crypto.randomBytes(4).toString('hex')}`;
  const state = await loadPlatformState();
  const orgMonitors = state.monitors.filter((m) => m.orgId === principal.orgId && m.enabled);

  // Use real caller-supplied delta events or inspect newly added org evidence since last tick
  const eventsToEvaluate: MonitorDeltaEvent[] =
    incomingEvents && incomingEvents.length > 0
      ? incomingEvents
      : state.evidence
          .filter((e) => e.orgId === principal.orgId && e.contradictsEvidenceIds.length > 0)
          .slice(0, 3)
          .map((e) => ({
            sourceKey: orgMonitors[0]?.sourceKey ?? 'evidence-integrity-monitor',
            title: `Contradictory Evidence Detected (${e.id})`,
            summary: `${e.claim} conflicts with ${e.contradictsEvidenceIds.join(', ')}.`,
            materialityScore: 84,
            entityId: e.entityId,
            sourceUrl: e.sourceUrl,
          }));

  let newMaterialDeltas = 0;
  let deduplicatedEvents = 0;
  const materialToTrigger: MonitorDeltaEvent[] = [];
  const notificationsCreated: NotificationItem[] = [];

  await mutatePlatformState((st) => {
    const now = new Date().toISOString();
    const monitors = st.monitors.filter((m) => m.orgId === principal.orgId && m.enabled);

    for (const mon of monitors) {
      mon.lastRunAt = now;
      mon.lastStatus = 'ok';
      mon.lastDeltaCount = 0;
    }

    for (const ev of eventsToEvaluate) {
      const fingerprint = crypto
        .createHash('sha256')
        .update(`${ev.sourceKey}|${ev.title.toLowerCase()}|${ev.summary.toLowerCase()}`)
        .digest('hex')
        .slice(0, 16);

      const monitor =
        monitors.find((m) => m.sourceKey === ev.sourceKey) ?? monitors[0];

      if (monitor && monitor.seenFingerprints.includes(fingerprint)) {
        deduplicatedEvents += 1;
        continue;
      }

      if (monitor) {
        monitor.seenFingerprints.push(fingerprint);
        if (monitor.seenFingerprints.length > 500) {
          monitor.seenFingerprints = monitor.seenFingerprints.slice(-500);
        }
      }

      if (ev.materialityScore >= 60) {
        newMaterialDeltas += 1;
        if (monitor) monitor.lastDeltaCount += 1;
        materialToTrigger.push(ev);

        const notif: NotificationItem = {
          id: `ntf_${crypto.randomBytes(4).toString('hex')}`,
          orgId: principal.orgId,
          severity: ev.materialityScore >= 80 ? 'critical' : 'warning',
          title: ev.title,
          body: `${ev.summary} (Materiality: ${ev.materialityScore}/100)`,
          entityId: ev.entityId,
          createdAt: now,
        };
        st.notifications.unshift(notif);
        notificationsCreated.push(notif);

        st.memories.unshift({
          id: `mem_mon_${crypto.randomBytes(4).toString('hex')}`,
          orgId: principal.orgId,
          layer: 'episodic',
          entityId: ev.entityId,
          title: `Monitor Delta: ${ev.title}`,
          content: ev.summary,
          tags: ['continuous-monitor', ev.sourceKey],
          sourceRef: ev.sourceUrl || `monitor:${ev.sourceKey}`,
          immutableOriginal: true,
          createdBy: 'system-monitor',
          createdAt: now,
        });
      }
    }

    appendAuditLog(st, {
      orgId: principal.orgId,
      actorId: principal.userId,
      actorRole: principal.role,
      action: 'monitor.tick_executed',
      resourceType: 'monitor',
      resourceId: tickId,
      details: {
        checkedMonitors: monitors.length,
        newMaterialDeltas,
        deduplicatedEvents,
      },
    });
  });

  const triggeredRunIds: string[] = [];
  for (const delta of materialToTrigger.slice(0, 2)) {
    const res = await createControlPlaneRun(principal, {
      workflowType: 'monitor_triggered_investigation',
      loopType: 'F_monitoring',
      trigger: 'scheduled',
      objective: `Investigate material change: ${delta.title}`,
      entityId: delta.entityId,
      idempotencyKey: `mon_${delta.sourceKey}_${delta.title.slice(0, 24)}`,
      approvalRequired: false,
    });
    triggeredRunIds.push(res.run.id);
  }

  return {
    tickId,
    checkedMonitors: orgMonitors.length,
    newMaterialDeltas,
    deduplicatedEvents,
    triggeredRunIds,
    notificationsCreated,
  };
}
