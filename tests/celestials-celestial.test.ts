import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURSES,
  cursedCount,
  curseSetIssue,
  newGame,
  newPlayer,
  ownCurses,
  repeatsIn,
  role,
  type Game,
} from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { introduce } from '../lib/game/engine/night-run.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/hms.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import { setupCounts } from '../lib/game/types/setup.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  choose,
  clock,
  dayExecute,
  deaths,
  finishNight,
  game,
  host,
  later,
  toNight,
} from './celestials.ts';
import {
  dealRoles,
  placeRoleSet,
  seeded,
  storytellerPicks,
} from './setup-picks.ts';

// The Celestial: nobody else who is Good dies by day while they live, Evil
// knows of them, and they bring two more curses.

const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const dead = (g: Game) => g.players.filter((p) => !p.alive).map((p) => p.seat);
const settle = (g: Game) => {
  while (pendingDeath(g)) deaths(g);
};
const toDay = (g: Game) =>
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
const executed = (g: Game, n: number) => {
  toDay(g);
  execute(
    g,
    host,
    {
      action: 'execute',
      target: P(g, n).id,
      override: true,
      reason: 'testing',
    },
    later(),
  );
};
/** A death by day that is no execution. */
const strike = (g: Game, n: number) => {
  enqueueDeath(g, P(g, n).id, 'testing', { ready: true });
  settle(g);
};
const town = (g: Game) =>
  g.messages.filter((m) => m.to === 'all').map((m) => m.text);

// Seat 1 Celestial, 2 Halo, 3 Insomniac, 4 Stargazer, 5 Astronaut, 6 a
// Traveler (dealt a Villager), 7 Dying Star, 8 Astrophage, 9 Shinigami.
const SKY = [
  'celestial',
  'halo',
  'insomniac',
  'stargazer',
  'astronaut',
  'quasar',
  'dyingstar',
  'astrophage',
  'grimreaper',
];
const day = (curses = {}, roles = SKY, fractured = '') => {
  const g = game(roles, curses, fractured);
  finishNight(g);
  P(g, 6).role = P(g, 6).shown = 'executioner';
  return g;
};

// ------------------------------------------------------------------- the shield

