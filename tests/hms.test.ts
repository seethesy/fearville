import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  newGame,
  newPlayer,
  cursedCount,
  standardCounts,
  scriptRoles,
  HMS_RETIRED_ROLES,
  type Game,
  type Curse,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { randomizeRoles, storytellerPicks } from './setup-picks.ts';
import { pendingDeath, livingNeighbors } from '../lib/game/hms.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { HMS_ROLES, HMS_FIRST, HMS_OTHER, role } from '../lib/game/types.ts';
import { settled } from './night-answer.ts';
import { nightOrWinner } from './end-day.ts';
import { tonightPicks } from '../lib/staging/fixtures.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
// Storyteller night actions wait for the night-choice window to close,
// including a choice that opened mid-night on its own timer.
const after = (g: Game) =>
  (clock =
    Math.max(
      clock,
      g.nightChoiceDeadline ?? 0,
      ...Object.values(g.nightChoiceDeadlines ?? {}),
    ) + 1000);

// Seat order follows the role list. Curses: [seat index, curse]; a Fractured
// player's second role is `fractured`, and each night starts with the dealt
// one unless `prepare` picks the other. Fixtures start with a rules override,
// so a table need not match the standard counts.
const FILLERS = ['polestar', 'eclipse', 'halo', 'quasar', 'comet', 'oracle'];
function game(
  roles: string[],
  curses: Record<number, Curse> = {},
  fractured = '',
  prepare?: (g: Game) => void,
) {
  clock = 0;
  const g = newGame('HMS', 'Host');
  // Standard seats 5-10 with no Plus-only roles; Plus seats 8-20.
  g.script =
    roles.length > 10 || roles.some((r) => role(r)?.plus)
      ? 'celestialsPlus'
      : 'holyMoonStars';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  // A Plus fixture below 8 gets dead Villagers after the list, so the
  // listed seats keep their numbers and the extras never act.
  for (const extra of FILLERS)
    if (
      g.script === 'celestialsPlus' &&
      g.players.length < 8 &&
      !roles.includes(extra)
    )
      g.players.push({
        ...newPlayer('X' + (g.players.length + 1), g.players.length + 1),
        role: extra,
        shown: extra,
        alive: false,
      });
  for (const [i, k] of Object.entries(curses)) {
    const p = g.players[Number(i)];
    p.curse = k;
    if (k === 'fractured')
      Object.assign(p, { fractured, fracturedNext: p.role });
  }
  const used = g.players.flatMap((p) => [p.role, p.fractured ?? '']);
  g.bluffs =
    g.players.length >= 7
      ? HMS_ROLES.filter((r) => r.team === 'townsfolk' && !used.includes(r.id))
          .slice(0, 3)
          .map((r) => r.id)
      : [];
  prepare?.(g);
  execute(
    g,
    host,
    { action: 'start', override: true, reason: 'testing' },
    later(),
  );
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const order = (g: Game) =>
  tasks(g).map(
    (t) =>
      t.key.split(':')[0] +
      (t.player && t.player !== 'storyteller'
        ? ':' + g.players.find((p) => p.id === t.player)!.seat
        : t.player
          ? ':ST'
          : ''),
  );
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const p = P(g, seat);
  const t = nightChoiceTask(g, p.id);
  assert.ok(t, `seat ${seat} has a night choice`);
  const deadline = view(g, { id: p.id, host: false }, 1, clock).nightChoice
    ?.deadline;
  assert.ok(deadline, `seat ${seat} has an active deadline`);
  return execute(
    g,
    { id: p.id, host: false },
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    deadline - 1,
  );
}
// Confirms the current task with the form's defaults, as a Storyteller would,
// filling in targets for players who did not choose.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = tasks(g).find((t) => !t.done)!;
  assert.ok(t, 'a night task remains');
  const choice = g.nightChoices?.[t.key];
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  const base: Record<string, unknown> = Object.fromEntries(
    control.fields.map((f) => [f.key, f.value ?? '']),
  );
  Object.assign(base, {
    action: 'night',
    task: t.key,
    choiceId: choice?.id ?? '',
    poisonAcknowledged: true,
  });
  const keys = ['target', 'target2', 'target3'].filter((k) => k in base);
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  if (
    ![
      'gravedigger',
      'priest',
      'necromancer',
      'werewolf',
      'illomen',
      'quasar',
      'comet',
      'medium',
    ].includes(t.role)
  )
    keys.forEach((k, i) => {
      if (!base[k])
        base[k] = t.role === 'medium' ? g.hms!.nightStartDead[0] : others[i].id;
    });
  return execute(
    g,
    host,
    settled(g, { ...base, ...c, action: 'night' }, clock),
    after(g),
  );
}
// Tasks that would kill or infect are skipped unless a player chose.
const HARMFUL = ['miasma', 'grimreaper', 'werewolf', 'nightmare'];
function step(g: Game) {
  const t = tasks(g).find((t) => !t.done)!;
  const control = view(g, host, 1, clock).controls.find(
    (x) => x.action === 'night',
  )!;
  // A Fractured player is told their dealt role.
  if (t.role === 'fractured')
    return resolve(g, {
      role: g.players.find((p) => p.id === t.player)!.role,
    });
  if (
    HARMFUL.includes(t.role) &&
    !g.nightChoices?.[t.key] &&
    control.fields.some((f) => f.key === 'target')
  )
    return execute(
      g,
      host,
      { action: 'nightSkip', reason: 'no choice in test' },
      after(g),
    );
  return resolve(g);
}
function deaths(g: Game, c: Record<string, unknown> = {}) {
  const d = pendingDeath(g)!;
  assert.ok(d, 'a death is pending');
  return execute(
    g,
    host,
    { action: 'resolveDeath', death: d.id, ...c },
    later(),
  );
}
function finishNight(g: Game) {
  while (tasks(g).some((t) => !t.done)) {
    if (pendingDeath(g)) deaths(g);
    else step(g);
  }
  while (pendingDeath(g)) deaths(g);
  execute(g, host, { action: 'dawn' }, after(g));
}
function toNight(g: Game, execution?: number) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  if (execution) {
    execute(
      g,
      host,
      {
        action: 'execute',
        target: P(g, execution).id,
        override: true,
        reason: 'testing',
      },
      later(),
    );
    while (pendingDeath(g)) deaths(g);
  }
  execute(
    g,
    host,
    {
      action: 'finishDay',
      ...tonightPicks(g),
      override: true,
      reason: 'testing',
      ruling: 'continue',
    },
    later(),
  );
  assert.equal(g.phase, 'night');
}
const lastMessage = (g: Game, seat: number) =>
  g.messages.filter((m) => m.to === P(g, seat).id).at(-1)?.text ?? '';

const EIGHT = [
  'stargazer',
  'astrologist',
  'gravedigger',
  'astronaut',
  'prophet',
  'insomniac',
  'nightmare',
  'miasma',
];

void test('Divine Celestials starts, deals privately, and follows the Night 1 order', () => {
  const g = game(EIGHT);
  assert.equal(g.phase, 'night');
  assert.deepEqual(order(g), [
    'minioninfo',
    'demoninfo',
    'stargazer:1',
    'astrologist:2',
    'astronaut:4',
    'prophet:5',
    'miasma:8',
    'insomniac:6',
  ]);
  assert.match(lastMessage(g, 1), /Stargazer/);
  const v = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(v.nightChoice?.count, 1);
});

void test('Randomize, placed on the seats, gives a valid setup for every size', () => {
  // Standard deals 5-10, Plus 8-20.
  for (const [script, from, to] of [
    ['holyMoonStars', 5, 10],
    ['celestialsPlus', 8, 20],
  ] as const)
    for (let n = from; n <= to; n++)
      for (let k = 0; k < 12; k++) {
        const g = newGame('HMS', 'Host');
        g.script = script;
        g.players = Array.from({ length: n }, (_, i) =>
          newPlayer('P' + i, i + 1),
        );
        randomizeRoles(g, 1, `seed-${n}-${k}`);
        // Horror masks and curses are left for the Storyteller.
        assert.deepEqual(g.bluffs, []);
        assert.ok(!g.players.some((p) => p.curse));
        assert.equal(
          view(g, host, 1, 1).issues.some((i) => /curse/.test(i)),
          cursedCount(g) > 0,
          `${n} players, seed ${k}`,
        );
        assert.ok(
          !g.players.some((p) =>
            HMS_RETIRED_ROLES.some((r) => r.id === p.role),
          ),
        );
        execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
        assert.equal(g.phase, 'night', `${n} players, seed ${k}`);
      }
});

void test('Night 1 information and visits feed the Insomniac', () => {
  const g = game(EIGHT);
  choose(g, 1, { target: P(g, 6).id });
  // The Astrologist makes no choice.
  assert.equal(
    view(g, { id: P(g, 2).id, host: false }, 1, clock).nightChoice,
    null,
  );
  choose(g, 8, { target: P(g, 6).id });
  resolve(g);
  resolve(g);
  assert.match(lastMessage(g, 7), /Horror is P8/);
  assert.match(lastMessage(g, 8), /Haunts: P7 \(Nightmare\)/);
  resolve(g);
  assert.equal(g.hms!.stargazer[P(g, 1).id], P(g, 6).id);
  // The Astrologist sees an in-play Villager role, never their own.
  assert.throws(() => resolve(g, { reveal1: 'medium' }), /Show a Villager/);
  assert.throws(
    () => resolve(g, { reveal1: 'astrologist' }),
    /Show a Villager/,
  );
  resolve(g);
  assert.match(lastMessage(g, 2), /The stars show you the Stargazer/);
  resolve(g);
  assert.match(lastMessage(g, 4), /nearest Evil player is 3 seats/);
  // With no phone answer the Storyteller records the invocation.
  resolve(g, { invoke: 'yes', neighbor: P(g, 4).id });
  assert.match(lastMessage(g, 5), /Nightmare, Miasma/);
  assert.deepEqual(g.hms!.prophecy, {
    night: 2,
    players: [P(g, 5).id, P(g, 4).id],
  });
  resolve(g);
  assert.equal(g.hms!.infected!.target, P(g, 6).id);
  resolve(g);
  assert.match(
    lastMessage(g, 6),
    /Visited by: P1, P8\. Living neighbors who visited someone: 0/,
  );
  execute(g, host, { action: 'dawn' }, after(g));
  assert.equal(g.phase, 'discovery');
});

void test('the plague fears neighbors first and kills with the night’s deaths', () => {
  const g = game(EIGHT);
  choose(g, 8, { target: P(g, 4).id });
  finishNight(g);
  toNight(g);
  assert.deepEqual(order(g).slice(0, 1), ['plague']);
  resolve(g);
  assert.equal(P(g, 3).poisoned, true);
  assert.equal(P(g, 5).poisoned, true);
  // The plague death waits for the night's death batch.
  assert.equal(pendingDeath(g), null);
  assert.equal(P(g, 4).alive, true);
  finishNight(g);
  assert.equal(P(g, 4).alive, false);
  assert.deepEqual(g.dawnAnnouncement!.names, ['P4']);
  toNight(g);
  assert.equal(P(g, 3).poisoned, false);
});

