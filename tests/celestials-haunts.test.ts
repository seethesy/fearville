import test from 'node:test';
import assert from 'node:assert/strict';
import { type Game, type Phase } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { setPhase } from '../lib/game/engine/phase.ts';
import { dayLeader } from '../lib/game/engine/ruling.ts';
import { nightAnswer } from '../lib/game/rules/night-answer.ts';
import { settledFields } from '../lib/game/rules/settled.ts';
import { sinfulByBlackHole } from '../lib/game/rules/identity.ts';
import { registersEvil } from '../lib/game/rules/shared.ts';
import { automaticWinner } from '../lib/game/rules/winner.ts';
import { view } from '../lib/game/view.ts';
import { seatStatuses } from '../lib/game/view/seats.ts';
import { fixedIds } from './fixed-ids.ts';
import {
  P,
  after,
  choose,
  clock,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  resolve,
  step,
  toNight,
} from './celestials.ts';

// The Haunts of Divine Celestials whose abilities touch other abilities.

const upTo = (g: Game, role: string) => {
  while (tasks(g).find((t) => !t.done)!.role !== role) step(g);
  return tasks(g).find((t) => !t.done)!;
};
/** What the Storyteller's current night step says. */
const says = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
    .description!;

/** Whether the app could finish this step by itself. */
const resolves = (g: Game, t: { key: string }) => {
  try {
    const fields = settledFields(
      g,
      tasks(g).find((x) => x.key === t.key)!,
    );
    execute(
      structuredClone(g),
      host,
      { ...fields, action: 'night', task: t.key },
      after(g),
    );
    return true;
  } catch {
    return false;
  }
};

// -------------------------------------------------------------------- Phobos

const SAT_ON = [
  'halo',
  'insomniac',
  'stargazer',
  'comet',
  'astronaut',
  'phobos',
  'illomen',
  'grimreaper',
];
void test('everyone else who visits Phobos’s player is feared, whatever their team', () => {
  const g = game(SAT_ON);
  choose(g, 6, { target: P(g, 5).id });
  choose(g, 7, { target: P(g, 5).id, pick: 'sinful' });
  choose(g, 4, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 5).id });
  choose(g, 8, { target: P(g, 5).id });
  assert.equal(
    tasks(g).find((t) => !t.key.endsWith('info'))!.role,
    'phobos',
    'before anyone else visits',
  );
  upTo(g, 'illomen');
  resolve(g);
  assert.equal(P(g, 7).poisoned, true, 'a Haunt');
  // The Storyteller settles what a feared Halo is told.
  const halo = upTo(g, 'halo');
  assert.match(says(g), /P1 is feared by Phobos for visiting P5/);
  assert.equal(settledFields(g, halo) && resolves(g, halo), false);
  const answer = nightAnswer(g, halo)!;
  assert.deepEqual([answer.fearedAt, answer.fearedBy], [[5], 'Phobos']);
  resolve(g, { info: '2' });
  assert.equal(P(g, 1).poisoned, true, 'a Villager');
  assert.match(lastMessage(g, 1), /^2 of P5/);
  upTo(g, 'grimreaper');
  assert.match(says(g), /P8 is feared by Phobos for visiting P5/);
  resolve(g);
  assert.equal(P(g, 8).poisoned, true, 'the Horror');
  assert.equal(P(g, 5).poisoned, false, 'not the player sat on');
  assert.equal(P(g, 6).poisoned, false, 'nor Phobos');
  finishNight(g);
  assert.equal(P(g, 5).marked, undefined, 'the Horror’s mark failed');
  assert.equal(P(g, 5).curse, undefined, 'and the Haunt’s curse');
  for (const seat of [1, 4, 7, 8])
    assert.equal(P(g, seat).poisoned, false, `P${seat} until dawn only`);
  // Nobody is told who feared them, nor Phobos who came.
  const caught = [1, 4].map((n) => P(g, n).id);
  assert.ok(
    !g.messages.some(
      (m) => caught.includes(m.to) && /Phobos|feared/.test(m.text),
    ),
  );
  assert.equal(lastMessage(g, 6), 'You sit on P5.');
});
void test('visitors to anyone else are unaffected', () => {
  const g = game(SAT_ON);
  choose(g, 6, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 4).id });
  choose(g, 8, { target: P(g, 2).id });
  upTo(g, 'halo');
  assert.doesNotMatch(says(g), /Phobos/);
  resolve(g);
  assert.equal(P(g, 1).poisoned, false);
  finishNight(g);
  assert.equal(P(g, 2).marked, true);
});
for (const [name, picked, sent, feared] of [
  ['onto Phobos’s player is feared', 4, 5, true],
  ['away from Phobos’s player is not', 5, 4, false],
] as const)
  void test(`a visitor sent ${name}`, () => {
    const g = game(SAT_ON);
    finishNight(g);
    toNight(g);
    // A Nightmare haunts the Halo and moves their visit.
    Object.assign(g.hms!, {
      nightmare: {
        player: P(g, 2).id,
        bound: P(g, 1).id,
        used: true,
        night: 1,
      },
      nightmareRedirectTarget: P(g, sent).id,
      nightmareRedirectNight: g.night,
    });
    choose(g, 6, { target: P(g, 5).id });
    choose(g, 1, { target: P(g, picked).id });
    upTo(g, 'halo');
    resolve(g);
    assert.equal(P(g, 1).poisoned, feared);
  });
