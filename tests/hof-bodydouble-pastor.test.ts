// The Body Double and the Pastor (Plus only). The Body Double draws
// Evil visits away from a player; the Pastor stops Evil night kills on their
// nearest living neighbors.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  HOF_OTHER,
  HOF_FIRST,
  type Game,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { bodyDoubleFor } from '../lib/game/hof.ts';
import { roleTips } from '../lib/game/role-tips.ts';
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
const order = (g: Game) =>
  tasks(g).map(
    (t) =>
      t.key.split(':')[0] +
      (t.player ? ':' + g.players.find((p) => p.id === t.player)!.seat : ''),
  );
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
const allTo = (g: Game, n: number) =>
  g.messages
    .filter((m) => m.to === P(g, n).id)
    .map((m) => m.text)
    .join('\n');

// Body Double 1, Watchman 2, Basilisk 3, Monster 4, Doctor 5, Judge 6,
// Tracker 7, Mortician 8.
const BD = [
  'bodydouble',
  'watchman',
  'basilisk',
  'monster',
  'doctor',
  'judge',
  'tracker',
  'mortician',
];

void test('the Body Double acts every night after the first, before every visit it redirects', () => {
  const g = game(BD);
  assert.ok(!HOF_FIRST.includes('bodydouble'));
  assert.ok(!order(g).some((t) => t.startsWith('bodydouble')));
  night2(g);
  const night = order(g);
  assert.equal(night[0], 'bodydouble:1');
  assert.ok(night.indexOf('bodydouble:1') < night.indexOf('basilisk:3'));
  assert.ok(
    HOF_OTHER.indexOf('bodydouble') < HOF_OTHER.indexOf('lostwanderer'),
  );
  // The Body Double chooses another living player.
  const t = nightChoiceTask(g, P(g, 1).id)!;
  assert.match(t.label ?? '', /stand in/);
  assert.throws(() => choose(g, 1, { target: P(g, 1).id }));
});

void test('the Monster’s visit to the Body Double’s player kills the Body Double; the Doctor still saves the target', () => {
  const g = game(BD);
  night2(g);
  choose(g, 1, { target: P(g, 6).id }); // Body Double stands in for the Judge
  choose(g, 4, { target: P(g, 6).id }); // Monster attacks the Judge
  choose(g, 5, { target: P(g, 6).id }); // Doctor saves the Judge
  runNight(g, { monsterFear: P(g, 2).id }, (r) => r === 'monster');
  // The Storyteller's form shows the redirect; the Monster is not told.
  assert.match(form(g).description ?? '', /with the Body Double/);
  runNight(g, { monsterFear: P(g, 2).id });
  assert.equal(P(g, 1).alive, false, 'the Body Double dies instead');
  assert.ok(P(g, 6).alive, 'the target lives');
  assert.equal(lastTo(g, 1), 'You stand in for P6 tonight.');
  assert.match(allTo(g, 4), /You visit P6 to kill them tonight\./);
  assert.doesNotMatch(allTo(g, 4), /P1|Body Double/);
  assert.ok(
    g.log.some(
      (l) =>
        !l.public && /Body Double: the visit to P6 goes to P1/.test(l.text),
    ),
  );
  assert.ok(!g.log.some((l) => l.public && /Body Double/.test(l.text)));
  // The Doctor's (Good) visit reached the Judge: they were saved there.
  assert.ok(
    g.hms!.history!.some(
      (v) => v.from === P(g, 5).id && v.to === P(g, 6).id && v.night === 2,
    ),
  );
});

void test('a Body Double who is saved survives the redirected kill', () => {
  const g = game(BD);
  night2(g);
  choose(g, 1, { target: P(g, 6).id });
  choose(g, 4, { target: P(g, 6).id });
  choose(g, 5, { target: P(g, 1).id }); // Doctor saves the Body Double
  runNight(g, { monsterFear: P(g, 2).id });
  assert.ok(P(g, 1).alive && P(g, 6).alive);
});