void test('Werewolf deaths wait until after the Insomniac, then pass through prevention', () => {
  const g = game([
    'astronaut',
    'stargazer',
    'insomniac',
    'priest',
    'gravedigger',
    'prophet',
    'astrophage',
    'werewolf',
  ]);
  finishNight(g);
  toNight(g);
  finishNight(g);
  toNight(g);
  assert.equal(g.night, 3);
  P(g, 2).extraLife = 1;
  // 8 players: up to 2 targets.
  choose(g, 8, {
    target: P(g, 2).id,
    target2: P(g, 4).id,
  });
  assert.deepEqual(order(g), ['werewolf:8', 'stargazer:2', 'insomniac:3']);
  resolve(g);
  assert.equal(g.hms!.deathQueue.length, 2);
  assert.equal(pendingDeath(g), null);
  resolve(g);
  resolve(g);
  resolve(g);
  // P2 survives on an extra life.
  deaths(g);
  assert.equal(P(g, 2).alive, true);
  assert.equal(P(g, 2).extraLife, 0);
  // P4 is the Priest: killed at night, they stay dead.
  deaths(g);
  execute(g, host, { action: 'dawn' }, after(g));
  assert.equal(P(g, 4).alive, false);
  assert.equal(P(g, 4).role, 'priest');
  assert.deepEqual(g.dawnAnnouncement!.names, ['P4']);
});

function dayExecute(g: Game, seat: number, c: Record<string, unknown> = {}) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, seat).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  while (pendingDeath(g)) deaths(g, c);
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
}
void test('the Celestial saves only the first Good player who would die by day', () => {
  const g = game([
    'celestial',
    'astronaut',
    'insomniac',
    'prophet',
    'medium',
    'astrophage',
    'grimreaper',
  ]);
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 2).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'resolveDeath')!
      .description,
    /Celestial/,
  );
  deaths(g);
  assert.equal(P(g, 2).alive, true);
  assert.equal(P(g, 1).used, true, 'the shield is spent');
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  finishNight(g);
  dayExecute(g, 3);
  assert.equal(P(g, 3).alive, false, 'the second Good player dies');
});
void test('an executed Celestial makes a picked Villager Drunk and fears nobody', () => {
  const g = game([
    'celestial',
    'astronaut',
    'insomniac',
    'prophet',
    'medium',
    'astrophage',
    'grimreaper',
  ]);
  P(g, 2).curse = 'drunk';
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 1).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  // The pick is required, and only an uncursed living Villager qualifies.
  const field = view(g, host, 1, clock)
    .controls.find((c) => c.action === 'resolveDeath')!
    .fields.find((f) => f.key === 'celestialDrunk')!;
  assert.equal(field.required, true);
  assert.deepEqual(field.options!.map((o) => o.value).filter(Boolean), [
    P(g, 3).id,
    P(g, 4).id,
    P(g, 5).id,
  ]);
  assert.throws(() => deaths(g), /uncursed Villager/);
  assert.throws(
    () => deaths(g, { celestialDrunk: P(g, 2).id }),
    /uncursed Villager/,
  );
  deaths(g, { celestialDrunk: P(g, 4).id });
  assert.equal(P(g, 4).curse, 'drunk');
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  assert.ok(
    g.players.every((p) => !p.poisoned),
    'nobody is feared',
  );
  finishNight(g);
  toNight(g);
  assert.equal(P(g, 4).curse, 'drunk', 'the Drunk curse stays');
});
void test('the Astrologist learns a new in-play Villager role every night until none is left', () => {
  const g = game([
    'stargazer',
    'astrologist',
    'gravedigger',
    'astronaut',
    'prophet',
    'insomniac',
    'halo',
    'eclipse',
    'nightmare',
    'miasma',
  ]);
  const others = g.players
    .map((p) => p.role)
    .filter((r) => r !== 'astrologist' && role(r)?.team === 'townsfolk');
  // A dead player's role still counts, a departed player's does not.
  P(g, 7).alive = P(g, 7).publicAlive = false;
  P(g, 8).departed = true;
  const learnable = others.filter((r) => r !== 'eclipse');
  const answers: string[] = [];
  for (let night = 1; night <= learnable.length + 1; night++) {
    assert.equal(g.night, night);
    finishNight(g);
    answers.push(
      g.messages
        .filter((m) => m.to === P(g, 2).id && /The stars show/.test(m.text))
        .at(-1)!.text,
    );
    toNight(g);
  }
  const seen = g.hms!.astrologist[P(g, 2).id];
  assert.ok(seen.length > 5, 'learns past Night 5');
  assert.deepEqual([...seen].sort(), [...learnable].sort());
  assert.equal(answers.at(-1), 'The stars show you nothing tonight.');
  assert.equal(answers.filter((a) => /nothing/.test(a)).length, 1);
  // The Storyteller's step says that nothing is left.
  upTo(g, 'astrologist');
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
      .description!,
    /no villager role is left to show/i,
  );
  // A Villager role that comes into play later can still be learned.
  P(g, 9).role = P(g, 9).shown = 'polestar';
  resolve(g);
  assert.match(lastMessage(g, 2), /The stars show you the Polestar\./);
});
void test('a Gravedigger who took the Astrologist’s ability keeps their own list', () => {
  const g = game(AFTERLIFE.map((r) => (r === 'halo' ? 'astrologist' : r)));
  finishNight(g);
  const source = g.hms!.astrologist[P(g, 4).id];
  assert.equal(source.length, 1);
  toNight(g, 4);
  choose(g, 1, { target: P(g, 4).id });
  finishNight(g);
  toNight(g);
  finishNight(g);
  assert.equal(g.hms!.astrologist[P(g, 1).id].length, 1);
  assert.deepEqual(g.hms!.astrologist[P(g, 4).id], source);
});
void test('the Stargazer learns every non-hidden visitor to the watched player from night 2', () => {
  const g = game([
    'stargazer',
    'astronaut',
    'insomniac',
    'prophet',
    'gravedigger',
    'medium',
    'miasma',
    'grimreaper',
  ]);
  choose(g, 1, { target: P(g, 3).id });
  finishNight(g);
  assert.equal(g.hms!.stargazer[P(g, 1).id], P(g, 3).id);
  toNight(g);
  // Night 2: no choice, a late learning step.
  assert.equal(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).nightChoice,
    null,
  );
  assert.ok(order(g).indexOf('stargazer:1') > order(g).indexOf('miasma:7'));
  choose(g, 7, { target: P(g, 3).id });
  choose(g, 8, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'stargazer') step(g);
  g.hms!.visits.push({
    from: P(g, 4).id,
    to: P(g, 3).id,
    role: 'x',
    hidden: true,
  });
  resolve(g);
  assert.match(lastMessage(g, 1), /P3 was visited tonight by: P7, P8\./);
});
void test('Grim Reaper marks and reaps on confirmation; the Astrophage ends the day', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'priest',
    'medium',
    'astrophage',
    'grimreaper',
  ]);
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  assert.equal(P(g, 2).marked, true);
  const reaper = { id: P(g, 8).id, host: false };
  assert.ok(
    view(g, reaper, 1, clock).controls.some((c) => c.action === 'reap'),
  );
  assert.throws(
    () => execute(g, reaper, { action: 'reap' }, later()),
    /Confirm/,
  );
  execute(g, reaper, { action: 'reap', confirm: true }, later());
  deaths(g);
  assert.equal(P(g, 2).alive, false);
  assert.equal(P(g, 2).publicAlive, false);
  const astro = { id: P(g, 7).id, host: false };
  execute(g, astro, { action: 'astrophage', confirm: true }, later());
  assert.equal(g.phase, 'night');
  assert.ok(
    g.messages.some((m) => m.to === 'all' && /day ends early/.test(m.text)),
  );
  assert.throws(
    () => execute(g, astro, { action: 'astrophage', confirm: true }, later()),
    /cannot end/,
  );
});

void test('the Dreameater guesses once a night from Night 2; a saved player survives; the third miss kills it', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'eclipse',
    'medium',
    'necromancer',
    'dreameater',
  ]);
  assert.ok(!tasks(g).some((t) => t.role === 'dreameater'), 'not Night 1');
  finishNight(g);
  toNight(g);
  assert.equal(g.night, 2);
  assert.throws(
    () =>
      choose(g, 8, {
        guesses: [
          { player: P(g, 1).id, role: 'astronaut' },
          { player: P(g, 2).id, role: 'insomniac' },
        ],
      }),
    /at most 1 guess/,
  );
  // A correct guess on the Eclipse's player kills nobody.
  choose(g, 5, { target: P(g, 1).id });
  choose(g, 8, { guesses: [{ player: P(g, 1).id, role: 'astronaut' }] });
  finishNight(g);
  assert.equal(P(g, 1).alive, true);
  assert.equal(P(g, 8).misses ?? 0, 0);
  // A correct guess otherwise kills.
  toNight(g);
  choose(g, 8, { guesses: [{ player: P(g, 2).id, role: 'insomniac' }] });
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
  // Three wrong guesses in total: the Dreameater dies and Good wins.
  for (const misses of [1, 2, 3]) {
    toNight(g);
    choose(g, 8, { guesses: [{ player: P(g, 3).id, role: 'celestial' }] });
    finishNight(g);
    assert.equal(P(g, 8).misses, misses);
  }
  assert.equal(P(g, 8).alive, false);
  assert.equal(P(g, 3).alive, true);
  assert.ok(
    view(g, host, 1, clock).hints.includes('No living Horror: good wins.'),
  );
});
void test('a feared Dreameater’s wrong guess does not count', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'eclipse',
    'medium',
    'necromancer',
    'dreameater',
  ]);
  finishNight(g);
  toNight(g);
  P(g, 8).poisoned = true;
  choose(g, 8, { guesses: [{ player: P(g, 3).id, role: 'celestial' }] });
  finishNight(g);
  assert.equal(P(g, 8).misses ?? 0, 0);
});

void test('Medium opens a private channel, grants a dead player their ability, and hides the channel at dawn', () => {
  const g = game([
    'medium',
    'insomniac',
    'stargazer',
    'prophet',
    'gravedigger',
    'astronaut',
    'necromancer',
    'dreameater',
  ]);
  finishNight(g);
  toNight(g, 2);
  choose(g, 1, { target: P(g, 2).id });
  assert.equal(order(g)[0], 'medium:1');
  resolve(g);
  assert.ok(order(g).includes('insomniac:2'), 'dead Insomniac acts tonight');
  const dead = { id: P(g, 2).id, host: false };
  execute(
    g,
    dead,
    { action: 'chat', to: 'channel', text: 'hello from beyond' },
    later(),
  );
  assert.equal(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).channel?.with,
    'P2',
  );
  assert.ok(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).messages.some(
      (m) => m.text === 'hello from beyond',
    ),
  );
  assert.ok(
    !view(g, { id: P(g, 3).id, host: false }, 1, clock).messages.some(
      (m) => m.text === 'hello from beyond',
    ),
  );
  finishNight(g);
  assert.ok(
    !view(g, { id: P(g, 1).id, host: false }, 1, clock).messages.some(
      (m) => m.text === 'hello from beyond',
    ),
  );
  assert.ok(
    g.log.some((l) => /Medium channel[\s\S]*hello from beyond/.test(l.text)),
  );
});

