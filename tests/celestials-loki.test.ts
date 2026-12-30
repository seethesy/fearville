import test from 'node:test';
import assert from 'node:assert/strict';
import { role, type Game } from '../lib/game/types.ts';
import { execute, nightChoiceTask, tasks } from '../lib/game/engine.ts';
import { alignment } from '../lib/game/engine/shared.ts';
import { claimReason } from '../lib/game/rules/claims.ts';
import { suggestions } from '../lib/game/hms/suggestions.ts';
import { deriveResult } from '../lib/social/derive.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  choose,
  clock,
  deaths,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  resolve,
  toNight,
  upTo,
} from './celestials.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/hms.ts';

// Loki reads the dead and takes the place of one of them on the third night.

// Seat 1 Loki, 2 Halo, 3 Insomniac, 4 Stargazer, 5 Astronaut, 6 Astrophage,
// 7 Phobos, 8 Shinigami.
const SKY = [
  'loki',
  'halo',
  'insomniac',
  'stargazer',
  'astronaut',
  'astrophage',
  'phobos',
  'grimreaper',
];
const DECLARED = 'You have already declared this.';
const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const page = (g: Game, n: number) => view(g, seat(g, n), 1, clock);
const list = (g: Game, n = 1) =>
  page(g, n).deadRoles?.map((d) => [d.name, d.role]) ?? null;
const asked = (g: Game) =>
  tasks(g).some((t) => t.role === 'loki' && t.player === P(g, 1).id);
/** The game as `night` begins; `dead` maps a day to the seat executed on it. */
function at(night: number, dead: Record<number, number> = {}, roles = SKY) {
  const g = game(roles);
  while (g.night < night) {
    finishNight(g);
    toNight(g, dead[g.night]);
  }
  return g;
}
/** Loki's choice goes in, and the town wakes. */
function takes(g: Game, seat: number) {
  choose(g, 1, { target: P(g, seat).id });
  finishNight(g);
  return g;
}

void test('Loki alone sees the real role of each dead player, once the death is public', () => {
  const g = at(2, { 1: 2 });
  assert.deepEqual(list(g), [['P2', 'halo']]);
  P(g, 3).curse = 'drunk';
  P(g, 3).alive = false;
  P(g, 3).nightDeath = g.night;
  assert.deepEqual(list(g), [['P2', 'halo']], 'the night is not over');
  finishNight(g);
  assert.deepEqual(list(g), [
    ['P2', 'halo'],
    ['P3', 'insomniac'],
  ]);
  assert.doesNotMatch(JSON.stringify(page(g, 1).deadRoles), /drunk/i);
  for (const n of [2, 3, 4, 5, 6, 7, 8]) assert.equal(list(g, n), null, `${n}`);
  assert.equal(view(g, host, 1, clock).deadRoles, null);
});

void test('Loki has nothing to choose before Night 3', () => {
  const g = at(2, { 1: 2 });
  assert.equal(asked(g), false);
  assert.equal(nightChoiceTask(g, P(g, 1).id), null);
});

void test('on Night 3 Loki must choose a dead player, and nobody else', () => {
  const g = at(3, { 1: 2 });
  assert.equal(asked(g), true);
  const prompt = page(g, 1).nightChoice!;
  assert.equal(prompt.optional, false);
  assert.deepEqual(
    prompt.options.filter((o) => o.eligible).map((o) => o.name),
    ['P2'],
  );
  assert.throws(() => choose(g, 1, { target: P(g, 3).id }));
  assert.throws(() => choose(g, 1, { pass: true }));
});