void test('a Sinful Villager’s visit is redirected; a Traveler’s is not', () => {
  const g = game(BD);
  P(g, 6).curse = 'sinful'; // the Judge registers as Evil
  night2(g);
  choose(g, 1, { target: P(g, 5).id }); // Body Double stands in for the Doctor
  choose(g, 6, { target: P(g, 5).id, target2: P(g, 7).id });
  choose(g, 2, { target: P(g, 1).id }); // Watchman watches the Body Double
  runNight(g);
  const tonight = g.hms!.visits.filter((v) => v.from === P(g, 6).id);
  assert.deepEqual(
    tonight.map((v) => v.to),
    [P(g, 1).id, P(g, 7).id],
    'the Sinful Judge’s visit lands on the Body Double',
  );
  // The Judge is told about the players they chose.
  assert.match(lastTo(g, 6), /^P5 and P7 are /);
  assert.match(lastTo(g, 2), /Visitors to P1 tonight: .*P6/);
  // A Traveler (Neutral) or a Good visitor reaches the real target.
  const traveler = { ...P(g, 8), id: 'x', role: 'drifter' };
  assert.equal(bodyDoubleFor(g, traveler, 'apothecary', P(g, 5).id), undefined);
  assert.equal(bodyDoubleFor(g, P(g, 7), 'tracker', P(g, 5).id), undefined);
  // The Sinful Judge or a Haunt would be redirected (the Body Double is
  // alive and well until dawn).
  assert.equal(bodyDoubleFor(g, P(g, 6), 'judge', P(g, 5).id)?.id, P(g, 1).id);
  assert.equal(
    bodyDoubleFor(g, P(g, 3), 'basilisk', P(g, 5).id)?.id,
    P(g, 1).id,
  );
});

void test('the Watchman, Tracker and Mortician see a redirected visit at the Body Double, not the target', () => {
  // A Watchman on the Body Double learns the Evil visitor.
  const g = game(BD);
  night2(g);
  choose(g, 1, { target: P(g, 6).id });
  choose(g, 4, { target: P(g, 6).id });
  choose(g, 2, { target: P(g, 1).id });
  choose(g, 7, { target: P(g, 4).id }); // Tracker follows the Monster
  runNight(g, { monsterFear: P(g, 2).id });
  assert.equal(lastTo(g, 2), 'Visitors to P1 tonight: P4.');
  assert.equal(lastTo(g, 7), 'P4 visited P1 tonight.');
  // Next night the Mortician examines the dead Body Double.
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  choose(g, 8, { target: P(g, 1).id });
  runNight(g);
  assert.match(lastTo(g, 8), /Roles that visited P1 this game: .*Monster/);

  // A Watchman on the target sees the Body Double, but not the Monster.
  const h = game(BD);
  night2(h);
  choose(h, 1, { target: P(h, 6).id });
  choose(h, 4, { target: P(h, 6).id });
  choose(h, 2, { target: P(h, 6).id });
  runNight(h, { monsterFear: P(h, 2).id });
  assert.equal(lastTo(h, 2), 'Visitors to P6 tonight: P1.');
});

void test('every kind of Evil visit is redirected: a Basilisk’s fear lands on the Body Double', () => {
  const g = game(BD);
  night2(g);
  choose(g, 1, { target: P(g, 6).id });
  choose(g, 3, { target: P(g, 6).id }); // Basilisk fears the Judge
  choose(g, 4, { target: P(g, 6).id });
  runNight(g, { monsterFear: P(g, 5).id }, (r) => r === 'monster');
  assert.ok(P(g, 1).feared, 'the Body Double is feared instead');
  assert.ok(!P(g, 6).feared);
  assert.equal(lastTo(g, 3), 'You fear P6 tonight.');
  // Feared now, the Body Double stops redirecting: the Monster reaches P6.
  runNight(g, { monsterFear: P(g, 5).id });
  assert.equal(P(g, 6).alive, false);
  assert.ok(P(g, 1).alive);
});

void test('a feared or Drunk Body Double changes nothing that night', () => {
  for (const impair of ['feared', 'drunk'] as const) {
    const g = game(BD);
    if (impair === 'drunk') P(g, 1).curse = 'drunk';
    else P(g, 1).fearNight = 2; // carried fear applies on night 2
    night2(g);
    choose(g, 1, { target: P(g, 6).id });
    choose(g, 4, { target: P(g, 6).id });
    runNight(g, { monsterFear: P(g, 5).id });
    assert.equal(P(g, 6).alive, false, impair);
    assert.ok(P(g, 1).alive, impair);
    assert.ok(
      !g.hms!.visits.some((v) => v.from === P(g, 4).id && v.to === P(g, 1).id),
      impair,
    );
  }
});

// Pastor 1, Basilisk 2, Hunter 3, Monster 4, Doctor 5, Watchman 6, Judge 7,
// Guardian 8. The Pastor's living neighbors are P2 and P8.
const PASTOR = [
  'pastor',
  'basilisk',
  'hunter',
  'monster',
  'doctor',
  'watchman',
  'judge',
  'guardian',
];