void test('the Stargazer and the Insomniac still see Phobos and the feared', () => {
  const g = game(SAT_ON);
  choose(g, 3, { target: P(g, 2).id });
  finishNight(g);
  toNight(g);
  choose(g, 6, { target: P(g, 2).id });
  choose(g, 1, { target: P(g, 2).id });
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  assert.match(lastMessage(g, 3), /P2 was visited tonight by: P6, P1, P8\./);
  assert.match(lastMessage(g, 2), /P1, P6( and|,) P8|P6, P1( and|,) P8/);
});
void test('an impaired Phobos fears nobody and is told the same', () => {
  const g = game(SAT_ON);
  P(g, 6).poisoned = true;
  P(g, 6).poisonUntil = 1;
  choose(g, 6, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 5).id });
  upTo(g, 'halo');
  assert.doesNotMatch(says(g), /Phobos/);
  resolve(g);
  assert.equal(P(g, 1).poisoned, false);
  assert.equal(lastMessage(g, 6), 'You sit on P5.');
});
void test('Phobos picks another living player', () => {
  const g = game(SAT_ON);
  assert.throws(() => choose(g, 6, { target: P(g, 6).id }), /eligible/);
  finishNight(g);
  toNight(g, 5);
  assert.throws(() => choose(g, 6, { target: P(g, 5).id }), /eligible/);
  choose(g, 6, { target: P(g, 1).id });
});
void test('a Good visitor is still feared by a Black Hole of a saved table', () => {
  const g = game(SAT_ON.with(5, 'necromancer'));
  g.hms!.blackhole = { target: P(g, 5).id, night: 1 };
  choose(g, 1, { target: P(g, 5).id });
  choose(g, 8, { target: P(g, 5).id });
  const halo = upTo(g, 'halo');
  assert.deepEqual(nightAnswer(g, halo)!.fearedAt, [5]);
  assert.equal(nightAnswer(g, halo)!.fearedBy, 'the Black Hole');
  resolve(g, { info: '1' });
  upTo(g, 'grimreaper');
  resolve(g);
  assert.equal(P(g, 1).poisoned, true);
  assert.equal(P(g, 8).poisoned, false);
});

// --------------------------------------------------------------- Black Hole

const PULLED = [
  'halo',
  'stargazer',
  'astronaut',
  'insomniac',
  'astrologist',
  'polestar',
  'blackhole',
  'grimreaper',
];
const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const card = (g: Game, n: number) => view(g, seat(g, n), 1, clock).nightChoice;
/** What the Storyteller's Seats page says of this player. */
const marks = (g: Game, n: number) =>
  seatStatuses(g, P(g, n)).map((s) => s.label);
/** The Black Hole's choice is made and the night stands at this role. */
function chosen(g: Game, role: string, ...seats: number[]) {
  const [target, target2] = seats.map((n) => P(g, n).id);
  const me = g.players.find((p) => p.role === 'blackhole')!;
  choose(g, me.seat, { target, ...(target2 && { target2 }) });
  return upTo(g, role);
}

