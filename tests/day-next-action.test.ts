// The Storyteller's day card: in every day phase one control moves the day
// forward, named in words; pressing it names the following step; a death
// waiting to be resolved comes first; a step the rules hold back carries
// its reason; every other control of the phase stays below the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { type Game } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { enqueueDeath } from '../lib/game/hms.ts';
import { view } from '../lib/game/view.ts';
import { buildFixture, type FixtureId } from '../lib/staging/fixtures.ts';
import { controlValues } from '../app/table/page/pending.ts';
import { dayNextAction, waitingReason } from '../app/table/page/next-action.ts';

const host = { id: 'host', host: true };
const NOW = Date.now();

const next = (g: Game) => {
  const v = view(g, host, 1, NOW);
  return { v, day: dayNextAction(v.phase, v.controls) };
};

const STEPS: [FixtureId, string, string][] = [
  ['discovery', 'Start discussion', 'advance'],
  ['discussion', 'Open nominations', 'advance'],
  ['nomination', 'End the day', 'advance'],
  ['defense', 'Start the vote', 'advance'],
  ['voting', 'Close the vote', 'advance'],
  ['day-review', 'No execution', 'noExecution'],
];

void test('every day phase names its step forward, and every other control stays', () => {
  for (const [fixture, label, action] of STEPS) {
    const { v, day } = next(buildFixture(fixture, NOW));
    assert.ok(day, fixture);
    assert.equal(day.next.label, label, fixture);
    assert.equal(day.next.control?.action, action, fixture);
    assert.equal(day.next.control?.title, label, fixture);
    assert.equal(day.next.reason, undefined, fixture);
    assert.deepEqual(
      [day.next.control, ...day.rest].map((c) => c?.action).sort(),
      v.controls.map((c) => c.action).sort(),
      fixture,
    );
  }
});

void test('pressing the step forward moves the day on and names the following step', () => {
  const g = buildFixture('discovery', NOW);
  const labels: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { day } = next(g);
    labels.push(day!.next.label);
    const c = day!.next.control!;
    execute(g, host, { action: c.action, ...controlValues(c) }, NOW + i);
  }
  labels.push(next(g).day!.next.label);
  assert.deepEqual(labels, [
    'Start discussion',
    'Open nominations',
    'End the day',
  ]);
  // Closing nominations opens the day's review. Its step is the ruling, and
  // then the night.
  const c = next(g).day!.next.control!;
  execute(g, host, { action: c.action, ...controlValues(c) }, NOW + 3);
  assert.equal(g.phase, 'dayReview');
  assert.equal(next(g).day!.next.label, 'No execution');
  execute(g, host, { action: 'noExecution' }, NOW + 4);
  assert.equal(next(g).day!.next.label, `Start night ${g.night + 1}`);
  assert.equal(next(g).day!.next.control?.action, 'finishDay');
});

void test('a recorded kill is settled at once, and a death waiting to be resolved is the next action', () => {
  const g = buildFixture('discussion', NOW);
  const vigilante = g.players.find((p) => p.role === 'vigilante');
  assert.ok(vigilante, 'the fixture seats a Vigilante');
  const target = g.players.find((p) => p.alive && p.id !== vigilante.id)!;
  execute(
    g,
    host,
    {
      action: 'vigilante',
      player: vigilante.id,
      target: target.id,
      outcome: 'kill',
      override: true,
    },
    NOW,
  );
  assert.equal(target.alive, false);
  const other = g.players.find((p) => p.alive && p.id !== vigilante.id)!;
  enqueueDeath(g, other.id, 'execution', { ready: true });
  const { day } = next(g);
  assert.equal(day!.next.control?.action, 'resolveDeath');
  assert.match(day!.next.label, new RegExp(other.name));
  // The day's own step is still on the page, below the card.
  assert.ok(day!.rest.some((c) => c.action === 'advance'));
});

void test('a declaration awaiting a ruling holds back the end of the day, with its reason', () => {
  const g = buildFixture('day-review', NOW);
  const [magistrate, target] = g.players;
  g.hms = {
    ...g.hms!,
    magistrate: { player: magistrate.id, target: target.id },
  };
  const { day } = next(g);
  assert.equal(day!.next.control?.action, 'noExecution');
  const steps = [day!.next.control!, ...day!.rest].filter((c) =>
    ['execute', 'noExecution'].includes(c.action),
  );
  assert.equal(steps.length, 2);
  assert.ok(steps.every((c) => c.reason === day!.next.reason));
  assert.equal(day!.next.reason, 'Rule on the waiting declaration first.');
  // The server refuses it for the same reason.
  for (const action of ['finishDay', 'noExecution'])
    assert.throws(
      () => execute(g, host, { action }, NOW),
      /Rule on the waiting declaration/,
    );
});

void test('a day phase without its step still shows the card, disabled with a reason', () => {
  const day = dayNextAction('discussion', []);
  assert.equal(day!.next.label, 'Open nominations');
  assert.equal(day!.next.control, undefined);
  assert.match(day!.next.reason!, /Advance phase in Controls/);
});

void test('night, the lobby and the end have no day card', () => {
  for (const fixture of ['lobby', 'night-1', 'ended-traveler'] as const) {
    const { day } = next(buildFixture(fixture, NOW));
    assert.equal(day, null, fixture);
  }
});

void test('the card says why it waits on this device', () => {
  assert.equal(waitingReason(true, 'idle'), undefined);
  assert.equal(waitingReason(true, 'sending'), undefined);
  assert.equal(waitingReason(false, 'idle'), 'Reconnecting to the table…');
  assert.equal(
    waitingReason(true, 'blocked'),
    'Waiting for your last action to finish.',
  );
});
