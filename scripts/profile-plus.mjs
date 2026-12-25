// Replay the actual director inputs of twenty-seat matches. Keep storage,
// simulated clients and the result sync outside the timed intervals.
import assert from 'node:assert/strict';
import { tasks } from '../lib/game/engine.ts';
import { propose, commitProposal } from '../lib/game/storyteller/director.ts';
import { startAutomatic } from '../lib/game/storyteller/start.ts';
import { pilot, seat, seen, start, playOut } from '../tests/pilot-table.ts';

const setup = [],
  scoring = [],
  commit = [];
let queue = 0,
  deaths = 0,
  heap = 0,
  bytes = 0;
function measure(samples, warmup, run) {
  const begin = performance.now();
  const value = run();
  if (!warmup) samples.push(performance.now() - begin);
  return value;
}
for (let i = -3; i < 40; i++) {
  const seed = 'plus-profile-' + i;
  const p = pilot({ plus: true, seats: 20, secret: () => seed });
  try {
    const lobby = structuredClone(p.table.game);
    measure(setup, i < 0, () => startAutomatic(lobby, seat(1), seed, 1000));
    const now = await start(p, 1000);
    for (const n of p.seats)
      bytes = Math.max(
        bytes,
        Buffer.byteLength(JSON.stringify(seen(p.table, n, now))),
      );
    await playOut(p, now, { execute: i % 5 === 0 ? 'others' : 'monster' });
    assert.equal(p.table.game.phase, 'ended', seed);
    for (const e of p.table.events) {
      if (e.kind !== 'step') continue;
      const { before: g, director: d, step, now: at } = e;
      queue = Math.max(queue, tasks(g).filter((t) => !t.done).length);
      deaths = Math.max(deaths, g.hms?.deathQueue.length ?? 0);
      if (
        step.kind !== 'night-task' ||
        !/^(hoflibrarian|teacher):/.test(step.task)
      )
        continue;
      const proposal = measure(scoring, i < 0, () => propose(g, d, 1, at));
      assert.ok(proposal && 'step' in proposal && !proposal.unranked);
      const turn = measure(commit, i < 0, () =>
        commitProposal(g, d, proposal, 1, at),
      );
      assert.ok(!('refused' in turn));
      heap = Math.max(heap, process.memoryUsage().heapUsed);
    }
  } finally {
    p.sqlite.close();
  }
}
function stats(samples) {
  assert.ok(samples.length);
  samples.sort((a, b) => a - b);
  return {
    n: samples.length,
    p95ms: +samples[Math.ceil(samples.length * 0.95) - 1].toFixed(3),
    maxMs: +samples.at(-1).toFixed(3),
  };
}
console.log({
  setup: stats(setup),
  clueProposal: stats(scoring),
  commit: stats(commit),
  maxNightTasks: queue,
  maxDeaths: deaths,
  maxInitialViewBytes: bytes,
  sampledHeapMiB: Math.ceil(heap / 2 ** 20),
});