void test('a Loki who picks a dead Halo is a Halo from the next dawn, and wins with Good', () => {
  const g = at(3, { 1: 2 });
  choose(g, 1, { target: P(g, 2).id });
  upTo(g, 'loki');
  resolve(g);
  assert.equal(P(g, 1).role, 'loki', 'not before the dawn');
  finishNight(g);
  assert.deepEqual([P(g, 1).role, P(g, 1).shown], ['halo', 'halo']);
  assert.equal(alignment(P(g, 1)), 'good');
  assert.match(
    lastMessage(g, 1),
    /^Your character is now Halo\. Your alignment is good\.\nEvery night, visit/,
  );
  assert.equal(page(g, 1).character!.id, 'halo');
  assert.equal(list(g), null, 'the list of the dead is gone');
  toNight(g, 3);
  assert.equal(list(g), null);
  choose(g, 1, { target: P(g, 5).id });
  upTo(g, 'halo');
  resolve(g);
  assert.equal(lastMessage(g, 1), '1 of P5’s living neighbors is Evil.');
  execute(g, host, { action: 'end', winner: 'good' }, later());
  assert.equal(g.winner, 'Good', 'no Traveler is left at the table');
  const won = deriveResult(g, 1, 2)!.seats.find(
    (s) => s.player === P(g, 1).id,
  )!;
  assert.deepEqual([won.role, won.team, won.won], ['halo', 'good', true]);
});

void test('what Loki claimed before does not use up the role they become', () => {
  const g = at(2, {}, ['loki', 'polestar', ...SKY.slice(2)]);
  finishNight(g);
  execute(
    g,
    seat(g, 1),
    { action: 'polestar', target: P(g, 3).id, confirm: true },
    later(),
  );
  assert.equal(claimReason(g, P(g, 1).id, 'polestar'), DECLARED);
  execute(g, host, { action: 'ruleClaim' }, later());
  toNight(g, 2);
  takes(g, 2);
  assert.equal(P(g, 1).role, 'polestar');
  assert.equal(claimReason(g, P(g, 1).id, 'polestar'), '');
  assert.equal(claimReason(g, P(g, 2).id, 'polestar'), '');
});

void test('a Loki who becomes a Haunt and the living Evil team learn each other', () => {
  const g = at(3, { 1: 6 });
  g.messages = [];
  takes(g, 6);
  assert.equal(P(g, 1).role, 'astrophage');
  assert.match(
    lastMessage(g, 1),
    /The Evil team: P7 \(Phobos\), P8 \(Shinigami\)\.$/,
  );
  for (const n of [7, 8])
    assert.equal(
      lastMessage(g, n),
      'P1 has joined your team. They are the Astrophage now.',
    );
  for (const n of [2, 3, 4, 5, 6])
    assert.doesNotMatch(
      JSON.stringify(g.messages.filter((m) => m.to === P(g, n).id)),
      /Loki|Astrophage|joined/,
    );
});

void test('below 7 players nobody is told who joined Evil', () => {
  const g = at(3, { 1: 5 }, [
    'loki',
    'halo',
    'insomniac',
    'stargazer',
    'astrophage',
    'grimreaper',
  ]);
  g.messages = [];
  takes(g, 5);
  assert.equal(P(g, 1).role, 'astrophage');
  assert.match(lastMessage(g, 1), /Your alignment is evil/);
  assert.doesNotMatch(lastMessage(g, 1), /Evil team|P6/);
  assert.equal(lastMessage(g, 6).includes('P1'), false);
});

void test('with nobody dead on Night 3, Loki becomes the first player to die after it began', () => {
  // By day: the change waits for the dawn after the next night.
  const day = at(3);
  assert.equal(asked(day), false);
  assert.equal(page(day, 1).nightChoice, null);
  finishNight(day);
  toNight(day, 5);
  assert.equal(P(day, 1).role, 'loki');
  assert.equal(asked(day), false, 'the choice is made for them');
  finishNight(day);
  assert.equal(P(day, 1).role, 'astronaut');
  // By night: at that night's own dawn.
  const night = at(3);
  enqueueDeath(night, P(night, 3).id, 'testing', { ready: true });
  while (pendingDeath(night)) deaths(night);
  finishNight(night);
  assert.equal(P(night, 3).alive, false);
  assert.equal(P(night, 1).role, 'insomniac');
});