void test('the Black Hole chooses 1 player at a Standard table, on Night 1 only', () => {
  const g = game(PULLED);
  assert.equal(card(g, 7)!.count, 1);
  assert.throws(() => choose(g, 7, { target: P(g, 7).id }), /eligible/);
  chosen(g, 'stargazer', 2);
  assert.equal(lastMessage(g, 7), 'You chose P2.');
  assert.ok(!g.hms!.visits.length, 'it is no visit');
  finishNight(g);
  toNight(g);
  assert.equal(card(g, 7), null);
  assert.ok(!tasks(g).some((t) => t.role === 'blackhole'));
});
void test('a choice the Storyteller skips is not asked for again', () => {
  const g = game(PULLED);
  upTo(g, 'blackhole');
  execute(
    g,
    host,
    { action: 'nightSkip', reason: 'no choice in test' },
    after(g),
  );
  finishNight(g);
  toNight(g);
  assert.equal(card(g, 7), null);
});
void test('at a Plus table it chooses 2 different players, before anybody learns something', () => {
  const g = game([
    ...PULLED.slice(0, 5),
    'asterism',
    'blackhole',
    'dreameater',
  ]);
  assert.equal(card(g, 7)!.count, 2);
  assert.throws(
    () => choose(g, 7, { target: P(g, 2).id, target2: P(g, 2).id }),
    /different/,
  );
  const astronaut = chosen(g, 'astronaut', 2, 4);
  assert.equal(lastMessage(g, 7), 'You chose P2 and P4.');
  // P2 and P4 sit beside the Astronaut, the real Evil players 4 seats away.
  assert.deepEqual(nightAnswer(g, astronaut)!.truths[''], { values: ['1'] });
  // One Villager of the Black Hole's and two real Villagers are a true answer.
  upTo(g, 'asterism');
  const stars = (...n: number[]) => ({
    star1: P(g, n[0]).id,
    star2: P(g, n[1]).id,
    star3: P(g, n[2]).id,
  });
  assert.throws(() => resolve(g, stars(2, 4, 3)), /Exactly one/);
  assert.throws(() => resolve(g, stars(1, 3, 5)), /Exactly one/);
  resolve(g, stars(2, 3, 5));
  const halo = upTo(g, 'halo');
  assert.deepEqual(nightAnswer(g, halo)!.truths['3'], { values: ['2'] });
});
void test('what the Black Hole did ends with it, and comes back with it', () => {
  const g = game(PULLED);
  choose(g, 1, { target: P(g, 3).id });
  chosen(g, 'halo', 2);
  const reading = () => {
    const halo = upTo(g, 'halo');
    return nightAnswer(g, halo)!.truths['3'].values[0];
  };
  assert.equal(reading(), '1');
  resolve(g);
  assert.match(lastMessage(g, 1), /^1 of P3/);
  assert.deepEqual(marks(g, 2), ['Sinful (Black Hole)']);
  finishNight(g);
  toNight(g, 7);
  assert.equal(reading(), '0');
  assert.deepEqual(marks(g, 2), []);
  assert.ok(
    g.messages.some((m) => m.text.startsWith('1 of P3')),
    'an old result stays as it was given',
  );
  finishNight(g);
  P(g, 7).alive = P(g, 7).publicAlive = true;
  toNight(g);
  assert.equal(card(g, 7), null, 'nobody new is chosen');
  assert.equal(reading(), '1');
});
void test('a feared Black Hole’s Villagers are not Sinful until the fear ends', () => {
  const g = game(PULLED);
  P(g, 7).poisoned = true;
  P(g, 7).poisonUntil = 1;
  const halo = chosen(g, 'halo', 2);
  assert.equal(lastMessage(g, 7), 'You chose P2.', 'and it is not told');
  assert.deepEqual(nightAnswer(g, halo)!.truths['3'], { values: ['0'] });
  P(g, 7).poisoned = false;
  assert.deepEqual(nightAnswer(g, halo)!.truths['3'], { values: ['1'] });
});
void test('a Villager with a curse can be Sinful too, and only their curse counts', () => {
  const g = game(PULLED, { 1: 'drunk' });
  chosen(g, 'halo', 2);
  assert.deepEqual(marks(g, 2).slice(0, 2), [
    'Drunk curse',
    'Sinful (Black Hole)',
  ]);
  assert.equal(P(g, 2).curse, 'drunk');
  assert.equal(registersEvil(g, P(g, 2)), true);
});
for (const [who, target] of [
  ['a Haunt', 6],
  ['the Horror', 8],
] as const)
  void test(`choosing ${who} changes nothing, and the Black Hole is not told`, () => {
    const g = game(PULLED.with(5, 'astrophage'));
    const halo = chosen(g, 'halo', target);
    assert.equal(lastMessage(g, 7), `You chose P${target}.`);
    assert.deepEqual(nightAnswer(g, halo)!.truths['3'], { values: ['0'] });
    assert.ok(!marks(g, target).some((m) => /Sinful/.test(m)));
    finishNight(g);
    toNight(g);
    assert.equal(card(g, 7), null, 'and there is no other choice');
  });