// The Prophet's optional Night 1 invocation and its Night 2 cost.
const PROPHECY = [
  'eclipse',
  'astronaut',
  'insomniac',
  'prophet',
  'halo',
  'polestar',
  'nightmare',
  'miasma',
];
const prophetTask = (g: Game) => {
  while (tasks(g).find((t) => !t.done)!.role !== 'prophet') step(g);
};
void test('an invoked Prophet learns the Evil roles; on Night 2 they and the chosen neighbor face deaths the Eclipse can stop', () => {
  const g = game(PROPHECY);
  choose(g, 4, {});
  prophetTask(g);
  // The Storyteller must pick the neighbor.
  assert.throws(() => resolve(g), /living neighbors/);
  assert.throws(() => resolve(g, { neighbor: P(g, 7).id }), /living neighbors/);
  // The player's answer stands.
  assert.throws(
    () => resolve(g, { invoke: 'no', neighbor: P(g, 3).id }),
    /invoked the prophecy/,
  );
  resolve(g, { neighbor: P(g, 5).id });
  assert.match(
    lastMessage(g, 4),
    /Haunt and Horror characters in play: Nightmare, Miasma/,
  );
  // Undo restores the script state.
  execute(g, host, { action: 'undo' }, later());
  assert.equal(g.hms!.prophecy, undefined);
  resolve(g, { neighbor: P(g, 3).id });
  assert.deepEqual(g.hms!.prophecy, {
    night: 2,
    players: [P(g, 4).id, P(g, 3).id],
  });
  finishNight(g);
  assert.ok(P(g, 4).alive && P(g, 3).alive, 'nobody dies on Night 1');
  toNight(g);
  assert.deepEqual(
    g.hms!.deathQueue.map((d) => [d.player, d.cause, d.night]),
    [
      [P(g, 4).id, 'the prophecy', true],
      [P(g, 3).id, 'the prophecy', true],
    ],
  );
  choose(g, 1, { target: P(g, 3).id });
  finishNight(g);
  assert.equal(P(g, 4).alive, false);
  assert.equal(P(g, 3).alive, true, 'the Eclipse saves the neighbor');
  assert.equal(g.hms!.prophecy, undefined);
});
void test('an un-invoked or impaired Prophet schedules no cost', () => {
  const g = game(PROPHECY);
  choose(g, 4, { pass: true });
  prophetTask(g);
  resolve(g);
  assert.equal(lastMessage(g, 4), 'You keep your prophecy to yourself.');
  assert.equal(g.hms!.prophecy, undefined);
  finishNight(g);
  toNight(g);
  assert.ok(!g.hms!.deathQueue.some((d) => d.cause === 'the prophecy'));
  // A Drunk Prophet may be told anything, and nothing is scheduled.
  const drunk = game(PROPHECY, { 3: 'drunk' });
  choose(drunk, 4, {});
  prophetTask(drunk);
  resolve(drunk, { info: 'Sunspot, Grim Reaper' });
  assert.match(lastMessage(drunk, 4), /Sunspot, Grim Reaper/);
  assert.equal(drunk.hms!.prophecy, undefined);
  // The Storyteller has no Prophet reveal control any more.
  assert.ok(
    !view(drunk, host, 1, clock).controls.some(
      (c) => (c.action as string) === 'prophetReveal',
    ),
  );
});

// ---------------------------------------------- setup, curses and retired
// roles

// The standard rows: Villagers (incl. Cursed), Cursed, Haunts, Horrors.
const ROWS: Record<number, number[]> = {
  5: [3, 0, 1, 1],
  7: [5, 1, 1, 1],
  10: [7, 2, 2, 1],
  15: [11, 3, 3, 1],
  18: [13, 3, 4, 1],
  20: [14, 4, 5, 1],
};
void test('each table size needs its curses, Haunts and Horrors before dealing', () => {
  for (const [n, [villagers, cursed, haunts, horrors]] of Object.entries(
    ROWS,
  )) {
    const g = newGame('HMS', 'Host');
    g.script = Number(n) > 10 ? 'celestialsPlus' : 'holyMoonStars';
    g.players = Array.from({ length: Number(n) }, (_, i) =>
      newPlayer('P' + i, i + 1),
    );
    assert.deepEqual(standardCounts(g.script, Number(n)), {
      townsfolk: villagers,
      outsider: 0,
      traveler: 0,
      minion: haunts,
      demon: horrors,
    });
    assert.equal(cursedCount(g), cursed);
    const issues = view(g, host, 1, 1).issues.join(' ');
    assert.match(
      issues,
      new RegExp(
        `Expected ${villagers} Villagers${cursed ? ` \\(${cursed} Cursed\\)` : ''}, ${haunts} Haunts?`,
      ),
    );
    randomizeRoles(g, 1, n);
    if (cursed) {
      assert.throws(
        () => execute(g, host, { action: 'start' }, 2),
        new RegExp(`Place exactly ${cursed} curses?`),
      );
      // The start form has one field per curse of the role set.
      const form = view(g, host, 1, 1).controls.find(
        (c) => c.action === 'start',
      )!;
      assert.deepEqual(
        form.fields
          .filter((f) => f.key.startsWith('curse_'))
          .map((f) => f.key.slice('curse_'.length))
          .sort(),
        [...g.roleSet!.curses].sort(),
      );
      assert.equal(g.roleSet!.curses.length, cursed);
    }
    execute(g, host, { ...storytellerPicks(g), action: 'start' }, 2);
    assert.equal(g.phase, 'night');
    assert.equal(g.players.filter((p) => p.curse).length, cursed);
  }
});

void test('no Fools or retired roles are offered or dealt', () => {
  const ids = scriptRoles('holyMoonStars').map((r) => r.id);
  assert.ok(!scriptRoles('holyMoonStars').some((r) => r.team === 'outsider'));
  for (const id of [
    'atheist',
    'spirit',
    'mystic',
    'diviner',
    'fateweaver',
    'constellation',
    'zealot',
    'lostsoul',
    'dazed',
    'moonshiner',
  ]) {
    assert.ok(!ids.includes(id), id);
    assert.ok(
      HMS_RETIRED_ROLES.some((r) => r.id === id),
      `${id} still loads`,
    );
  }
  const g = newGame('HMS', 'Host');
  g.script = 'holyMoonStars';
  g.players = Array.from({ length: 8 }, (_, i) => newPlayer('P' + i, i + 1));
  assert.throws(
    () => execute(g, host, { action: 'setRoleSet', roles: ['zealot'] }, 1),
    /different characters from this script/,
  );
  g.players[0].role = g.players[0].shown = 'atheist';
  assert.ok(
    view(g, host, 1, 1).issues.some((i) =>
      /Assign a Divine Celestials character/.test(i),
    ),
  );
});

void test('a saved table holding retired roles loads and can be finished', () => {
  // Dealt before the roles retired, so the table started with them.
  const g = game(EIGHT);
  [
    'atheist',
    'spirit',
    'mystic',
    'diviner',
    'fateweaver',
    'lostsoul',
    'moonshiner',
    'dreameater',
  ].forEach((r, i) => (g.players[i].role = g.players[i].shown = r));
  g.players[5].acts = 'astrologist';
  g.players[5].drunk = true;
  const saved = savedGame(JSON.stringify(g));
  assert.deepEqual(
    saved.players.map(
      (p) => view(saved, { id: p.id, host: false }, 1, clock).character?.name,
    ),
    [
      'Atheist',
      'Spirit',
      'Mystic',
      'Diviner',
      'Fateweaver',
      'Lost Soul',
      'Moonshiner',
      'Dreameater',
    ],
  );
  assert.equal(
    view(saved, host, 1, clock).scriptName,
    'Divine Celestials Plus',
  );
  finishNight(saved);
  execute(
    saved,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    saved,
    host,
    { action: 'execute', target: P(saved, 8).id, override: true },
    later(),
  );
  while (pendingDeath(saved)) deaths(saved);
  nightOrWinner(saved, later());
  assert.equal(saved.phase, 'ended');
  assert.match(saved.winner, /Good/);
});

void test('no player-facing Divine Celestials text says poison', () => {
  const g = game(EIGHT);
  for (const p of g.players) p.poisoned = true;
  const text = JSON.stringify([
    view(g, host, 1, clock),
    ...g.players.map((p) => view(g, { id: p.id, host: false }, 1, clock)),
    scriptRoles('holyMoonStars'),
  ]);
  assert.doesNotMatch(text.replace(/"poison[A-Za-z]*"/g, ''), /poison/i);
});

void test('the Drunk curse impairs the ability all game', () => {
  const g = game(
    ['astronaut', 'insomniac', 'stargazer', 'astrophage', 'miasma'],
    { 0: 'drunk' },
  );
  const astronaut = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(astronaut.character?.curse, null, 'Drunk is hidden');
  while (tasks(g).find((t) => !t.done)!.role !== 'astronaut') step(g);
  const form = view(g, host, 1, clock).controls.find(
    (c) => c.action === 'night',
  )!;
  assert.match(form.description, /Drunk curse/);
  assert.equal(view(g, host, 1, clock).nightConfirmation?.impaired, true);
});

void test('a dead Vengeful player declares; a Good target dies, an Evil one survives publicly', () => {
  const g = game(
    ['astronaut', 'insomniac', 'stargazer', 'prophet', 'astrophage', 'miasma'],
    { 0: 'vengeful', 1: 'vengeful' },
  );
  assert.equal(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).character?.curse?.id,
    'vengeful',
  );
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    { action: 'execute', target: P(g, 1).id, override: true },
    later(),
  );
  deaths(g);
  const me = { id: P(g, 1).id, host: false };
  assert.ok(
    view(g, me, 1, clock).controls.some((c) => c.action === 'hagDeclare'),
  );
  execute(g, me, { action: 'hagDeclare', target: P(g, 5).id }, later());
  assert.ok(P(g, 5).alive, 'an Evil target survives');
  assert.ok(
    g.log.some((l) => l.public && /survives P1/.test(l.text)),
    'in public view',
  );
  assert.ok(
    !view(g, me, 1, clock).controls.some((c) => c.action === 'hagDeclare'),
    'one declaration',
  );
  // A second Vengeful player, killed, takes a Good player with them.
  P(g, 2).alive = false;
  g.hms!.hag![P(g, 2).id] = true;
  execute(
    g,
    { id: P(g, 2).id, host: false },
    { action: 'hagDeclare', target: P(g, 3).id },
    later(),
  );
  deaths(g);
  assert.equal(P(g, 3).alive, false);
});

