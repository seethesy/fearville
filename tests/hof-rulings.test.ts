// Interactions the Advanced Rules page states (lib/game/hof/rulings.ts) and no
// other test covers: which of two abilities comes first, and what a redirected
// or saved player keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, role, type Game } from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { fillRequiredPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

// Seat order follows the role list; seat n is P<n>. Always Plus (8+ seats).
function game(roles: string[]) {
  clock = 0;
  const g = newGame('F40', 'Host');
  g.script = 'horrorsPlus';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = [];
  // The override never skips a required pick.
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true }, later());
  for (const p of g.players.filter((p) => p.role === 'guardian'))
    p.charge = g.players.find((q) =>
      ['minion', 'demon'].includes(role(q.role)!.team),
    )!.id;
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const t = nightChoiceTask(g, P(g, seat).id);
  assert.ok(t, `seat ${seat} has a night choice`);
  return execute(
    g,
    as(g, seat),
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    clock,
  );
}
const form = (g: Game) =>
  view(g, host, 1, clock).controls.find((x) => x.action === 'night')!;
// Confirms the current night task with the form's defaults plus overrides.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = tasks(g).find((t) => !t.done)!;
  const base: Record<string, unknown> = Object.fromEntries(
    form(g).fields.map((f) => [f.key, f.value ?? '']),
  );
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  ['target', 'target2'].forEach((k, i) => {
    if (k in base && !base[k] && !c[k])
      base[k] =
        t.role === 'mortician' ? g.hms!.nightStartDead[0] : others[i].id;
  });
  return execute(
    g,
    host,
    {
      ...base,
      choiceId: g.nightChoices?.[t.key]?.id ?? '',
      ...c,
      action: 'night',
      task: t.key,
    },
    after(g),
  );
}
function settle(g: Game, c: Record<string, unknown> = {}) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const control = view(g, host, 1, clock).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    const base = Object.fromEntries(
      control.fields.map((f) => [f.key, f.value ?? '']),
    );
    execute(
      g,
      host,
      { ...base, ...c, action: 'resolveDeath', death: d.id },
      later(),
    );
  }
}
// Runs the night to the end. Tasks nobody chose are skipped, not invented.
function runNight(
  g: Game,
  deaths: Record<string, unknown> = {},
  stop?: (role: string) => boolean,
) {
  for (let i = 0; i < 40; i++) {
    settle(g, deaths);
    const t = tasks(g).find((t) => !t.done);
    if (!t) break;
    if (stop?.(t.role)) return;
    if (!g.nightChoices?.[t.key] && t.role !== 'deaths')
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g);
  }
  settle(g, deaths);
}
function toNight(g: Game) {
  g.phase = 'dayReview';
  execute(g, host, { action: 'finishDay' }, later());
}
// Night 1, then the day, then night 2.
function night2(g: Game) {
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
}
const lastTo = (g: Game, n: number) =>
  g.messages.filter((m) => m.to === P(g, n).id).at(-1)?.text ?? '';

const TABLE = [
  'bodydouble',
  'judge',
  'hexer',
  'monster',
  'doctor',
  'watchman',
  'tracker',
  'guardian',
  'hunter',
  'pastor',
];
const [DOUBLE, JUDGE, HEXER, MONSTER, DOCTOR, WATCHMAN, TRACKER] = [
  1, 2, 3, 4, 5, 6, 7,
];
const [GUARDIAN, HUNTER] = [8, 9];
const swap = (seat: number, role: string) =>
  TABLE.map((r, i) => (i === seat - 1 ? role : r));
function guard(g: Game, ward: number) {
  P(g, GUARDIAN).charge = P(g, ward).id;
}
/** Each seat's choice for the night: a seat number, or more than one field. */
function visits(g: Game, chosen: [number, number, object?][]) {
  for (const [seat, target, more] of chosen)
    choose(g, seat, { target: P(g, target).id, ...more });
}
const alive = (g: Game, seat: number) => P(g, seat).alive;

void test('a Voodoo Doctor redirected to the Body Double curses the Body Double', () => {
  const g = game(TABLE);
  night2(g);
  visits(g, [
    [DOUBLE, JUDGE],
    [HEXER, JUDGE, { pick: 'drunk' }],
  ]);
  runNight(g);
  assert.equal(P(g, DOUBLE).curse, 'drunk');
  assert.equal(P(g, JUDGE).curse, undefined);
});

