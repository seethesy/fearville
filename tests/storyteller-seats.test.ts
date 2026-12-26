// The Storyteller's in-play Seats tab: every state tracked for a player is
// listed (curse first), only in the Storyteller's view, and vigils have
// short names for tight places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { view } from '../lib/game/view.ts';
import { seatStatuses } from '../lib/game/view/seats.ts';
import { controls } from '../lib/game/view/controls.ts';
import { execute } from '../lib/game/engine.ts';
import { alignment } from '../lib/game/engine/shared.ts';
import type { Game } from '../lib/game/types.ts';
import { controlValues } from '../app/table/page/pending.ts';
import {
  SEAT_FILTERS,
  changeSeat,
  declaredLine,
  seatChanged,
  seatControl,
  seatMissing,
  seatNotices,
  seatPicks,
  seatQuestion,
  seatStates,
  vigilFinder,
} from '../app/table/page/seat-form.ts';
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
    grid: 'Case',
    ritual: 'Ritual',
    lab: 'Alchemy',
  });
  assert.deepEqual(Object.keys(PATTERN_SHORT), Object.keys(PATTERNS));
  assert.deepEqual(
    vigilNames([{ kind: 'board' }, { kind: 'lab' }, { kind: 'board' }], true),
    ['Escape 1', 'Alchemy', 'Escape 2'],
  );
  assert.deepEqual(vigilNames([{ kind: 'grid' }]), ['Crack the Case']);
});

const form = (g: Game, id: string) =>
  seatControl({ controls: controls(g, host) }, id)!;
/** Saves a player's sheet with these values changed. */
const save = (g: Game, id: string, change: Record<string, unknown>) =>
  execute(
    g,
    host,
    {
      ...controlValues(form(g, id)),
      ...change,
      action: 'edit',
      player: id,
      phaseToken: `${g.day}:${g.night}:${g.phase}`,
    },
    Date.now(),
  );
const mail = (g: Game, id: string) =>
  g.messages.filter((m) => m.to === id).map((m) => m.text);

void test('a corrected status, curse, life, name or note tells the player nothing', () => {
  const g = buildFixture('discussion', Date.now());
  const p = g.players.find(
    (q) => q.alive && !q.curse && alignment(q) === 'good' && q.role === q.shown,
  )!;
  const before = mail(g, p.id);
  const history = g.history.length;
  const steps = [
    { feared: true, protected: true, used: true },
    { ghost: false },
    { notes: 'Ask them about night 1' },
    { name: 'Renamed' },
    { curse: 'drunk' },
    { curse: 'amnesiac' },
    { curse: '' },
    { alive: false },
    { alive: true },
  ];
  for (const change of steps) save(g, p.id, change);
  assert.deepEqual(mail(g, p.id), before);
  const now = g.players.find((q) => q.id === p.id)!;
  assert.equal(now.notes, 'Ask them about night 1');
  assert.equal(now.curse, undefined);
  assert.equal(now.alive, true);
  // Each one can be taken back on its own.
  assert.equal(g.history.length, history + steps.length);
});

void test('a changed character is told once, and one they must not know of never', () => {
  const g = buildFixture('discussion', Date.now());
  const p =
    g.players.find((q) => !q.curse && q.role === 'judge') ??
    g.players.find((q) => !q.curse && alignment(q) === 'good')!;
  const other = p.role === 'doctor' ? 'watchman' : 'doctor';
  const before = mail(g, p.id).length;
  save(g, p.id, { role: other });
  const told = mail(g, p.id).slice(before);
  assert.equal(told.length, 1);
  assert.match(told[0], /^Your character is /);
  // Saving the same character with another state says nothing more.
  save(g, p.id, { feared: true });
  assert.equal(mail(g, p.id).length, before + 1);
  // An Amnesiac reads no role, so another one is no news to them.
  save(g, p.id, { curse: 'amnesiac' });
  save(g, p.id, { role: p.role === 'doctor' ? 'watchman' : 'doctor' });
  assert.equal(mail(g, p.id).length, before + 1);
});

void test('a curse stays with Villagers, and a Fractured player needs a second role', () => {
  const g = buildFixture('discussion', Date.now());
  const evil = g.players.find((q) => alignment(q) === 'evil')!;
  assert.throws(() => save(g, evil.id, { curse: 'drunk' }), /Only a Villager/);
  const p = g.players.find((q) => !q.curse && alignment(q) === 'good')!;
  assert.throws(() => save(g, p.id, { curse: 'fractured' }), /second Villager/);
  save(g, p.id, {
    curse: 'fractured',
    fractured: p.role === 'doctor' ? 'watchman' : 'doctor',
  });
  assert.ok(g.players.find((q) => q.id === p.id)!.fractured);
  save(g, p.id, { curse: '', fractured: '' });
  assert.equal(g.players.find((q) => q.id === p.id)!.fractured, undefined);
  // The lobby places curses in its own step.
  const lobby = buildFixture('lobby', Date.now());
  assert.equal(
    form(lobby, lobby.players[0].id).fields.some((f) => f.key === 'curse'),
    false,
  );
});

