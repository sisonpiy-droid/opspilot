#!/usr/bin/env node
// Project Ascension V3 — Persistent Standalone Background Worker
// Claims queued and expired-lease runs from PostgreSQL/SQLite and executes registered handlers durably.
// Survives browser closure and application restarts by resuming from persisted step checkpoints.
// Usage:
//   node --import tsx scripts/worker.mjs --once       (process pending batch & exit)
//   node --import tsx scripts/worker.mjs --poll=5000  (long-running daemon loop)

import { claimAndExecutePendingRuns } from '../src/lib/platform/controlPlane.ts';

const once = process.argv.includes('--once');
const pollArg = process.argv.find((a) => a.startsWith('--poll='));
const pollMs = Math.max(1000, Number(pollArg?.split('=')[1] || 5000));
const workerId = `daemon_${process.pid}_${Date.now().toString(36)}`;

async function tick() {
  const res = await claimAndExecutePendingRuns(workerId, 5);
  if (res.claimedRunIds.length > 0 || once) {
    console.log(JSON.stringify({ workerId, timestamp: new Date().toISOString(), ...res }));
  }
}

if (once) {
  await tick();
  process.exit(0);
} else {
  console.log(`[Ascension Worker ${workerId}] Started polling every ${pollMs}ms...`);
  while (true) {
    try {
      await tick();
    } catch (err) {
      console.error(`[Ascension Worker ${workerId}] Tick error:`, err);
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