void test('while the Pastor lives, a Horror’s night kill on their nearest living neighbor fails', () => {
  const g = game(PASTOR);
  night2(g);
  choose(g, 4, { target: P(g, 8).id }); // Monster attacks the Guardian
  runNight(g, { monsterFear: P(g, 7).id }, (r) => r === 'monster');
  assert.match(form(g).description ?? '', /neighbor of the Pastor \(P1\)/);
  runNight(g, { monsterFear: P(g, 7).id });
  // The death form suggested the Pastor's protection.
  assert.ok(P(g, 8).alive);
  assert.ok(
    g.log.some((l) => !l.public && /P8 survives .*the Pastor/.test(l.text)),
  );
  // A non-neighbor still dies.
  execute(g, host, { action: 'dawn' }, later());
  toNight(g);
  choose(g, 4, { target: P(g, 6).id });
  runNight(g, { monsterFear: P(g, 5).id });
  assert.equal(P(g, 6).alive, false);
});

void test('the nearest living neighbor is protected, even if the Pastor dies first that night', () => {
  const g = game([...PASTOR.slice(0, 7), 'wraith']);
  P(g, 2).alive = false; // the Basilisk died earlier: P3 is now the neighbor
  P(g, 2).publicAlive = false;
  night2(g);
  choose(g, 4, { target: P(g, 1).id }); // Monster kills the Pastor
  choose(g, 8, { target: P(g, 3).id }); // Wraith attacks the Hunter
  runNight(g, { monsterFear: P(g, 3).id });
  assert.equal(P(g, 1).alive, false);
  assert.ok(P(g, 3).alive, 'alive when the night began, the Pastor protects');
});

void test('the Hunter’s Haunt kill and a Guardian swap on the Pastor’s neighbor still happen', () => {
  // The Hunter takes the Basilisk (P2, the Pastor's neighbor) with them.
  const g = game(PASTOR);
  P(g, 8).charge = P(g, 6).id; // the Guardian's ward isn't the Basilisk
  night2(g);
  choose(g, 4, { target: P(g, 3).id });
  runNight(g, { monsterFear: P(g, 4).id, hunterHaunt: P(g, 2).id });
  assert.equal(P(g, 3).alive, false);
  assert.equal(P(g, 2).alive, false, 'the Hunter’s kill is not blocked');

  // The Guardian (P8, the Pastor's neighbor) dies in their ward's place.
  const h = game(PASTOR);
  P(h, 8).charge = P(h, 6).id;
  night2(h);
  choose(h, 4, { target: P(h, 6).id });
  runNight(h, { monsterFear: P(h, 1).id });
  assert.ok(P(h, 6).alive);
  assert.equal(P(h, 8).alive, false, 'the Guardian swap is not blocked');
});

void test('a Vengeful declaration on the Pastor’s neighbor still kills', () => {
  // Pastor 1, Watchman 2 (neighbor), Vengeful Judge 3.
  const g = game([
    'pastor',
    'watchman',
    'judge',
    'monster',
    'basilisk',
    'doctor',
    'hunter',
    'teacher',
  ]);
  P(g, 3).curse = 'vengeful';
  night2(g);
  choose(g, 4, { target: P(g, 3).id });
  runNight(g, { monsterFear: P(g, 2).id });
  assert.equal(P(g, 3).alive, false);
  execute(g, host, { action: 'dawn' }, later());
  execute(g, as(g, 3), { action: 'hagDeclare', target: P(g, 2).id }, later());
  settle(g);
  assert.equal(P(g, 2).alive, false);
});

void test('a feared or Drunk Pastor changes nothing that night', () => {
  for (const impair of ['feared', 'drunk'] as const) {
    const g = game(PASTOR);
    if (impair === 'drunk') P(g, 1).curse = 'drunk';
    night2(g);
    if (impair === 'feared') choose(g, 2, { target: P(g, 1).id });
    choose(g, 4, { target: P(g, 8).id });
    runNight(g, { monsterFear: P(g, 7).id });
    assert.equal(P(g, 8).alive, false, impair);
  }
});