void test('a chosen Villager is Sinful only while they are a Villager', () => {
  const g = game(PULLED);
  chosen(g, 'halo', 2);
  P(g, 2).role = 'astrophage';
  assert.ok(!marks(g, 2).some((m) => /Sinful/.test(m)));
  P(g, 2).role = 'comet';
  assert.ok(marks(g, 2).includes('Sinful (Black Hole)'));
});
void test('a player who becomes the Black Hole later chooses on their next night', () => {
  const g = game(PULLED.with(6, 'astrophage'));
  finishNight(g);
  P(g, 7).role = P(g, 7).shown = 'blackhole';
  toNight(g);
  assert.equal(card(g, 7)!.count, 1);
  const halo = chosen(g, 'halo', 2);
  assert.deepEqual(nightAnswer(g, halo)!.truths['3'], { values: ['1'] });
  finishNight(g);
  toNight(g);
  assert.equal(card(g, 7), null);
});
void test('no player’s page says who the Black Hole chose', () => {
  const g = game(PULLED);
  const before = [1, 2, 3, 8].map((n) =>
    JSON.stringify(view(g, seat(g, n), 1, clock)),
  );
  // The record alone, so nothing else about the views changes.
  g.hms!.blackHoles = [{ player: P(g, 7).id, targets: [P(g, 2).id] }];
  assert.deepEqual(
    [1, 2, 3, 8].map((n) => JSON.stringify(view(g, seat(g, n), 1, clock))),
    before,
  );
});
void test('a table saved with the old Black Hole goes on without Sinful Villagers', () => {
  const g = game(PULLED.with(0, 'halo'));
  delete g.hms!.startPlayers;
  g.hms!.blackhole = { target: P(g, 3).id, night: 1 };
  assert.ok(!tasks(g).some((t) => t.role === 'blackhole'));
  finishNight(g);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'blackhole'));
  finishNight(g);
  assert.ok(!g.players.some((p) => sinfulByBlackHole(g, p)));
});

// --------------------------------------------------------------- Dying Star

// Seat 1 Halo, 2 Polestar, 3 Celestial, 4 Astronaut, 5 Insomniac, 6 Comet,
// 7 Dying Star, 8 Dreameater.
const SKY = [
  'halo',
  'polestar',
  'celestial',
  'astronaut',
  'insomniac',
  'comet',
  'dyingstar',
  'dreameater',
];
/** The day after the first night, at this point of it. */
function day(phase: Phase = 'discussion', prepare?: (g: Game) => void) {
  const g = game(SKY);
  finishNight(g);
  prepare?.(g);
  setPhase(g, phase, later());
  return g;
}
const supernova = (g: Game, by: number, target: number) =>
  execute(
    g,
    seat(g, by),
    { action: 'dyingStar', target: P(g, target).id, confirm: true },
    later(),
  );
const ruling = (g: Game) => execute(g, host, { action: 'ruleClaim' }, later());
const town = (g: Game) =>
  g.messages.filter((m) => m.to === 'all').map((m) => m.text);
const offer = (g: Game, n: number) =>
  view(g, seat(g, n), 1, clock).controls.find((c) => c.action === 'dyingStar')!;
/** Kills these seats in public, as earlier days would have. */
const bury = (g: Game, ...seats: number[]) => {
  for (const n of seats) P(g, n).alive = P(g, n).publicAlive = false;
};
/** This player has been named and `count` voted for them. */
const votes = (g: Game, n: number, count: number) => {
  g.nominees.push(P(g, n).id);
  g.ballots.push({
    id: `ballot-${n}`,
    by: P(g, 5).id,
    target: P(g, n).id,
    threshold: 4,
    count,
    votes: {},
  });
};

for (const phase of [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
] as const)
  void test(`a true supernova in the ${phase} kills both players at once`, () => {
    const g = day(phase, (g) => (P(g, 3).poisoned = true));
    supernova(g, 7, 1);
    assert.equal(
      town(g).at(-1),
      'P7 declares: I am the Dying Star, and I die with P1 in a supernova.',
    );
    assert.ok(P(g, 7).alive && P(g, 1).alive, 'not before the ruling');
    ruling(g);
    assert.deepEqual([P(g, 1).alive, P(g, 7).alive], [false, false]);
    assert.equal(town(g).at(-1), 'P7 and P1 die.');
    const lines = g.log.filter((l) => l.public).map((l) => l.text);
    assert.ok(!lines.some((l) => /Halo|Haunt/.test(l)), 'no role is named');
    assert.equal(g.phase, phase);
  });