void test('a Sinful Villager registers as Evil to Divine Celestials checks', () => {
  const g = game(
    ['astronaut', 'insomniac', 'stargazer', 'prophet', 'astrophage', 'miasma'],
    { 1: 'sinful' },
  );
  assert.equal(
    view(g, { id: P(g, 2).id, host: false }, 1, clock).character?.curse,
    null,
    'Sinful is hidden',
  );
  while (tasks(g).find((t) => !t.done)!.role !== 'astronaut') step(g);
  resolve(g);
  assert.match(lastMessage(g, 1), /nearest Evil player is 1 seat /);
});

void test('a Fractured player learns both roles and is told each night which one they have', () => {
  const g = game(
    ['astronaut', 'insomniac', 'medium', 'prophet', 'astrophage', 'miasma'],
    { 0: 'fractured' },
    'stargazer',
    (g) => {
      P(g, 1).fracturedNext = 'stargazer';
    },
  );
  const v = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(v.character?.name, 'Astronaut or Stargazer');
  // Told as the night begins, so their choice is open with everyone's.
  assert.equal(order(g)[0], 'fractured:1');
  assert.ok(g.done.includes('fractured:' + P(g, 1).id));
  assert.match(lastMessage(g, 1), /Tonight you have the Stargazer/);
  assert.ok(order(g).includes('stargazer:1'));
  assert.ok(!order(g).includes('astronaut:1'));
  assert.equal(nightChoiceTask(g, P(g, 1).id)!.role, 'stargazer');
  choose(g, 1, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'stargazer') step(g);
  // The role they were not dealt works like fear.
  assert.equal(view(g, host, 1, clock).nightConfirmation?.impaired, true);
  finishNight(g);
  assert.equal(P(g, 1).fracturedTonight, undefined);
});

void test('a night can’t start before the Storyteller has picked every Fractured player’s role', () => {
  const g = game(EIGHT, { 0: 'fractured' }, 'medium');
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(g, host, { action: 'noExecution' }, later());
  const control = () =>
    view(g, host, 1, clock).controls.find((c) => c.action === 'finishDay')!;
  assert.match(control().description, /Pick tonight’s role for P1/);
  assert.throws(
    () => execute(g, host, { action: 'finishDay', override: true }, later()),
    /Pick tonight’s role for P1 \(Fractured\) first\./,
  );
  const field = control().fields[0];
  assert.equal(field.required, true);
  assert.deepEqual(
    field.options!.map((o) => o.value),
    ['medium', 'stargazer'],
  );
  assert.throws(
    () => execute(g, host, { action: 'finishDay', [field.key]: 'halo' }, 1),
    /one of the Fractured player’s two roles/,
  );
  execute(g, host, { action: 'finishDay', [field.key]: 'medium' }, later());
  assert.equal(g.phase, 'night');
  assert.match(lastMessage(g, 1), /Tonight you have the Medium/);
});

void test('an Amnesiac gets generic prompts and raw results', () => {
  const g = game(
    ['stargazer', 'astronaut', 'insomniac', 'polestar', 'astrophage', 'miasma'],
    { 0: 'amnesiac', 1: 'amnesiac' },
  );
  const v = view(g, { id: P(g, 1).id, host: false }, 1, clock);
  assert.equal(v.character?.name, 'Unknown role');
  assert.equal(v.nightChoice?.label, 'Choose a player');
  assert.equal(v.nightChoice?.task, 'choice');
  while (tasks(g).find((t) => !t.done)!.role !== 'astronaut') step(g);
  resolve(g);
  assert.equal(lastMessage(g, 2), '2');
});
// The Villagers' text is the Standard and Plus script's, verbatim.
const VILLAGER_TEXT: Record<string, string> = {
  astrologist:
    'Every night, learn another Villager role in play, until you know them all.',
  astronaut:
    'At the start of the game, learn how many seats away the nearest player who registers as Evil sits.',
  stargazer:
    'At the start of the game, visit a player. Each night after, learn the names of players who visit them.',
  prophet:
    'At the start of the game, you may invoke a prophecy. Learn which Haunts and Horror are in play. If you invoke it successfully, you and one of your neighbors will face death on Night 2.',
  quasar:
    'Twice per game, at night, visit a player. Learn whether they are a Villager.',
  insomniac:
    'Every night, learn which players visited you and how many of your living neighbors visited someone else.',
  oracle:
    'Every night after the first, visit a dead player. Learn their registered alignment.',
  halo: 'Every night, visit a player. Learn how many of their living neighbors are Evil.',
  comet:
    'Once per game, at night, visit a player. At dawn, everyone learns whether that player registers as Evil.',
  eclipse:
    'Every night after the first, visit another player. Save them tonight.',
  guardianangel:
    'At the start of the game, the Storyteller chooses another Villager and tells you their role. The first time they die while you are alive, they return at the next dawn.',
  celestial:
    'While you are alive, the first time another Good player would die during the day, they survive instead. If you are executed, the Storyteller makes one eligible uncursed Villager Drunk. Evil knows whether a Celestial is in play.',
  polestar:
    'Once per game, during the day, declare another player. They cannot be executed today.',
};
void test('the Villagers use the script’s text', () => {
  for (const [id, want] of Object.entries(VILLAGER_TEXT)) {
    assert.equal(role(id)?.description, want, id);
    assert.ok(roleTips('holyMoonStars', id).length, id);
    assert.doesNotMatch(
      roleTips('holyMoonStars', id).join(' '),
      /Review your character/,
      id,
    );
  }
});
// ----------------------------------------------------------- Haunts and
// Horrors

void test('the kept Haunts and Horrors have their own tips', () => {
  const text = (id: string) => HMS_ROLES.find((r) => r.id === id)?.description;
  assert.match(text('necromancer')!, /visit a dead Haunt/);
  for (const id of ['necromancer', 'nightmare', 'grimreaper', 'miasma'])
    assert.doesNotMatch(
      roleTips('holyMoonStars', id).join(' '),
      /Review your character/,
    );
});
void test('the Grim Reaper holds at most 3 marks; a reap kills them all, clears marks and names nobody', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'prophet',
    'medium',
    'gravedigger',
    'astrophage',
    'grimreaper',
  ]);
  for (const seat of [1, 2, 3]) {
    choose(g, 8, { target: P(g, seat).id });
    while (tasks(g).find((t) => !t.done)!.role !== 'grimreaper') step(g);
    resolve(g);
    assert.ok(!P(g, seat).marked, 'marks wait for dawn');
    finishNight(g);
    assert.equal(P(g, seat).marked, true);
    toNight(g);
  }
  assert.ok(!tasks(g).some((t) => t.role === 'grimreaper'), 'no 4th mark');
  finishNight(g);
  const reaper = { id: P(g, 8).id, host: false };
  const before = g.log.length;
  execute(g, reaper, { action: 'reap', confirm: true }, later());
  while (pendingDeath(g)) deaths(g);
  for (const seat of [1, 2, 3]) assert.equal(P(g, seat).alive, false);
  assert.ok(g.players.every((p) => !p.marked));
  const announced = [
    ...g.log.slice(before).filter((l) => l.public),
    ...g.messages.filter((m) => m.to === 'all'),
  ]
    .map((x) => x.text)
    .join(' ');
  assert.doesNotMatch(announced, /P8|Grim Reaper/);
  // Reaping is a day action.
  toNight(g);
  assert.throws(
    () => execute(g, reaper, { action: 'reap', confirm: true }, later()),
    /during the day/,
  );
});
void test('the Astrophage’s day end names nobody, keeps a decided execution and needs 5 living players', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'prophet',
    'medium',
    'gravedigger',
    'astrophage',
    'grimreaper',
  ]);
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 1).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  deaths(g);
  const before = g.log.length;
  const astro = { id: P(g, 7).id, host: false };
  execute(g, astro, { action: 'astrophage', confirm: true }, later());
  assert.equal(g.phase, 'night');
  assert.equal(P(g, 1).alive, false, 'the decided execution happened');
  const announced = [
    ...g.log.slice(before).filter((l) => l.public),
    ...g.messages.filter((m) => m.to === 'all'),
  ]
    .map((x) => x.text)
    .join(' ');
  assert.match(announced, /day ends early/);
  assert.doesNotMatch(announced, /P7|Astrophage/);
  // With 4 living players it is refused.
  const h = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'prophet',
    'medium',
    'gravedigger',
    'astrophage',
    'grimreaper',
  ]);
  finishNight(h);
  for (const seat of [1, 2, 3, 4]) P(h, seat).alive = false;
  assert.throws(
    () =>
      execute(
        h,
        { id: P(h, 7).id, host: false },
        { action: 'astrophage', confirm: true },
        later(),
      ),
    /4 or fewer/,
  );
});
void test('an executed Nightmare who visits a player without a picking ability is told and picks again', () => {
  const g = game([
    'stargazer',
    'astronaut',
    'insomniac',
    'prophet',
    'medium',
    'gravedigger',
    'nightmare',
    'miasma',
  ]);
  finishNight(g);
  toNight(g, 7);
  choose(g, 7, { target: P(g, 2).id });
  finishNight(g);
  assert.ok(
    g.messages.some(
      (m) =>
        m.to === P(g, 7).id &&
        /P2 has no night ability that picks players/.test(m.text),
    ),
  );
  assert.equal(g.hms!.nightmare!.bound, '');
  toNight(g);
  choose(g, 7, { target: P(g, 8).id });
  finishNight(g);
  assert.equal(g.hms!.nightmare!.bound, P(g, 8).id);
  assert.ok(
    g.messages.some(
      (m) => m.to === P(g, 7).id && /P8 is the Miasma/.test(m.text),
    ),
  );
  assert.ok(
    g.messages.some(
      (m) => m.to === P(g, 8).id && /The Nightmare haunts P8/.test(m.text),
    ),
  );
  // A later night: the Nightmare sends the Miasma's visit elsewhere.
  toNight(g);
  choose(g, 7, { target: P(g, 1).id });
  choose(g, 8, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'miasma') step(g);
  resolve(g);
  assert.equal(g.hms!.infected!.target, P(g, 1).id);
  assert.equal(g.hms!.nightmare!.used, true);
  assert.doesNotMatch(lastMessage(g, 8), /P1/, 'the Miasma isn’t told');
});
void test('the Werewolf may pick fewer than its cap on a full moon (8 players: 1 or 2)', () => {
  for (const picks of [1, 2]) {
    const g = game([
      'astronaut',
      'insomniac',
      'stargazer',
      'prophet',
      'medium',
      'gravedigger',
      'astrophage',
      'werewolf',
    ]);
    finishNight(g);
    toNight(g);
    assert.ok(!tasks(g).some((t) => t.role === 'werewolf'), 'no full moon');
    finishNight(g);
    toNight(g);
    assert.equal(g.night, 3);
    const ids = [1, 2, 4].slice(0, picks).map((seat) => P(g, seat).id);
    choose(g, 8, {
      target: ids[0],
      target2: ids[1] ?? '',
      target3: ids[2] ?? '',
    });
    while (tasks(g).find((t) => !t.done)!.role !== 'werewolf') step(g);
    resolve(g);
    assert.equal(g.hms!.deathQueue.length, picks);
  }
});
void test('the plague fears only the victim’s Good neighbors, Sinful included', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'astrophage',
    'stargazer',
    'prophet',
    'medium',
    'gravedigger',
    'miasma',
  ]);
  P(g, 1).curse = 'sinful';
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  toNight(g);
  resolve(g);
  assert.equal(P(g, 1).poisoned, true);
  assert.equal(P(g, 3).poisoned, false);
  finishNight(g);
  assert.equal(P(g, 2).alive, false, 'an unsaved victim dies');
});
// -------------------------------------------------------- information
// Villagers