void test('a Sinful Doctor who visits the Body Double’s player saves the Body Double', () => {
  const g = game(TABLE);
  night2(g);
  P(g, DOCTOR).curse = 'sinful';
  visits(g, [
    [DOUBLE, JUDGE],
    [DOCTOR, JUDGE],
    [MONSTER, JUDGE],
  ]);
  runNight(g);
  assert.ok(alive(g, DOUBLE));
  assert.ok(alive(g, JUDGE));
});

void test('a Body Double the Basilisk fears no longer redirects a later visit', () => {
  const g = game(swap(HEXER, 'basilisk'));
  night2(g);
  visits(g, [
    [DOUBLE, JUDGE],
    [HEXER, DOUBLE],
    [MONSTER, JUDGE],
  ]);
  runNight(g, { monsterFear: P(g, DOUBLE).id });
  assert.ok(alive(g, DOUBLE));
  assert.ok(!alive(g, JUDGE));
});

void test('the Watchman looks before the Tracker visits, and the Tracker sees the Watchman', () => {
  const g = game(TABLE);
  night2(g);
  visits(g, [
    [DOCTOR, JUDGE],
    [WATCHMAN, JUDGE],
    [TRACKER, JUDGE],
  ]);
  runNight(g);
  assert.match(lastTo(g, WATCHMAN), /Visitors to P2 tonight: P5\./);

  const other = game(TABLE);
  night2(other);
  visits(other, [
    [WATCHMAN, JUDGE],
    [TRACKER, WATCHMAN],
  ]);
  runNight(other);
  assert.match(lastTo(other, TRACKER), /P6 visited P2 tonight\./);
});

void test('a saved Guardian lives, and so does their ward', () => {
  const g = game(TABLE);
  night2(g);
  guard(g, JUDGE);
  visits(g, [
    [MONSTER, JUDGE],
    [DOCTOR, GUARDIAN],
  ]);
  runNight(g);
  assert.ok(alive(g, JUDGE));
  assert.ok(alive(g, GUARDIAN));
  assert.deepEqual(
    g.players.filter((p) => p.fearNight),
    [],
  );
});

void test('the Pastor stops a kill before the Guardian would take it', () => {
  const g = game(TABLE);
  night2(g);
  guard(g, HUNTER);
  visits(g, [[MONSTER, HUNTER]]);
  runNight(g);
  assert.ok(alive(g, HUNTER));
  assert.ok(alive(g, GUARDIAN));
});

void test('a Haunt the Doctor saves does not die with the Hunter', () => {
  for (const saved of [true, false]) {
    const g = game(swap(10, 'hoflibrarian'));
    night2(g);
    guard(g, DOUBLE);
    visits(g, [
      [MONSTER, HUNTER],
      [DOCTOR, saved ? HEXER : JUDGE],
    ]);
    runNight(g, {
      monsterFear: P(g, GUARDIAN).id,
      hunterHaunt: P(g, HEXER).id,
    });
    assert.ok(!alive(g, HUNTER));
    assert.equal(alive(g, HEXER), saved);
  }
});

void test('the Basilisk’s fear comes too late for the Medium, who can wake a Haunt', () => {
  const g = game([
    'hofmedium',
    'judge',
    'basilisk',
    'monster',
    'doctor',
    'watchman',
    'tracker',
    'judge',
    'succubus',
    'judge',
    'judge',
  ]);
  runNight(g);
  const dead = P(g, 9);
  dead.alive = dead.publicAlive = false;
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  visits(g, [
    [3, 1],
    [1, 9],
  ]);
  runNight(g, {}, (role) => role === 'monster');
  assert.ok(P(g, 1).feared);
  assert.match(lastTo(g, 9), /The Medium has woken you/);
});

void test('a Villager who learns again because of a Night Rite does so before the Exorcist, the Basilisk and the Voodoo Doctor', () => {
  const g = game([
    'hoflibrarian',
    'exorcist',
    'basilisk',
    'monster',
    'hexer',
    'watchman',
    'judge',
    'judge',
  ]);
  const order = () => tasks(g).map((t) => t.role);
  const early = ['exorcist', 'basilisk', 'hexer'];
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  assert.ok(!order().includes('hoflibrarian'));
  g.rite = { ...g.rite, infoNight: g.night } as Game['rite'];
  const all = order();
  for (const r of early) {
    assert.ok(all.includes(r), r);
    assert.ok(all.indexOf('hoflibrarian') < all.indexOf(r), r);
    assert.ok(all.indexOf(r) < all.indexOf('watchman'), r);
  }
});
