// The Storyteller's in-play Seats tab: every state tracked for a player is
// listed (curse first), only in the Storyteller's view, and vigils have
// short names for tight places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { view } from '../lib/game/view.ts';
import { seatStatuses } from '../lib/game/view/seats.ts';
import { PATTERNS, PATTERN_SHORT, vigilNames } from '../lib/rite/types.ts';

const host = { id: 'host', host: true };
const labels = (s: { label: string }[]) => s.map((x) => x.label);

void test('a cursed, Feared and Protected player lists all three, curse first', () => {
  const g = buildFixture('discussion', Date.now());
  const p = g.players.find((q) => q.curse)!;
  p.feared = true;
  p.protected = true;
  p.used = true;
  const statuses = seatStatuses(g, p);
  assert.equal(statuses[0].curse, true);
  assert.match(statuses[0].label, / curse/);
  assert.deepEqual(labels(statuses).slice(1, 4), [
    'Feared',
    'Protected',
    'Ability used',
  ]);
});

void test('dead votes, nominations, setup picks and leaving are statuses', () => {
  const g = buildFixture('discussion', Date.now());
  const [a, b, c] = g.players.filter((q) => !q.curse);
  a.alive = false;
  a.ghost = true;
  b.alive = false;
  b.ghost = false;
  g.nominees = [c.id];
  g.nominators = [a.id];
  c.departed = true;
  c.charge = a.id;
  c.role = 'executioner';
  assert.ok(labels(seatStatuses(g, a)).includes('Dead vote available'));
  assert.ok(labels(seatStatuses(g, a)).includes('Nomination used'));
  assert.ok(labels(seatStatuses(g, b)).includes('Dead vote spent'));
  assert.deepEqual(labels(seatStatuses(g, c)), [
    `Target: ${a.name}`,
    'Nominated today',
    'Left the table',
  ]);
  const clear = g.players.find(
    (q) => q.alive && !q.curse && !q.charge && q.id !== g.redHerring,
  )!;
  clear.feared = clear.protected = clear.used = false;
  assert.deepEqual(seatStatuses(g, clear), []);
});

void test('statuses reach only the Storyteller’s view', () => {
  const g = buildFixture('discussion', Date.now());
  const p = g.players.find((q) => q.curse)!;
  const st = view(g, host, 1, Date.now()).players.find((q) => q.id === p.id)!;
  assert.ok(st.statuses?.some((s) => s.curse));
  for (const seat of g.players) {
    const own = view(g, { id: seat.id, host: false }, 1, Date.now());
    for (const q of own.players) assert.equal('statuses' in q, false);
  }
});

void test('vigils have short names, numbered when two share a puzzle', () => {
  assert.deepEqual(PATTERN_SHORT, {
    board: 'Escape',
    grid: 'Riddles',
    ritual: 'Ritual',
    lab: 'Alchemy',
  });
  assert.deepEqual(Object.keys(PATTERN_SHORT), Object.keys(PATTERNS));
  assert.deepEqual(
    vigilNames([{ kind: 'board' }, { kind: 'lab' }, { kind: 'board' }], true),
    ['Escape 1', 'Alchemy', 'Escape 2'],
  );
  assert.deepEqual(vigilNames([{ kind: 'grid' }]), ['The Sphinx’s Riddles']);
});