void test('both roles are Villagers, the Body Double Plus-only, with the issue’s tips in the rules reference and Game flow', () => {
  for (const id of ['bodydouble', 'pastor']) {
    assert.equal(role(id)?.team, 'townsfolk');
    const plus = id === 'bodydouble';
    assert.equal(!!role(id)?.plus, plus);
    assert.equal(!scriptRoles('horrors').some((r) => r.id === id), plus);
    assert.ok(scriptRoles('horrorsPlus').some((r) => r.id === id));
  }
  assert.equal(
    role('bodydouble')?.description,
    'Every night after the first, visit a player. Any Evil player who visits them tonight visits you instead.',
  );
  assert.equal(
    role('pastor')?.description,
    'While you are alive, Evil players can’t kill your living neighbors at night.',
  );
  assert.deepEqual(roleTips('horrors', 'bodydouble'), [
    'Stand in for a player Evil is likely to visit; any Evil visit to them comes to you instead, kills included.',
    'Ask a Watchman to watch you: the Evil players you draw in show up as visits to you.',
  ]);
  assert.deepEqual(roleTips('horrors', 'pastor'), [
    'While you live, Evil can’t kill your nearest living neighbors at night, so the Horror may come for you first.',
    'Your protection is strongest beside trusted information roles; tell them so they can speak more boldly.',
  ]);
  const g = game(PASTOR.map((r) => (r === 'judge' ? 'bodydouble' : r)));
  assert.deepEqual(
    view(g, as(g, 1), 1, clock).character?.tips,
    roleTips('horrors', 'pastor'),
  );
  assert.deepEqual(
    view(g, as(g, 7), 1, clock).character?.tips,
    roleTips('horrors', 'bodydouble'),
  );
});

// Body Double 1, Watchman 2, Basilisk 3, Monster 4, Doctor 5, Judge 6,
// Nightstalker 7, Mortician 8.
const GARGOYLE = [...BD.slice(0, 6), 'sphinx', 'mortician'];
const glimpseRoles = (g: Game, now: number) =>
  view(g, as(g, 7), 1, now).glimpse?.entries.map((e) => e.role);

void test('the Nightstalker’s glimpse ignores a submitted Basilisk choice until it resolves', () => {
  const g = game(GARGOYLE);
  night2(g);
  const open = clock;
  const before = view(g, as(g, 7), 1, open).glimpse;
  assert.ok(before, 'the glimpse is open');
  choose(g, 3, { target: P(g, 7).id }); // Basilisk fears the Nightstalker
  assert.deepEqual(view(g, as(g, 7), 1, open).glimpse, before);
  // Once the Storyteller resolves it, the fear lands and scrambles the glimpse.
  runNight(g, {}, (r) => r === 'doctor');
  assert.ok(P(g, 7).feared);
  const after = glimpseRoles(g, open);
  assert.ok(after);
  assert.notDeepEqual(
    after,
    before.entries.map((e) => e.role),
  );
  assert.deepEqual([...after].sort(), before.entries.map((e) => e.role).sort());
});

void test('a Basilisk fear the Body Double takes leaves the Nightstalker’s glimpse clear', () => {
  const g = game(GARGOYLE);
  night2(g);
  const open = clock;
  const clear = glimpseRoles(g, open);
  choose(g, 1, { target: P(g, 7).id }); // Body Double stands in for the Nightstalker
  choose(g, 3, { target: P(g, 7).id }); // Basilisk fears the Nightstalker
  runNight(g, {}, (r) => r === 'doctor');
  assert.ok(P(g, 1).feared, 'the Body Double takes the fear');
  assert.ok(!P(g, 7).feared);
  assert.deepEqual(glimpseRoles(g, open), clear);
});

// Body Double 1, Watchman 2, Succubus 3, Revenant 4, Doctor 5, Judge 6,
// Tracker 7, Mortician 8.
const VISITORS = [
  'bodydouble',
  'watchman',
  'succubus',
  'ghoul',
  ...BD.slice(4),
];

void test('a Succubus or Revenant whose visit the Body Double takes is told the player they chose', () => {
  const g = game(VISITORS);
  night2(g);
  choose(g, 1, { target: P(g, 6).id }); // Body Double stands in for the Judge
  choose(g, 3, { target: P(g, 6).id }); // Succubus visits the Judge
  const ghoul = nightChoiceTask(g, P(g, 4).id);
  assert.ok(ghoul, 'the Revenant acts after a day with no execution');
  choose(g, 4, { target: P(g, 6).id, target2: P(g, 7).id });
  runNight(g);
  assert.ok(
    g.log.some((l) => /Body Double: the visit to P6 goes to P1/.test(l.text)),
  );
  assert.match(
    allTo(g, 3),
    /You visit P6\. Tomorrow their votes count as yours\./,
  );
  assert.match(allTo(g, 4), /You visit P6 and P7 to kill them tonight\./);
  for (const n of [3, 4]) assert.doesNotMatch(allTo(g, n), /P1|Body Double/);
});