void test('an executed Good player survives on any number of days; Evil and a Traveler die', () => {
  const g = day();
  for (const n of [2, 3, 2]) {
    dayExecute(g, n);
    assert.deepEqual(dead(g), [], `seat ${n}`);
    finishNight(g);
  }
  for (const n of [6, 8]) {
    dayExecute(g, n);
    finishNight(g);
  }
  assert.deepEqual(dead(g), [6, 8]);
});
void test('a Sinful Villager, and one a Black Hole chose, are Good all the same', () => {
  const g = day({ 1: 'sinful' });
  g.hms!.blackHoles = [{ player: P(g, 8).id, targets: [P(g, 3).id] }];
  for (const n of [2, 3]) strike(g, n);
  assert.deepEqual(dead(g), []);
});
void test('a reap kills only who is not protected', () => {
  const g = day();
  for (const n of [2, 3, 4, 6]) P(g, n).marked = true;
  execute(g, seat(g, 9), { action: 'reap', confirm: true }, later());
  settle(g);
  assert.deepEqual(dead(g), [6]);
  // With the Celestial among them, they alone die, whoever is settled first.
  const other = day();
  for (const n of [1, 2, 3, 6]) P(other, n).marked = true;
  execute(other, seat(other, 9), { action: 'reap', confirm: true }, later());
  settle(other);
  assert.deepEqual(dead(other), [1, 6]);
});
void test('the Solar Eclipse’s Good victim lives; the Celestial does not', () => {
  const roles = [...SKY.slice(0, 8), 'solareclipse'];
  for (const [target, who] of [
    [2, []],
    [1, [1]],
    [6, [6]],
  ] as const) {
    const g = game(roles);
    choose(g, 9, { target: P(g, target).id });
    P(g, 6).role = P(g, 6).shown = 'executioner';
    finishNight(g);
    execute(g, host, { action: 'eclipseFalls' }, later());
    settle(g);
    assert.deepEqual(dead(g), who, `seat ${target}`);
  }
});
void test('a supernova takes the Dying Star alone, unless it names the Celestial', () => {
  for (const [target, who] of [
    [2, [7]],
    [1, [1, 7]],
  ] as const) {
    const g = day();
    execute(
      g,
      seat(g, 7),
      { action: 'dyingStar', target: P(g, target).id, confirm: true },
      later(),
    );
    execute(g, host, { action: 'ruleClaim' }, later());
    assert.deepEqual(dead(g), who);
    assert.equal(
      town(g).at(-1),
      who.length > 1 ? 'P7 and P1 die.' : 'P7 dies.',
    );
  }
});
void test('once the Celestial is dead, Good players die that same day', () => {
  const g = day();
  strike(g, 2);
  executed(g, 1);
  deaths(g, { celestialDrunk: P(g, 3).id });
  strike(g, 2);
  assert.deepEqual(dead(g), [1, 2]);
});
void test('the night is not theirs to protect', () => {
  const g = day();
  toNight(g);
  enqueueDeath(g, P(g, 2).id, 'testing', { night: true, ready: true });
  finishNight(g);
  assert.deepEqual(dead(g), [2]);
});
void test('an impaired Celestial protects nobody and makes nobody Drunk', () => {
  const feared = day();
  P(feared, 1).poisoned = true;
  executed(feared, 2);
  settle(feared);
  assert.deepEqual(dead(feared), [2]);
  const drunk = day({ 0: 'drunk' });
  strike(drunk, 2);
  assert.deepEqual(dead(drunk), [2]);
  executed(drunk, 1);
  assert.ok(
    !view(drunk, host, 1, clock)
      .controls.find((c) => c.action === 'resolveDeath')!
      .fields.some((f) => f.key === 'celestialDrunk'),
  );
  settle(drunk);
  assert.deepEqual(dead(drunk), [1, 2]);
});
void test('a Fractured Celestial protects on the days they have the role', () => {
  const g = day({ 0: 'fractured' }, SKY, 'comet');
  strike(g, 2);
  assert.deepEqual(dead(g), []);
  g.hms!.dayRoles = { [P(g, 1).id]: 'comet' };
  strike(g, 3);
  assert.deepEqual(dead(g), [3]);
});
void test('an extra life is not spent on a death the Celestial prevents', () => {
  const g = day();
  P(g, 2).extraLife = 1;
  executed(g, 2);
  settle(g);
  assert.deepEqual([P(g, 2).alive, P(g, 2).extraLife], [true, 1]);
});
void test('nobody at the table reads who the Celestial is or why a player survived', () => {
  const g = day();
  executed(g, 2);
  assert.match(
    view(g, host, 1, clock).controls.find((c) => c.action === 'resolveDeath')!
      .description,
    /Celestial/,
  );
  settle(g);
  for (const n of [2, 3, 4, 6]) {
    const page = view(g, seat(g, n), 1, clock);
    // The rules list the role for everybody; nothing else names it.
    const told = JSON.stringify({
      messages: page.messages,
      log: page.log,
      players: page.players,
      me: page.me,
      dawn: page.dawnAnnouncement,
      controls: page.controls,
    });
    assert.doesNotMatch(told, /[Cc]elestial|shield|prevented|protect/);
  }
});

// ---------------------------------------------------------- the first night

const START: [string, number][] = [
  ...[5, 6, 7, 8, 9, 10].map((n): [string, number] => ['holyMoonStars', n]),
  ...[8, 11, 15, 20].map((n): [string, number] => ['celestialsPlus', n]),
];
/** A table with the counts of its size, with or without a Celestial. */
function dealt(script: string, n: number, celestial: boolean, now = 1) {
  const g = lobby(script, n);
  for (let offset = 0; ; offset++) {
    assert.ok(offset < 60, `${script} ${n}: no such set`);
    dealRoles(g, now, offset);
    if (g.players.some((p) => p.role === 'celestial') === celestial) return g;
  }
}
function lobby(script: string, n: number) {
  const g = newGame('SKY', 'Host');
  g.script = script as Game['script'];
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}

void test('Evil is told on the first night whether a Celestial is in play, at every size', () => {
  for (const [script, n] of START)
    for (const celestial of [true, false]) {
      const g = dealt(script, n, celestial);
      execute(g, host, { action: 'start', ...storytellerPicks(g) }, 2);
      const line = celestial
        ? 'A Celestial is in play.'
        : 'No Celestial is in play.';
      introduce(g, 3);
      for (const p of g.players) {
        const told = g.messages
          .filter(
            (m) =>
              m.to === p.id && /(A|No) Celestial is in play\./.test(m.text),
          )
          .map((m) => m.text);
        const evil = ['minion', 'demon'].includes(role(p.role)!.team);
        const at = `${script} ${n} ${p.name} ${p.role}`;
        assert.equal(told.length, evil ? 1 : 0, at);
        if (!evil) continue;
        assert.ok(told[0].includes(line), at);
        // A table without introductions names nobody and no masks.
        if (n < 7) assert.equal(told[0], line, at);
        const card = view(g, { id: p.id, host: false }, 1, 3).character!;
        if (n < 7) assert.deepEqual(card.told, [line], at);
      }
    }
});