const SEEKERS = [
  'quasar',
  'oracle',
  'halo',
  'comet',
  'astronaut',
  'insomniac',
  'astrophage',
  'dreameater',
];
void test('the Quasar checks on two nights only; a Sinful Villager is still a Villager', () => {
  const g = game(SEEKERS);
  P(g, 5).curse = 'sinful';
  choose(g, 1, { target: P(g, 5).id });
  finishNight(g);
  assert.ok(
    g.messages.some(
      (m) => m.to === P(g, 1).id && m.text === 'P5 is a Villager.',
    ),
  );
  toNight(g);
  choose(g, 1, { target: P(g, 6).id });
  finishNight(g);
  assert.match(lastMessage(g, 1), /P6 is a Villager\./);
  assert.equal(P(g, 1).uses, 2);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'quasar'), 'no third check');
});
void test('the Oracle visits only the dead and reads a dead Sinful Villager as Evil', () => {
  const g = game(SEEKERS);
  P(g, 6).curse = 'sinful';
  assert.ok(!tasks(g).some((t) => t.role === 'oracle'), 'not on night 1');
  finishNight(g);
  toNight(g, 6);
  assert.throws(
    () => choose(g, 2, { target: P(g, 5).id }),
    /eligible player/,
    'a living player',
  );
  choose(g, 2, { target: P(g, 6).id });
  finishNight(g);
  assert.ok(
    g.messages.some((m) => m.to === P(g, 2).id && m.text === 'P6 is Evil.'),
  );
  // A revived player is no longer dead.
  P(g, 6).alive = P(g, 6).publicAlive = true;
  toNight(g, 5);
  assert.throws(() => choose(g, 2, { target: P(g, 6).id }), /eligible/);
});
void test('the Halo counts the visited player’s Evil living neighbors', () => {
  const g = game(SEEKERS);
  // P7 (Astrophage) and P5 (Astronaut) sit beside P6.
  choose(g, 3, { target: P(g, 6).id });
  finishNight(g);
  assert.ok(
    g.messages.some(
      (m) =>
        m.to === P(g, 3).id && m.text === '1 of P6’s living neighbors is Evil.',
    ),
  );
});
void test('the Comet’s reading is public at dawn, even when the Comet dies that night', () => {
  const g = game(SEEKERS);
  // The Dreameater first guesses on Night 2.
  finishNight(g);
  toNight(g);
  choose(g, 4, { target: P(g, 7).id });
  choose(g, 8, { guesses: [{ player: P(g, 4).id, role: 'comet' }] });
  finishNight(g);
  assert.equal(P(g, 4).alive, false);
  assert.ok(
    g.messages.some((m) => m.to === 'all' && /P7: Evil\./.test(m.text)),
  );
  for (const p of g.players)
    assert.ok(
      view(g, { id: p.id, host: false }, 1, clock).messages.some((m) =>
        /Comet’s light falls on P7: Evil/.test(m.text),
      ),
      p.name,
    );
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'comet'), 'once per game');
});
void test('Randomize never includes the Comet at tables of 5 to 7', () => {
  for (let n = 5; n <= 7; n++)
    for (let k = 0; k < 40; k++) {
      const g = newGame('HMS', 'Host');
      g.script = 'holyMoonStars';
      g.players = Array.from({ length: n }, (_, i) =>
        newPlayer('P' + i, i + 1),
      );
      randomizeRoles(g, 1, `comet-${n}-${k}`);
      assert.ok(!g.players.some((p) => p.role === 'comet'), `${n}/${k}`);
    }
  const g = newGame('HMS', 'Host');
  g.script = 'holyMoonStars';
  g.players = Array.from({ length: 7 }, (_, i) => newPlayer('P' + i, i + 1));
  randomizeRoles(g, 1, 'comet');
  g.players[0].role = g.players[0].shown = 'comet';
  assert.ok(
    view(g, host, 1, 1).issues.some((i) => /Comet needs 8 or more/.test(i)),
  );
});
// --------------------------------------------------------- protective
// Villagers

const KEEPERS = [
  'guardianangel',
  'astronaut',
  'eclipse',
  'polestar',
  'insomniac',
  'medium',
  'astrophage',
  'werewolf',
];
const warded = (seat = 2) =>
  game(KEEPERS, {}, '', (g) => {
    P(g, 1).charge = P(g, seat).id;
  });
void test('the Storyteller picks the Guardian Angel’s ward at setup; the Angel learns their role', () => {
  const g = newGame('HMS', 'Host');
  g.script = 'holyMoonStars';
  g.players = KEEPERS.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  const field = view(g, host, 1, 1)
    .controls.find((c) => c.action === 'start')!
    .fields.find((f) => f.key === 'charge_' + P(g, 1).id)!;
  assert.equal(field.required, true);
  assert.equal(field.value, '');
  // Only other Villagers can be the ward; the rest are greyed out.
  assert.deepEqual(
    field.options!.filter((o) => !o.disabled).map((o) => o.value),
    [2, 3, 4, 5, 6].map((seat) => P(g, seat).id),
  );
  assert.ok(view(g, host, 1, 1).issues.some((i) => /ward for P1/.test(i)));
  const g2 = warded(2);
  while (tasks(g2).find((t) => !t.done)!.role !== 'guardianangel') step(g2);
  resolve(g2);
  assert.ok(
    g2.messages.some(
      (m) =>
        m.to === P(g2, 1).id &&
        m.text.startsWith('Your ward is the Astronaut.') &&
        !m.text.includes('P2'),
    ),
    'the Angel learns the role, not the name',
  );
});
void test('a ward who dies while the Guardian Angel lives returns once', () => {
  const g = warded(2);
  finishNight(g);
  toNight(g, 2);
  assert.equal(P(g, 2).alive, false);
  finishNight(g);
  assert.equal(P(g, 2).alive, true, 'returns at the next dawn');
  assert.equal(P(g, 2).role, 'astronaut');
  assert.equal(P(g, 1).used, true);
  toNight(g, 2);
  finishNight(g);
  assert.equal(P(g, 2).alive, false, 'the second death is permanent');
});
void test('a ward who dies after the Guardian Angel does not return', () => {
  const g = warded(2);
  finishNight(g);
  toNight(g, 1);
  finishNight(g);
  toNight(g, 2);
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
});
void test('the Eclipse’s player survives a Horror kill; no self-visit, not on night 1', () => {
  const g = warded(5);
  assert.ok(!tasks(g).some((t) => t.role === 'eclipse'), 'not on night 1');
  finishNight(g);
  toNight(g);
  assert.throws(() => choose(g, 3, { target: P(g, 3).id }), /eligible/);
  finishNight(g);
  toNight(g);
  assert.equal(g.night, 3);
  choose(g, 3, { target: P(g, 4).id });
  choose(g, 8, { target: P(g, 4).id, target2: P(g, 6).id });
  finishNight(g);
  assert.equal(P(g, 4).alive, true, 'the Eclipse saves them');
  assert.equal(P(g, 6).alive, false);
});
void test('the Polestar’s declaration is public, and its player leading the vote means no execution', () => {
  const g = warded(2);
  finishNight(g);
  const star = { id: P(g, 4).id, host: false };
  execute(
    g,
    star,
    { action: 'polestar', target: P(g, 5).id, confirm: true },
    later(),
  );
  for (const p of g.players)
    assert.ok(
      view(g, { id: p.id, host: false }, 1, clock).messages.some(
        (m) =>
          m.text ===
          'P4 declares: I am the Polestar, and P5 can’t be executed today.',
      ),
      p.name,
    );
  assert.equal(g.hms!.polestar, undefined, 'nothing before the ruling');
  execute(g, host, { action: 'ruleClaim' }, later());
  assert.equal(g.messages.at(-1)!.text, 'P5 is not executed today.');
  // P5 leads the vote: finishing the day executes nobody.
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  g.ballots = [
    { target: P(g, 5).id, count: 6, threshold: 4 } as Game['ballots'][number],
  ];
  assert.throws(
    () => execute(g, host, { action: 'execute', target: P(g, 5).id }, later()),
    /Polestar/,
  );
  execute(g, host, { action: 'finishDay' }, later());
  assert.equal(g.phase, 'night');
  assert.equal(P(g, 5).alive, true);
  assert.equal(g.execution, '');
  assert.throws(
    () =>
      execute(
        g,
        star,
        { action: 'polestar', target: P(g, 6).id, confirm: true },
        later(),
      ),
    /during the day/,
  );
});
// --------------------------------------------- Sunspot, Black Hole and Ill
// Omen

const OMENS = [
  'halo',
  'sunspot',
  'insomniac',
  'astronaut',
  'medium',
  'illomen',
  'blackhole',
  'miasma',
];
void test('the Sunspot, Black Hole and Ill Omen are Haunts', () => {
  for (const id of ['sunspot', 'blackhole', 'illomen'])
    assert.equal(role(id)?.team, 'minion');
  assert.equal(
    HMS_ROLES.filter((r) => r.team === 'minion').length,
    7,
    'seven Haunts, the Red Giant included',
  );
});
void test('the Sunspot fears a living neighbor tonight and tomorrow', () => {
  const g = game(OMENS);
  assert.throws(() => choose(g, 2, { target: P(g, 5).id }), /eligible/);
  choose(g, 2, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'sunspot') step(g);
  resolve(g);
  assert.equal(P(g, 3).poisoned, true, 'feared tonight');
  finishNight(g);
  assert.equal(P(g, 3).poisoned, true, 'and tomorrow');
  toNight(g);
  assert.equal(P(g, 3).poisoned, false, 'until the next dusk');
});
void test('a Good visitor to the Black Hole’s player is feared before resolving; an Evil one is not', () => {
  const g = game(OMENS);
  choose(g, 7, { target: P(g, 5).id });
  choose(g, 1, { target: P(g, 5).id });
  choose(g, 8, { target: P(g, 5).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'halo') step(g);
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
      .description!,
    /Black Hole’s player/,
  );
  // Feared: the Storyteller may give any number.
  resolve(g, { info: '2' });
  assert.equal(P(g, 1).poisoned, true);
  assert.match(lastMessage(g, 1), /^2 of P5/);
  while (tasks(g).find((t) => !t.done)!.role !== 'miasma') step(g);
  resolve(g);
  assert.ok(!P(g, 8).poisoned, 'the Evil visitor is not feared');
  assert.equal(g.hms!.infected!.target, P(g, 5).id);
});
void test('the Ill Omen curses an uncursed Villager from the next dawn, once per game', () => {
  const g = game(OMENS);
  choose(g, 6, { target: P(g, 4).id, pick: 'drunk' });
  while (tasks(g).find((t) => !t.done)!.role !== 'illomen') step(g);
  resolve(g);
  assert.equal(P(g, 4).curse, undefined, 'not before dawn');
  finishNight(g);
  assert.equal(P(g, 4).curse, 'drunk', 'from the next dawn');
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'illomen'), 'once per game');
  // A cursed Villager or a non-Villager takes no curse.
  for (const seat of [4, 7]) {
    const h = game(OMENS, { 3: 'amnesiac' });
    choose(h, 6, { target: P(h, seat).id, pick: 'vengeful' });
    finishNight(h);
    assert.equal(P(h, seat).curse, seat === 4 ? 'amnesiac' : undefined);
  }
});
// ----------------------------------------------------- Haunt and Horror
// wording