void test('the sheet asks before a role or a life changes, and says who hears of it', () => {
  const g = buildFixture('discussion', Date.now());
  const p = g.players.find(
    (q) => q.alive && !q.curse && alignment(q) === 'good' && q.role === q.shown,
  )!;
  const c = form(g, p.id);
  const v = controlValues(c);
  assert.equal(seatChanged(c, v), false);
  assert.equal(seatQuestion(c, changeSeat(v, 'feared', true), p.name), null);
  assert.equal(seatChanged(c, changeSeat(v, 'feared', true)), true);
  const dead = seatQuestion(c, changeSeat(v, 'alive', false), p.name)!;
  assert.match(dead.title, /as dead\?$/);
  assert.match(dead.text, /Nothing else in the game follows/);
  const next = p.role === 'doctor' ? 'watchman' : 'doctor';
  const recast = changeSeat(v, 'role', next);
  assert.match(
    seatQuestion(c, recast, p.name)!.text,
    /a message and a new card/,
  );
  assert.match(
    seatQuestion(c, changeSeat(recast, 'alive', false), p.name)!.title,
    /these changes/,
  );
  const lost = changeSeat(changeSeat(v, 'curse', 'amnesiac'), 'role', next);
  assert.match(seatQuestion(c, lost, p.name)!.text, /They are not told/);
});

void test('the sheet offers what the character and curse need', () => {
  const g = buildFixture('discussion', Date.now());
  const p = g.players.find((q) => !q.curse && alignment(q) === 'good')!;
  const c = form(g, p.id);
  const v = { ...controlValues(c), role: 'doctor', curse: '' };
  const keys = (values: typeof v) => seatPicks(c, values).map((f) => f.label);
  assert.deepEqual(keys(v), []);
  assert.deepEqual(keys({ ...v, role: 'guardian' }), ['Ward']);
  const fractured = changeSeat(v, 'curse', 'fractured') as typeof v;
  assert.deepEqual(keys(fractured), ['Second role']);
  assert.match(seatMissing(c, fractured), /second role/);
  assert.equal(
    seatMissing(c, changeSeat(fractured, 'fractured', 'watchman')),
    '',
  );
  // A Haunt carries no curse, and their second role goes with it.
  const haunt = changeSeat(
    changeSeat(fractured, 'fractured', 'watchman'),
    'role',
    'hexer',
  );
  assert.equal(haunt.curse, '');
  assert.equal(haunt.fractured, '');
  assert.match(seatMissing(c, { ...v, name: ' ' }), /name/);
  const states = seatStates(c, { ...v, ghost: false, feared: true });
  assert.deepEqual(
    states.filter((s) => s.on).map((s) => s.label),
    ['Feared', 'Last vote used'],
  );
});

void test('the filters count players, and the sheet lists what the game tracks', () => {
  const g = buildFixture('discussion', Date.now());
  g.players[0].alive = false;
  g.nominees = [g.players[1].id];
  g.hms ??= { visits: [] } as unknown as Game['hms'];
  g.hms!.declared = {
    [g.players[1].id]: { day: 2, what: 'kill', target: g.players[2].id },
  };
  const { players, rite } = view(g, host, 1, Date.now());
  const count = (id: string) =>
    players.filter(SEAT_FILTERS.find((f) => f.id === id)!.has).length;
  assert.equal(count('all'), players.length);
  assert.equal(count('alive') + count('dead'), players.length);
  assert.ok(count('dead') >= 1);
  assert.equal(
    count('status'),
    players.filter((p) => p.statuses?.length).length,
  );
  const named = players.find((p) => p.id === g.players[1].id)!;
  assert.ok(seatNotices(named).includes('Nominated today'));
  assert.equal(
    declaredLine(named),
    `Day 2: declared a kill on ${g.players[2].name}.`,
  );
  // With the Night Rite off no vigil is named at all.
  assert.equal(
    vigilFinder({ rite: rite && { ...rite, enabled: false } } as never),
    null,
  );
  for (const seat of g.players)
    for (const q of view(g, { id: seat.id, host: false }, 1, Date.now())
      .players)
      assert.equal('declared' in q, false);
});