void test('only the first death counts, and a Loki who died is nobody’s heir', () => {
  const g = at(3);
  finishNight(g);
  toNight(g, 5);
  finishNight(g);
  toNight(g, 4);
  assert.equal(P(g, 1).role, 'astronaut');
  const gone = at(3);
  finishNight(gone);
  toNight(gone, 1);
  finishNight(gone);
  assert.equal(P(gone, 1).role, 'loki');
  toNight(gone, 5);
  finishNight(gone);
  assert.equal(P(gone, 1).role, 'loki');
});

void test('an impaired Loki stays Loki, is not told, and chooses again on the next night', () => {
  const g = at(3, { 1: 2 });
  P(g, 1).poisoned = true;
  choose(g, 1, { target: P(g, 2).id });
  upTo(g, 'loki');
  resolve(g);
  assert.equal(lastMessage(g, 1), 'You chose P2.');
  finishNight(g);
  assert.equal(P(g, 1).role, 'loki');
  assert.equal(lastMessage(g, 1), 'You chose P2.');
  P(g, 1).poisoned = false;
  toNight(g);
  assert.equal(asked(g), true);
  takes(g, 2);
  assert.equal(P(g, 1).role, 'halo');
});

void test('fear on the night before the change stops a waiting Loki too', () => {
  const g = at(3);
  finishNight(g);
  toNight(g, 5);
  P(g, 1).poisoned = true;
  finishNight(g);
  assert.equal(P(g, 1).role, 'loki');
  P(g, 1).poisoned = false;
  toNight(g);
  assert.equal(asked(g), true, 'somebody is dead now');
});

void test('a skipped Night 3 moves the choice to the next night played', () => {
  const g = at(2, { 1: 2 });
  finishNight(g);
  g.hms!.skipNight = 3;
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  assert.notEqual(g.phase, 'night');
  assert.equal(P(g, 1).role, 'loki');
  toNight(g);
  assert.equal(g.night, 4);
  assert.equal(asked(g), true);
  takes(g, 2);
  assert.equal(P(g, 1).role, 'halo');
});

void test('the town’s pages and the public log say nothing of the change', () => {
  const g = at(3, { 1: 2 });
  takes(g, 2);
  const publicLog = g.log.filter((l) => l.public).map((l) => l.text);
  assert.doesNotMatch(publicLog.join('\n'), /Loki|Halo/);
  for (const n of [3, 4, 5, 6, 7, 8]) {
    const seen = JSON.stringify(page(g, n));
    assert.doesNotMatch(seen, /Loki|has joined/, `seat ${n}`);
  }
  assert.ok(g.log.some((l) => /Loki → Halo/.test(l.text) && !l.public));
});

void test('a Loki who dies before Night 3 stays Loki, wins nothing and learns no later death', () => {
  const g = at(3, { 1: 2, 2: 1 });
  assert.equal(asked(g), false);
  finishNight(g);
  toNight(g, 5);
  finishNight(g);
  assert.equal(P(g, 1).role, 'loki');
  assert.deepEqual(list(g), [['P2', 'halo']]);
  execute(g, host, { action: 'end', winner: 'good' }, later());
  assert.equal(g.winner, 'Good · Travelers: none won');
  assert.equal(list(g), null);
});

void test('as Loki they can’t win, whoever does', () => {
  for (const winner of ['good', 'evil']) {
    const g = at(2);
    execute(g, host, { action: 'end', winner }, later());
    const loki = deriveResult(g, 1, 2)!.seats[0];
    assert.deepEqual([loki.team, loki.won], ['neutral', false]);
  }
});

// ------------------------------------------------------------ a fresh role

/** A table where Loki has just become `id`, the role of the dead seat 2. */
function become(id: string) {
  const g = at(3, { 1: 2 });
  P(g, 2).role = P(g, 2).shown = id;
  takes(g, 2);
  assert.equal(P(g, 1).role, id);
  return g;
}