void test('a false supernova looks the same until the ruling and kills nobody', () => {
  // The same player says it, and only what they hold differs.
  const seen = (role: string) =>
    fixedIds(5, () => {
      const g = day('discussion', (g) => {
        P(g, 7).role = P(g, 7).shown = role;
      });
      supernova(g, 7, 1);
      return {
        g,
        pages: [1, 2, 4, 5].map((n) => view(g, seat(g, n), 1, clock)),
      };
    });
  const [real, bluff] = [seen('dyingstar'), seen('astrophage')];
  assert.deepEqual(bluff.pages, real.pages);
  const { g } = bluff;
  assert.equal(
    view(g, host, 1, clock).waitingClaim!.text,
    'P7 is the Astrophage.',
  );
  ruling(g);
  assert.equal(town(g).at(-1), 'Nothing happens.');
  assert.ok(g.players.every((p) => p.alive));
  assert.throws(() => supernova(g, 7, 1), /already declared/);
});
void test('a feared Dying Star’s supernova fails and is spent', () => {
  const g = day('discussion', (g) => {
    P(g, 7).poisoned = true;
  });
  supernova(g, 7, 1);
  assert.equal(
    ruling(g),
    'P7 is the Dying Star but is feared. Nothing happens.',
  );
  assert.ok(P(g, 7).alive && P(g, 1).alive);
  assert.equal(P(g, 7).used, true);
});
void test('a supernova takes the Dying Star off the scaffold, and nobody inherits it', () => {
  const g = day('nomination', (g) => (P(g, 3).poisoned = true));
  votes(g, 4, 4);
  votes(g, 7, 5);
  assert.equal(dayLeader(g).leader, P(g, 7).id);
  supernova(g, 7, 1);
  ruling(g);
  assert.deepEqual(dayLeader(g), {
    leader: '',
    why: 'dead',
    about: P(g, 7).id,
  });
  // The town names somebody else after it, with fewer votes than that.
  votes(g, 5, 4);
  assert.equal(dayLeader(g).leader, P(g, 5).id);
  setPhase(g, 'dayReview', later());
  execute(g, host, { action: 'execute', target: P(g, 5).id }, later());
  assert.equal(g.execution, P(g, 5).id);
});
void test('a vote on a player who dies in the supernova is over', () => {
  const g = day('nomination');
  execute(
    g,
    host,
    { action: 'nominate', by: P(g, 5).id, target: P(g, 7).id },
    later(),
  );
  assert.equal(g.phase, 'defense');
  supernova(g, 7, 8);
  ruling(g);
  assert.equal(g.active, null);
  assert.equal(g.phase, 'nomination');
  assert.equal(automaticWinner(g), 'Good', 'the Horror died with them');
});
void test('nobody can declare a supernova with 4 or fewer living players', () => {
  const g = day();
  bury(g, 1, 2, 3);
  for (const n of [4, 7]) assert.equal(offer(g, n).reason, undefined);
  bury(g, 4);
  for (const n of [4, 5, 7])
    assert.equal(
      offer(g, n).reason,
      'You can’t do this with 4 or fewer living players.',
    );
  assert.throws(() => supernova(g, 7, 5), /4 or fewer living players/);
});
void test('with five living players both deaths decide the game together', () => {
  const g = day();
  bury(g, 1, 2, 3);
  // P5, P6 and the Horror are left once both are gone.
  supernova(g, 7, 4);
  ruling(g);
  assert.equal(automaticWinner(g), '');
  bury(g, 5);
  assert.equal(automaticWinner(g), 'Evil');
});
void test('only the Dying Star dies when something saves the player they name', () => {
  const g = day();
  supernova(g, 7, 1);
  assert.equal(
    view(g, host, 1, clock).waitingClaim!.result,
    'P7 dies.',
    'the Celestial saves P1',
  );
  ruling(g);
  assert.deepEqual([P(g, 1).alive, P(g, 7).alive], [true, false]);
  assert.equal(town(g).at(-1), 'P7 dies.');
});
void test('the Storyteller can declare the supernova for its player', () => {
  const g = day('discussion', (g) => (P(g, 3).poisoned = true));
  const desk = view(g, host, 1, clock).claimDesk!.find(
    (c) => c.role === 'dyingstar',
  )!;
  assert.equal(
    desk.targets.find((t) => t.id === P(g, 1).id)!.result,
    '{who} and P1 die.',
  );
  execute(
    g,
    host,
    {
      action: 'recordClaim',
      role: 'dyingstar',
      player: P(g, 7).id,
      target: P(g, 1).id,
    },
    later(),
  );
  assert.equal(town(g).at(-1), 'P7 and P1 die.');
});