const EVIL_TEXT: Record<string, string> = {
  sunspot:
    'Every night, visit one of your living neighbors. They are feared tonight and tomorrow.',
  blackhole:
    'Every night, visit a player. Every actual Good player who visits them tonight is feared that night.',
  illomen:
    'Once per game, at night, visit a player and choose a Curse. If they are an eligible uncursed Villager, they carry it for the rest of the game.',
  nightmare:
    'If you are executed, visit a player the next night. If they have an active night ability that selects players, learn their role and your Horror learns their identity and role. Once, on a later night, you may redirect one of their submitted visits to a player you choose. They are not told.',
  astrophage:
    'Once per game, during the day, you may secretly end the day. Nominations stop at once. You cannot do this with four or fewer living players.',
  grimreaper:
    'Each night, visit a player to mark them. Marks take effect at dawn. During the day, you may secretly reap: every marked player dies and all marks clear. You can hold at most three marks.',
  werewolf:
    'Every full moon night, visit up to two players to kill them in games of 8–10 players, or up to three in games of 11 or more. Full moons occur on Nights 3, 6, 9 and so on.',
  dreameater:
    'Every night after the first, you may visit a player and guess their role. If correct, they die. If you reach three wrong guesses throughout the game, you die and Evil loses.',
  miasma:
    'Each night, visit a player to infect them with plague. The next night, they face death and their actual Good neighbors are feared that night.',
};
void test('each Haunt and Horror uses the script’s text', () => {
  for (const [id, want] of Object.entries(EVIL_TEXT)) {
    assert.equal(role(id)?.description, want, id);
    assert.ok(roleTips('holyMoonStars', id).length, id);
  }
});
void test('an Ill Omen who picks a Haunt is told the usual line and no curse is placed', () => {
  const g = game(OMENS);
  assert.throws(() => choose(g, 6, { target: P(g, 4).id, pick: 'amnesiac' }));
  choose(g, 6, { target: P(g, 7).id, pick: 'drunk' });
  while (tasks(g).find((t) => !t.done)!.role !== 'illomen') step(g);
  resolve(g);
  assert.match(lastMessage(g, 6), /You curse P7\./);
  finishNight(g);
  assert.equal(P(g, 7).curse, undefined);
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'illomen'), 'the use is spent');
});
void test('the Werewolf picks up to 2 at 9 players and up to 3 at 12', () => {
  const base = [
    'astronaut',
    'insomniac',
    'stargazer',
    'prophet',
    'medium',
    'gravedigger',
    'halo',
    'quasar',
    'oracle',
    'comet',
    'astrophage',
  ];
  for (const [n, cap] of [
    [9, 2],
    [12, 3],
  ]) {
    const g = game([...base.slice(0, n - 2), 'astrophage', 'werewolf']);
    finishNight(g);
    toNight(g);
    finishNight(g);
    toNight(g);
    assert.equal(g.night, 3);
    const wolf = { id: P(g, n).id, host: false };
    const prompt = view(g, wolf, 1, clock).nightChoice!;
    assert.equal(prompt.count, cap, `${n} players`);
    assert.match(prompt.label, new RegExp(`up to ${cap}`));
  }
});
void test('an Eclipse-saved plague victim survives and their Good neighbors are still feared', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'eclipse',
    'medium',
    'necromancer',
    'miasma',
  ]);
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  toNight(g);
  choose(g, 5, { target: P(g, 2).id });
  assert.equal(order(g)[0], 'plague');
  resolve(g);
  assert.equal(P(g, 1).poisoned, true);
  assert.equal(P(g, 3).poisoned, true);
  finishNight(g);
  assert.equal(P(g, 2).alive, true);
  assert.ok(!g.dawnAnnouncement!.names.includes('P2'));
});
void test('a feared Grim Reaper’s reap kills nobody and still clears the marks', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'priest',
    'medium',
    'astrophage',
    'grimreaper',
  ]);
  choose(g, 8, { target: P(g, 2).id });
  finishNight(g);
  assert.equal(P(g, 2).marked, true);
  P(g, 8).poisoned = true;
  execute(
    g,
    { id: P(g, 8).id, host: false },
    { action: 'reap', confirm: true },
    later(),
  );
  while (pendingDeath(g)) deaths(g);
  assert.equal(P(g, 2).alive, true);
  assert.ok(g.players.every((p) => !p.marked));
});
void test('the Horror learns the haunted role; the Nightmare moves the Werewolf visit it picks', () => {
  const g = game([
    'stargazer',
    'astronaut',
    'insomniac',
    'prophet',
    'medium',
    'gravedigger',
    'nightmare',
    'werewolf',
  ]);
  finishNight(g);
  toNight(g, 7);
  choose(g, 7, { target: P(g, 8).id });
  finishNight(g);
  assert.ok(
    g.messages.some(
      (m) =>
        m.to === P(g, 8).id &&
        /The Nightmare haunts P8, the Werewolf\./.test(m.text),
    ),
  );
  toNight(g);
  assert.equal(g.night, 3);
  choose(g, 7, { target: P(g, 1).id, pick: '2' });
  choose(g, 8, { target: P(g, 2).id, target2: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'werewolf') step(g);
  resolve(g);
  assert.deepEqual(
    g.hms!.deathQueue.map((d) => d.player).sort(),
    [P(g, 1).id, P(g, 2).id].sort(),
  );
});
void test('the Black Hole’s fear ends at dawn', () => {
  const g = game(OMENS);
  finishNight(g);
  toNight(g);
  choose(g, 7, { target: P(g, 3).id });
  choose(g, 1, { target: P(g, 3).id });
  // The Sunspot fears its other neighbor, not the Halo.
  choose(g, 2, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'halo') step(g);
  resolve(g);
  assert.equal(P(g, 1).poisoned, true, 'feared tonight');
  finishNight(g);
  assert.equal(P(g, 1).poisoned, false, 'not tomorrow');
});
// ------------------------------------------------------------------- Plus
// roles

const PLUS_NEW: Record<string, [string, string, string]> = {
  asterism: [
    'Constellation',
    'townsfolk',
    'At the start of the game, learn three other players. Exactly one of them registers as Evil.',
  ],
  nova: [
    'Nova',
    'townsfolk',
    'Once per game, at night after the first, you may save both of your living neighbors tonight.',
  ],
  redgiant: [
    'Red Giant',
    'minion',
    'If you are executed, privately choose another living player. They are feared until the following dawn.',
  ],
  supernova: [
    'Supernova',
    'demon',
    'Every night after the first, visit a player to kill them. Once per game, you may visit a second player to kill them that same night.',
  ],
};
void test('the four Plus roles have their text, an icon and a tip, in Plus only', () => {
  const icons = readFileSync(
    new URL('../components/role-icon.tsx', import.meta.url),
    'utf8',
  );
  for (const [id, [name, team, text]] of Object.entries(PLUS_NEW)) {
    const r = role(id)!;
    assert.deepEqual(
      [r.name, r.team, r.description, r.plus],
      [name, team, text, true],
    );
    assert.match(icons, new RegExp(`\\n  ${id}:`), `${id} icon`);
    assert.ok(roleTips('celestialsPlus', id).length, `${id} tip`);
  }
  // The retired Holy Moon and Stars Constellation still loads.
  assert.equal(role('constellation')?.team, 'outsider');
});
void test('the Constellation learns three other players, exactly one registering Evil (Sinful counts)', () => {
  const g = game(
    [
      'asterism',
      'insomniac',
      'stargazer',
      'astronaut',
      'medium',
      'halo',
      'blackhole',
      'miasma',
    ],
    { 2: 'sinful' },
  );
  while (tasks(g).find((t) => !t.done)!.role !== 'asterism') step(g);
  const pick = (a: number, b: number, c: number) => ({
    star1: P(g, a).id,
    star2: P(g, b).id,
    star3: P(g, c).id,
  });
  assert.throws(
    () => resolve(g, pick(1, 2, 4)),
    /other than the Constellation/,
  );
  assert.throws(() => resolve(g, pick(2, 4, 5)), /Exactly one/);
  assert.throws(() => resolve(g, pick(3, 4, 7)), /Exactly one/);
  resolve(g, pick(3, 4, 5));
  assert.match(lastMessage(g, 1), /Exactly one of P3, P4 and P5 is Evil\./);
});
void test('the Nova saves the nearest living player on each side; the Supernova kills from Night 2, twice once', () => {
  const g = game([
    'insomniac',
    'astronaut',
    'nova',
    'stargazer',
    'medium',
    'halo',
    'blackhole',
    'supernova',
  ]);
  assert.ok(!tasks(g).some((t) => t.role === 'supernova'), 'no Night 1 kill');
  assert.ok(!tasks(g).some((t) => t.role === 'nova'), 'not on Night 1');
  finishNight(g);
  // P4, the Nova's right-hand seat, is executed: P5 is their neighbor now.
  toNight(g, 4);
  const supernova = { id: P(g, 8).id, host: false };
  assert.equal(view(g, supernova, 1, clock).nightChoice!.count, 2);
  choose(g, 3, {});
  choose(g, 8, { target: P(g, 2).id, target2: P(g, 5).id });
  finishNight(g);
  assert.equal(P(g, 2).alive, true, 'saved by the Nova');
  assert.equal(P(g, 5).alive, true, 'saved past the dead seat');
  assert.equal(P(g, 8).used, true, 'the second kill is spent');
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'nova'), 'once per game');
  assert.equal(view(g, supernova, 1, clock).nightChoice!.count, 1);
  choose(g, 8, { target: P(g, 6).id });
  finishNight(g);
  assert.equal(P(g, 6).alive, false);
});
void test('an executed Red Giant’s pick is feared that day and the next night', () => {
  const g = game([
    'insomniac',
    'astronaut',
    'stargazer',
    'halo',
    'medium',
    'eclipse',
    'redgiant',
    'miasma',
  ]);
  finishNight(g);
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, 7).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
  assert.throws(() => deaths(g), /Red Giant fears/);
  deaths(g, { redGiantFear: P(g, 2).id });
  assert.equal(P(g, 2).poisoned, true, 'feared that day');
  execute(
    g,
    host,
    { action: 'finishDay', override: true, reason: 'testing' },
    later(),
  );
  assert.equal(g.phase, 'night');
  assert.equal(P(g, 2).poisoned, true, 'and the next night');
  finishNight(g);
  assert.equal(P(g, 2).poisoned, false, 'until that dawn');
});
// ------------------------------------------------------------------ night
// order