// --------------------------------------------------------------- the curses

const checks = (g: Game) =>
  (view(g, host, 1, 1).setupChecks ?? []).map((c) => c.text).join(' ');
const roleSet = (g: Game, roles: string[], curses: string[]) =>
  execute(g, host, { action: 'setRoleSet', roles, curses }, later());

void test('a Celestial in the role set asks for two more curses, and the set without them none', () => {
  for (const [script, n] of START) {
    const g = dealt(script, n, true);
    const own = ownCurses(g);
    assert.equal(cursedCount(g), own + 2, `${script} ${n}`);
    assert.equal(g.roleSet!.curses.length, own + 2);
    assert.doesNotMatch(checks(g), /curses for the role set/);
    const without = dealt(script, n, false);
    assert.equal(cursedCount(without), own);
    // Only the Storyteller sees the number that gives it away.
    for (const [table, count] of [
      [g, own + 2],
      [without, own],
    ] as const) {
      assert.equal(view(table, host, 1, 1).cursedCount, count);
      const page = view(table, seat(table, 1), 1, 1);
      assert.deepEqual([page.cursedCount, page.ownCurses], [own, own]);
      assert.equal(page.roleSet, null);
    }
  }
});
void test('Taking the Celestial out lowers the number again', () => {
  const g = dealt('holyMoonStars', 8, true);
  const { roles, curses } = g.roleSet!;
  roleSet(
    g,
    roles.filter((id) => id !== 'celestial'),
    curses,
  );
  assert.equal(cursedCount(g), ownCurses(g));
  assert.match(checks(g), /Choose 1 curse for the role set \(3 chosen\)\./);
});
void test('at 5 players the two curses are never Drunk, and the game starts', () => {
  const g = dealt('holyMoonStars', 5, true);
  assert.deepEqual([ownCurses(g), cursedCount(g)], [0, 2]);
  const { roles } = g.roleSet!;
  roleSet(g, roles, ['drunk', 'sinful']);
  assert.match(
    checks(g),
    /The 2 curses a Celestial adds are never Drunk\. Change the curses of the role set\./,
  );
  roleSet(g, roles, ['vengeful', 'sinful']);
  // Both on the other Villagers.
  const others = g.players.filter(
    (p) => role(p.role)?.team === 'townsfolk' && p.role !== 'celestial',
  );
  execute(
    g,
    host,
    {
      ...storytellerPicks(g),
      action: 'start',
      curse_vengeful: others[0].id,
      curse_sinful: others[1].id,
    },
    later(),
  );
  assert.equal(g.phase, 'night');
  // With no uncursed Villager left the Storyteller is asked for nobody.
  finishNight(g);
  const celestial = g.players.find((p) => p.role === 'celestial')!;
  executed(g, celestial.seat);
  settle(g);
  assert.equal(celestial.alive, false);
  assert.deepEqual(
    others.map((p) => p.curse),
    ['vengeful', 'sinful'],
  );
});
void test('one of the two extra curses can be the Celestial’s own', () => {
  const g = dealt('holyMoonStars', 5, true);
  roleSet(g, g.roleSet!.roles, ['vengeful', 'sinful']);
  const celestial = g.players.find((p) => p.role === 'celestial')!;
  const other = g.players.find(
    (p) => role(p.role)?.team === 'townsfolk' && p !== celestial,
  )!;
  execute(
    g,
    host,
    {
      ...storytellerPicks(g),
      action: 'start',
      curse_vengeful: celestial.id,
      curse_sinful: other.id,
    },
    later(),
  );
  assert.equal(g.phase, 'night');
  assert.deepEqual([celestial.curse, other.curse], ['vengeful', 'sinful']);
});
void test('Drunk by hand on such a seat keeps the game from starting', () => {
  const g = dealt('holyMoonStars', 5, true);
  delete g.roleSet;
  const [a, b] = g.players.filter((p) => role(p.role)?.team === 'townsfolk');
  a.curse = 'drunk';
  b.curse = 'sinful';
  assert.match(checks(g), /never Drunk/);
  // The form does not offer it either.
  const keys = view(g, host, 1, 1)
    .controls.find((c) => c.action === 'start')!
    .fields.map((f) => f.key);
  assert.ok(!keys.includes('curse_drunk'));
  assert.ok(keys.includes('curse_sinful'));
});
void test('a curse is used twice only where the table asks for more than there are', () => {
  const all = CURSES.map((k) => k.id as string);
  assert.equal(
    curseSetIssue(['sinful', 'sinful'], 1, 3),
    'Each curse can be placed only once.',
  );
  assert.equal(curseSetIssue([...all, 'sinful'], 4, 6), '');
  assert.match(
    curseSetIssue([...all, 'drunk'], 4, 6),
    /^Only one curse can be used twice, and never Drunk\.$/,
  );
  const g = dealt('celestialsPlus', 20, true);
  assert.equal(cursedCount(g), 6);
  assert.equal(repeatsIn(g.roleSet!.curses), 1);
  // Never at a table that has enough.
  const small = dealt('celestialsPlus', 12, true);
  assert.throws(
    () => roleSet(small, small.roleSet!.roles, ['sinful', 'sinful', 'drunk']),
    /Choose different curses/,
  );
  // A set that has one keeps it when the Celestial leaves, and is told.
  roleSet(
    g,
    g.roleSet!.roles.filter((id) => id !== 'celestial'),
    g.roleSet!.curses,
  );
  assert.match(checks(g), /Each curse can be placed only once/);
});
void test('two Fractured players each have a second role and a first night', () => {
  const g = dealt('celestialsPlus', 20, true);
  roleSet(g, g.roleSet!.roles, [
    ...CURSES.map((k) => k.id as string),
    'fractured',
  ]);
  placeRoleSet(g, later());
  const fields = () =>
    view(g, host, 1, 1).controls.find((c) => c.action === 'saveSetup')!.fields;
  const villagers = g.players.filter((p) => role(p.role)?.team === 'townsfolk');
  const picks = Object.fromEntries(
    fields()
      .filter((f) => f.key.startsWith('curse_'))
      .map((f, i) => [f.key, villagers[i].id]),
  );
  assert.equal(Object.keys(picks).length, 6);
  execute(g, host, { ...picks, action: 'saveSetup' }, later());
  const pair = [picks.curse_fractured, picks.curse_fractured_2].map((id) =>
    g.players.find((p) => p.id === id)!,
  );
  assert.deepEqual(
    pair.map((p) => p.curse),
    ['fractured', 'fractured'],
  );
  const spare = fields()
    .find((f) => f.key === 'fracturedRole')!
    .options!.filter((o) => o.value && !o.disabled)
    .map((o) => o.value);
  const save = (c: Record<string, string>) =>
    execute(g, host, { ...c, action: 'saveSetup' }, later());
  save({ fracturedRole: spare[0], fracturedRole_2: spare[0] });
  assert.match(
    checks(g),
    new RegExp(`out-of-play Villager role as ${pair[1].name}`),
  );
  save({ fracturedRole_2: spare[1] });
  save({ fracturedNext: spare[0], fracturedNext_2: pair[1].role });
  assert.deepEqual(
    pair.map((p) => [p.fractured, p.fracturedNext]),
    [
      [spare[0], spare[0]],
      [spare[1], pair[1].role],
    ],
  );
  save({ fracturedRole_2: '' });
  assert.deepEqual(
    pair.map((p) => p.fractured),
    [spare[0], undefined],
  );
});
void test('Randomize brings the curses a drawn Celestial needs', () => {
  for (const [script, n] of START) {
    const g = lobby(script, n);
    const seen = new Set<boolean>();
    for (let k = 0; k < 60; k++) {
      const set = randomRoleSet({
        script,
        players: n,
        counts: setupCounts(g)!,
        cursed: ownCurses(g),
        random: seeded(`${script}-${n}-${k}`),
      })!;
      const celestial = set.roles.includes('celestial');
      seen.add(celestial);
      const total = ownCurses(g) + (celestial ? 2 : 0);
      assert.equal(set.curses.length, total, `${script} ${n}`);
      assert.equal(curseSetIssue(set.curses, ownCurses(g), total), '');
    }
    assert.equal(seen.size, 2, `${script} ${n}`);
  }
});