void test('nothing the dead player used, marked or carried comes with the role', () => {
  const g = at(3, { 1: 2 });
  Object.assign(P(g, 2), { used: true, misses: 2, curse: 'drunk' });
  takes(g, 2);
  const p = P(g, 1);
  assert.deepEqual([p.used, p.misses, p.curse], [false, 0, undefined]);
  const reaper = at(3, { 1: 2 }, ['loki', 'grimreaper', ...SKY.slice(2, 7)]);
  P(reaper, 4).marked = true;
  takes(reaper, 2);
  assert.equal(P(reaper, 4).marked, false);
});

void test('what a role learns or picks at the start of a game comes on the next night, once', () => {
  const astronaut = become('astronaut');
  toNight(astronaut);
  const t = tasks(astronaut).find((t) => t.role === 'astronaut')!;
  assert.equal(t.player, P(astronaut, 1).id);
  assert.equal(suggestions(astronaut, t), '1');
  finishNight(astronaut);
  assert.match(lastMessage(astronaut, 1), /1 seat/);
  toNight(astronaut);
  assert.ok(!tasks(astronaut).some((t) => t.role === 'astronaut'));

  const watcher = become('stargazer');
  toNight(watcher);
  choose(watcher, 1, { target: P(watcher, 5).id });
  finishNight(watcher);
  assert.equal(watcher.hms!.stargazer[P(watcher, 1).id], P(watcher, 5).id);
  toNight(watcher);
  assert.equal(page(watcher, 1).nightChoice, null);
  finishNight(watcher);
  assert.match(lastMessage(watcher, 1), /P5/);
});

void test('a new Star-crossed player gets a lover from the Storyteller before the next night', () => {
  const g = become('starcrossed');
  const control = () =>
    view(g, host, 1, clock).controls.find((c) => c.action === 'newLover');
  assert.equal(control()!.waiting, true);
  assert.deepEqual(
    control()!.fields[0].options!.map((o) => o.label),
    ['3. P3 (Insomniac)', '4. P4 (Stargazer)', '5. P5 (Astronaut)'],
  );
  assert.throws(
    () => toNight(g),
    /Choose a lover for P1 \(Star-crossed\) first/,
  );
  const pick = (n: number) =>
    execute(g, host, { action: 'newLover', lover: P(g, n).id }, later());
  assert.throws(() => pick(6), /another living Villager/);
  assert.throws(() => pick(1), /another living Villager/);
  assert.throws(
    () =>
      execute(
        g,
        seat(g, 1),
        { action: 'newLover', lover: P(g, 3).id },
        later(),
      ),
    /Only the Storyteller/,
  );
  pick(3);
  assert.equal(control(), undefined);
  assert.equal(P(g, 1).charge, P(g, 3).id);
  toNight(g);
  finishNight(g);
  assert.match(lastMessage(g, 1), /^Your lover is P3, the Insomniac/);
  // It stands on their card for the rest of the game.
  assert.deepEqual(page(g, 1).character!.told, [lastMessage(g, 1)]);
});

for (const id of [
  'astrologist',
  'oracle',
  'comet',
  'polestar',
  'priest',
  'celestial',
  'prophet',
  'quasar',
  'gravedigger',
  'amaterasu',
  'redtulip',
  'aurora',
  'asterism',
  'blackhole',
  'necromancer',
  'dyingstar',
  'solareclipse',
  'dreameater',
  'vayu',
  'isis',
  'wukong',
])
  void test(`a Loki who became the ${role(id)!.name} plays the next night as one`, () => {
    const g = become(id);
    toNight(g);
    if (id === 'asterism') {
      upTo(g, id);
      resolve(g, {
        star1: P(g, 3).id,
        star2: P(g, 4).id,
        star3: P(g, 7).id,
      });
    }
    finishNight(g);
    toNight(g);
    finishNight(g);
    assert.equal(P(g, 1).role, id);
    assert.equal(P(g, 1).alive, true);
  });