void test('the night orders match the Standard and Plus script', () => {
  assert.deepEqual(HMS_FIRST, [
    'minioninfo',
    'demoninfo',
    'sunspot',
    'blackhole',
    'illomen',
    'stargazer',
    'astrologist',
    'astronaut',
    'prophet',
    'guardianangel',
    'asterism',
    'quasar',
    'comet',
    'halo',
    'miasma',
    'grimreaper',
    'insomniac',
    'deaths',
  ]);
  assert.deepEqual(HMS_OTHER, [
    'plague',
    'nightmare',
    'sunspot',
    'blackhole',
    'illomen',
    'nightmarediscovery',
    'medium',
    'eclipse',
    'nova',
    'gravedigger',
    'priest',
    'necromancer',
    'quasar',
    'comet',
    'oracle',
    'halo',
    'astrologist',
    'miasma',
    'grimreaper',
    'werewolf',
    'dreameater',
    'supernova',
    'stargazer',
    'insomniac',
    'deaths',
  ]);
  // Only the day and passive roles have no night slot.
  const slotted = new Set([...HMS_FIRST, ...HMS_OTHER]);
  assert.deepEqual(
    HMS_ROLES.filter((r) => !slotted.has(r.id)).map((r) => r.id),
    ['celestial', 'polestar', 'redgiant', 'astrophage'],
  );
  // A Fractured player is still told tonight's role first.
  const g = game(EIGHT, { 0: 'fractured' }, 'medium');
  assert.equal(order(g)[0], 'fractured:1');
});
// Edge cases the full-game runs found.
void test('the Grim Reaper gets no task when every other living player is marked', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'sunspot',
    'grimreaper',
  ]);
  for (const p of g.players) p.marked = p.role !== 'grimreaper';
  assert.ok(!tasks(g).some((t) => t.role === 'grimreaper'));
});
void test('a Nightmare redirect onto a living player makes the Medium or Oracle visit harmless', () => {
  const g = game([
    'medium',
    'oracle',
    'stargazer',
    'insomniac',
    'astronaut',
    'nightmare',
    'miasma',
  ]);
  finishNight(g);
  toNight(g, 3);
  const s = g.hms!;
  s.nightmare = { player: P(g, 6).id, bound: P(g, 1).id, used: true };
  s.nightmareRedirectTarget = P(g, 4).id;
  s.nightmareRedirectNight = g.night;
  choose(g, 1, { target: P(g, 3).id });
  choose(g, 2, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'medium') step(g);
  resolve(g);
  assert.ok(!s.channel || s.channel.night !== g.night, 'no channel opens');
  assert.match(lastMessage(g, 1), /P3/, 'the Medium is told their own pick');
  // The Oracle reads where the visit lands but is told their own pick.
  s.nightmare.bound = P(g, 2).id;
  while (tasks(g).find((t) => !t.done)!.role !== 'oracle') step(g);
  resolve(g);
  assert.match(lastMessage(g, 2), /^P3 is (Good|Evil)\./);
});

// --------------------------------------------------------------- Villager
// rules

void test('a Drunk or feared Guardian Angel’s ward stays dead', () => {
  const g = warded(2);
  finishNight(g);
  P(g, 1).curse = 'drunk';
  toNight(g, 2);
  finishNight(g);
  assert.equal(P(g, 2).alive, false);
  assert.ok(!P(g, 1).used, 'the return is not spent');
});
void test('the Polestar declares another player; a Drunk Polestar’s declaration fails', () => {
  const g = warded(2);
  finishNight(g);
  const star = { id: P(g, 4).id, host: false };
  assert.throws(
    () =>
      execute(
        g,
        star,
        { action: 'polestar', target: P(g, 4).id, confirm: true },
        later(),
      ),
    /another living player/,
  );
  P(g, 4).curse = 'drunk';
  execute(
    g,
    star,
    { action: 'polestar', target: P(g, 5).id, confirm: true },
    later(),
  );
  assert.equal(P(g, 4).used, true);
  execute(g, host, { action: 'ruleClaim' }, later());
  assert.equal(g.messages.at(-1)!.text, 'Nothing happens.');
  assert.equal(g.hms!.polestar, undefined, 'no shield');
});
void test('a living neighbor is the nearest living player on each side, past dead seats', () => {
  const g = warded(2);
  const near = (n: number) =>
    livingNeighbors(g, P(g, n))
      .map((p) => p.seat)
      .sort((a, b) => a - b);
  assert.deepEqual(near(4), [3, 5]);
  P(g, 3).alive = false;
  assert.deepEqual(near(4), [2, 5], 'one dead seat');
  P(g, 5).alive = P(g, 6).alive = false;
  assert.deepEqual(near(4), [2, 7], 'dead seats on both sides');
  // Two living players: the same one is nearest on both sides, once.
  for (const n of [1, 2, 7]) P(g, n).alive = false;
  assert.deepEqual(near(4), [8]);
});

// The Insomniac in seat 1 of a table where the seats in `dead` died before
// tonight, and who went out tonight.
function restless(dead: number[], went: [number, number, boolean?][]) {
  const g = game([
    'insomniac',
    'halo',
    'astronaut',
    'eclipse',
    'medium',
    'gravedigger',
    'astrophage',
    'miasma',
  ]);
  finishNight(g);
  for (const n of dead) P(g, n).alive = P(g, n).publicAlive = false;
  toNight(g);
  upTo(g, 'insomniac');
  g.hms!.visits = went.map(([from, to, hidden]) => ({
    from: P(g, from).id,
    to: P(g, to).id,
    role: 'x',
    night: g.night,
    ...(hidden && { hidden }),
  }));
  return g;
}
const insomniacHears = (g: Game) => {
  resolve(g);
  return lastMessage(g, 1);
};
void test('the Insomniac counts the nearest living player on each side who visited someone else', () => {
  // Seat 8 is dead: seat 7 is the neighbor on that side, and seat 8 is not.
  const g = restless(
    [8],
    [
      [7, 3],
      [8, 3],
      [2, 1],
    ],
  );
  const form = view(g, host, 1, clock).controls.find(
    (c) => c.action === 'night',
  )!;
  assert.match(
    form.description!,
    /Living neighbors: P2, P7\. Visited someone: P2, P7\./,
    'the form names who was counted',
  );
  assert.equal(
    insomniacHears(g),
    'Visited by: P2. Living neighbors who visited someone: 2.',
  );
  // Dead seats on both sides.
  assert.match(insomniacHears(restless([2, 3, 8], [[4, 5]])), /someone: 1\./);
  // A visit to themselves and a hidden visit don't count.
  assert.match(
    insomniacHears(
      restless(
        [],
        [
          [2, 2],
          [8, 3, true],
        ],
      ),
    ),
    /Visited by: nobody\. Living neighbors who visited someone: 0\./,
  );
  // Three living players, then two: the same player on both sides is one.
  assert.match(
    insomniacHears(
      restless(
        [2, 3, 5, 6, 7],
        [
          [4, 8],
          [8, 4],
        ],
      ),
    ),
    /someone: 2\./,
  );
  assert.match(
    insomniacHears(restless([2, 3, 4, 5, 6, 7], [[8, 3]])),
    /someone: 1\./,
  );
});
void test('the Halo looks past dead seats and counts who was alive when the night began', () => {
  const g = game(
    SEEKERS.map((r) => (r === 'oracle' ? 'eclipse' : r)),
    { 0: 'sinful' },
  );
  finishNight(g);
  // Seat 8 died before tonight, so seat 1's other neighbor is seat 7.
  P(g, 8).alive = P(g, 8).publicAlive = false;
  toNight(g);
  choose(g, 3, { target: P(g, 1).id });
  upTo(g, 'halo');
  const form = () =>
    view(g, host, 1, clock).controls.find((c) => c.action === 'night')!
      .description!;
  assert.match(form(), /Living neighbors of P1: P2, P7\. Evil: P7\./);
  // Someone who dies earlier tonight still counts as living.
  P(g, 7).alive = false;
  resolve(g);
  assert.match(lastMessage(g, 3), /^1 of P1’s living neighbors is Evil\./);
  P(g, 7).alive = true;
  finishNight(g);
  // A Sinful Villager counts as Evil.
  toNight(g);
  choose(g, 3, { target: P(g, 2).id });
  upTo(g, 'halo');
  resolve(g);
  assert.match(lastMessage(g, 3), /^1 of P2’s living neighbors is Evil\./);
});

// -------------------------------------------------------------- afterlife
// roles

const AFTERLIFE = [
  'gravedigger',
  'priest',
  'medium',
  'halo',
  'quasar',
  'astronaut',
  'necromancer',
  'nightmare',
  'astrophage',
  'miasma',
];
const upTo = (g: Game, r: string) => {
  while (tasks(g).find((t) => !t.done)!.role !== r) step(g);
};
// Night 1, then the day executes `seat`, then Night 2 begins.
function afterlife(seat: number) {
  const g = game(AFTERLIFE);
  finishNight(g);
  toNight(g, seat);
  assert.equal(P(g, seat).alive, false);
  return g;
}
void test('the afterlife roles use the script’s text', () => {
  const text: Record<string, string> = {
    gravedigger:
      'Once per game, at night, visit a dead Villager. At dawn, you may adopt their eligible ability for the rest of the game, retaining your own role and alignment.',
    medium:
      'Once per game, at night after the first, visit a dead Villager. Tonight they may use an eligible night ability as if alive. You share a private chat with them until dawn.',
    priest:
      'Once per game, at night after the first, visit a dead Villager. At dawn they return to life as themselves.',
    necromancer:
      'Once per game, at night after the first, visit a dead Haunt. At dawn they return to life as themselves.',
  };
  for (const [id, want] of Object.entries(text)) {
    assert.equal(role(id)?.description, want, id);
    assert.doesNotMatch(
      roleTips('holyMoonStars', id).join(' '),
      /Review your character/,
      id,
    );
  }
});
void test('a Gravedigger adopts a dead Halo’s ability from the next night and stays a Good Gravedigger', () => {
  const g = afterlife(4);
  choose(g, 1, { target: P(g, 4).id });
  finishNight(g);
  assert.deepEqual(P(g, 1).copy, { role: 'halo', from: P(g, 4).id });
  assert.equal(P(g, 1).role, 'gravedigger');
  assert.equal(P(g, 1).used, true);
  assert.match(lastMessage(g, 1), /You adopt the Halo ability/);
  assert.equal(
    view(g, { id: P(g, 1).id, host: false }, 1, clock).character?.name,
    'Gravedigger',
  );
  toNight(g);
  assert.ok(order(g).includes('halo:1'), 'acts in the Halo’s slot');
  choose(g, 1, { target: P(g, 6).id });
  upTo(g, 'halo');
  resolve(g);
  assert.match(
    lastMessage(g, 1),
    /living neighbors register as Evil|of P6’s living neighbors/,
  );
});
void test('a Gravedigger can’t adopt a Medium, Priest, starting ability or a Haunt’s', () => {
  for (const seat of [3, 2, 6, 9]) {
    const g = afterlife(seat);
    choose(g, 1, { target: P(g, seat).id });
    finishNight(g);
    assert.equal(P(g, 1).copy, undefined, AFTERLIFE[seat - 1]);
    assert.equal(P(g, 1).used, true, 'the use is spent');
    assert.equal(P(g, 1).role, 'gravedigger');
  }
});
void test('an adopted Quasar shares the source’s checks', () => {
  const g = game(AFTERLIFE);
  choose(g, 5, { target: P(g, 4).id });
  finishNight(g);
  assert.equal(P(g, 5).uses, 1);
  toNight(g, 5);
  choose(g, 1, { target: P(g, 5).id });
  finishNight(g);
  assert.equal(P(g, 1).copy?.role, 'quasar');
  toNight(g);
  choose(g, 1, { target: P(g, 6).id });
  finishNight(g);
  assert.equal(P(g, 5).uses, 2, 'the source’s ledger');
  assert.equal(P(g, 1).uses, undefined);
  toNight(g);
  assert.ok(!order(g).includes('quasar:1'), 'no checks left');
});
void test('the Medium reaches a dead Villager once; a dead Haunt gets nothing', () => {
  const g = afterlife(4);
  choose(g, 3, { target: P(g, 4).id });
  upTo(g, 'medium');
  resolve(g);
  assert.equal(P(g, 3).used, true);
  assert.ok(g.hms!.channel, 'a private chat opens');
  assert.ok(order(g).includes('halo:4'), 'the dead Halo acts tonight');
  finishNight(g);
  toNight(g);
  assert.ok(!order(g).some((k) => k.startsWith('medium')), 'once per game');
  const h = afterlife(9);
  choose(h, 3, { target: P(h, 9).id });
  upTo(h, 'medium');
  resolve(h);
  assert.equal(P(h, 3).used, true, 'the use is spent');
  assert.equal(h.hms!.channel, undefined);
  assert.equal(h.hms!.medium, undefined);
  assert.equal(lastMessage(h, 3), 'You reach out to P9…');
});
void test('the Priest returns a dead Villager as themselves; a dead Haunt stays dead', () => {
  const g = afterlife(4);
  choose(g, 2, { target: P(g, 4).id });
  finishNight(g);
  assert.equal(P(g, 4).alive, true);
  assert.equal(P(g, 4).role, 'halo');
  const h = afterlife(9);
  choose(h, 2, { target: P(h, 9).id });
  finishNight(h);
  assert.equal(P(h, 9).alive, false);
  assert.equal(P(h, 2).used, true);
});
void test('the Necromancer returns a dead Haunt as themselves; a dead Villager stays dead', () => {
  const g = afterlife(9);
  choose(g, 7, { target: P(g, 9).id });
  finishNight(g);
  assert.equal(P(g, 9).alive, true);
  assert.equal(P(g, 9).role, 'astrophage');
  const h = afterlife(4);
  choose(h, 7, { target: P(h, 4).id });
  finishNight(h);
  assert.equal(P(h, 4).alive, false);
  assert.equal(P(h, 4).role, 'halo');
  assert.equal(P(h, 7).used, true);
});

void test('a returning Amnesiac or Fractured ward never learns which role is theirs', () => {
  const astronaut = role('astronaut')!;
  for (const curse of ['amnesiac', 'fractured'] as const) {
    const g = game(KEEPERS, { 1: curse }, 'halo', (g) => {
      P(g, 1).charge = P(g, 2).id;
    });
    finishNight(g);
    toNight(g, 2);
    finishNight(g);
    assert.equal(P(g, 2).alive, true, `${curse}: returns at dawn`);
    const text = lastMessage(g, 2);
    assert.match(text, /^You have returned to life\./, curse);
    assert.doesNotMatch(text, /Your character is now/, curse);
    if (curse === 'amnesiac') {
      assert.doesNotMatch(text, /Astronaut/);
      assert.ok(!text.includes(astronaut.description));
    } else assert.match(text, /the Astronaut and the Halo/);
  }
});

void test('an Amnesiac Gravedigger adopts an ability without learning a role’s name', () => {
  const g = game(AFTERLIFE, { 0: 'amnesiac' });
  finishNight(g);
  toNight(g, 4);
  choose(g, 1, { target: P(g, 4).id });
  finishNight(g);
  assert.deepEqual(P(g, 1).copy, { role: 'halo', from: P(g, 4).id });
  const text = lastMessage(g, 1);
  assert.match(text, /You adopt another player’s ability/);
  assert.doesNotMatch(text, /Gravedigger|Halo/);
  assert.ok(!text.includes(role('halo')!.description));
});

void test('an Amnesiac who declares that they are the Polestar uses the ability, and their control says no more than anybody’s', () => {
  const g = game(KEEPERS, { 3: 'amnesiac' }, '', (g) => {
    P(g, 1).charge = P(g, 2).id;
  });
  finishNight(g);
  const star = { id: P(g, 4).id, host: false };
  const control = (n: number) => {
    const { title, description, reason } = view(
      g,
      { id: P(g, n).id, host: false },
      1,
      clock,
    ).controls.find((c) => c.action === 'polestar')!;
    return { title, description, reason };
  };
  assert.deepEqual(control(4), control(5));
  execute(
    g,
    star,
    { action: 'polestar', target: P(g, 5).id, confirm: true },
    later(),
  );
  execute(g, host, { action: 'ruleClaim' }, later());
  assert.equal(g.hms!.polestar?.target, P(g, 5).id);
});

// The Medium reaches the dead Villager in seat 4 of an afterlife table with
// that seat's role swapped in.
function reached(roleAt4: string, prepare?: (g: Game) => void) {
  const roles = [...AFTERLIFE];
  roles[3] = roleAt4;
  const g = game(roles, {}, '', prepare);
  finishNight(g);
  toNight(g, 4);
  choose(g, 3, { target: P(g, 4).id });
  return g;
}
const promptFor = (g: Game, seat: number) =>
  view(g, { id: P(g, seat).id, host: false }, 1, clock).nightChoice;

void test('a dead Villager the Medium reaches gets their choice prompt at once and it resolves', () => {
  for (const r of ['quasar', 'eclipse', 'halo']) {
    const g = reached(r);
    assert.match(lastMessage(g, 4), /You may use your night ability tonight/);
    const prompt = promptFor(g, 4);
    assert.ok(prompt, `${r}: a prompt opens`);
    assert.ok(prompt.deadline! > clock, `${r}: with its own timer`);
    choose(g, 4, { target: P(g, 6).id });
    upTo(g, 'medium');
    resolve(g);
    assert.equal(
      g.messages.filter((m) => m.to === P(g, 4).id && /The Medium/.test(m.text))
        .length,
      1,
      `${r}: told once`,
    );
    upTo(g, r);
    resolve(g);
    assert.ok(g.done.includes(`${r}:${P(g, 4).id}`), r);
  }
});

void test('a dead Fractured Villager the Medium reaches is told tonight’s role and gets its prompt', () => {
  const g = game(AFTERLIFE, { 3: 'fractured' }, 'eclipse');
  finishNight(g);
  toNight(g, 4);
  choose(g, 3, { target: P(g, 4).id });
  assert.ok(g.done.includes('fractured:' + P(g, 4).id));
  assert.match(lastMessage(g, 4), /Tonight you have the Halo/);
  assert.ok(promptFor(g, 4), 'the role’s prompt opens');
  choose(g, 4, { target: P(g, 6).id });
  upTo(g, 'halo');
  resolve(g);
  assert.ok(g.done.includes('halo:' + P(g, 4).id));
});

void test('a dead Nova whose ability is spent is told so and gets no prompt', () => {
  const g = reached('nova', (g) => {
    P(g, 4).used = true;
  });
  assert.match(lastMessage(g, 4), /Your ability cannot be used tonight/);
  assert.equal(promptFor(g, 4), null);
  assert.equal(g.hms!.medium, undefined);
});

void test('the Insomniac and the Stargazer see the Dreameater’s guess as a visit', () => {
  const g = game([
    'astronaut',
    'insomniac',
    'stargazer',
    'gravedigger',
    'eclipse',
    'medium',
    'necromancer',
    'dreameater',
  ]);
  choose(g, 3, { target: P(g, 2).id }); // the Stargazer watches the Insomniac
  finishNight(g);
  toNight(g);
  choose(g, 8, { guesses: [{ player: P(g, 2).id, role: 'celestial' }] });
  P(g, 8).poisoned = true; // impaired: the guess is still a visit
  finishNight(g);
  const said = (seat: number) =>
    g.messages
      .filter((m) => m.to === P(g, seat).id && m.at > 0)
      .map((m) => m.text)
      .join('\n');
  assert.match(said(2).split('\n').at(-1) ?? '', /P8/);
  assert.match(said(3), /P8/);
});

void test('a feared or Drunk Nightmare who is executed gets no pick', () => {
  const g = game(EIGHT);
  finishNight(g);
  P(g, 7).poisoned = true;
  toNight(g, 7);
  assert.equal(g.hms!.nightmare, undefined);
  assert.ok(!order(g).some((k) => k.startsWith('nightmare')));
});

void test('the executed Nightmare’s pick on the Stargazer is not a picking ability after Night 1', () => {
  const g = game(EIGHT);
  finishNight(g);
  toNight(g, 7);
  choose(g, 7, { target: P(g, 1).id });
  upTo(g, 'nightmare');
  resolve(g);
  assert.match(lastMessage(g, 7), /no night ability that picks players/);
  assert.equal(g.hms!.nightmare!.bound, '');
});

void test('a Guardian Angel killed the same night as their ward still brings the ward back', () => {
  const g = warded(2);
  finishNight(g);
  toNight(g);
  finishNight(g);
  toNight(g);
  assert.equal(g.night, 3, 'a full moon');
  choose(g, 3, { target: P(g, 5).id }); // the Eclipse shields someone else
  // The Werewolf kills the Angel first, then the ward.
  choose(g, 8, { target: P(g, 1).id, target2: P(g, 2).id });
  finishNight(g);
  assert.equal(P(g, 1).alive, false);
  assert.equal(P(g, 2).alive, true, 'the ward returns at dawn');
});

void test('a retried message in the Medium’s channel is sent once', () => {
  const g = reached('halo');
  const ch = g.hms!.channel!;
  const send = () =>
    execute(
      g,
      { id: ch.a, host: false },
      {
        action: 'chat',
        to: 'channel',
        text: 'Are you there?',
        messageId: '0f3a7c52-1111-4222-8333-444455556666',
      },
      later(),
    );
  send();
  send();
  assert.equal(g.messages.filter((m) => m.to === 'channel:' + ch.id).length, 1);
});
