// Which roles Divine Celestials deals, how many of each team, and what becomes
// of a table that holds a role it no longer deals.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HMS_LEFT_ROLES,
  HMS_ROLES,
  cursedCount,
  newGame,
  newPlayer,
  role,
  scriptRoles,
  setupCounts,
  standardCounts,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, setupChecks, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { randomRoleSet } from '../lib/game/random-role-set.ts';
import { deaths, finishNight, game, later, P, toNight } from './celestials.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { nightOrWinner } from './end-day.ts';
import { seeded } from './setup-picks.ts';
import { distributionText } from '../app/table/page/phase.ts';

const host = { id: 'host', host: true };
const VERSIONS = [
  ['holyMoonStars', 5, 10],
  ['celestialsPlus', 8, 20],
] as const;
const LEFT = HMS_LEFT_ROLES.map((r) => r.id);

function lobby(script: RoleScript, n: number) {
  const g = newGame('ROSTER', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) =>
    newPlayer('P' + (i + 1), i + 1),
  );
  return g;
}
const drawn = (g: Game, seed: string) =>
  randomRoleSet({
    script: g.script,
    players: g.players.length,
    counts: setupCounts(g)!,
    cursed: cursedCount(g),
    random: seeded(seed),
  })!;
const texts = (g: Game, step: string) =>
  setupChecks(g)
    .filter((c) => c.step === step)
    .map((c) => c.text);

void test('the roster stands in the order every list of roles shows', () => {
  const names = (plus: boolean, team: string) =>
    HMS_ROLES.filter((r) => r.team === team && !!r.plus === plus)
      .map((r) => r.name)
      .join(', ');
  assert.deepEqual(
    ['townsfolk', 'traveler', 'minion', 'demon'].map((t) => names(false, t)),
    [
      'Astronaut, Astrologist, Stargazer, Insomniac, Halo, Oracle, Constellation, Comet, Sunlight, Priest, Celestial',
      'Loki, Vayu',
      'Astrophage, Black Hole, Phobos',
      'Shinigami, Solar Eclipse',
    ],
  );
  assert.deepEqual(
    ['townsfolk', 'traveler', 'minion', 'demon'].map((t) => names(true, t)),
    [
      'Prophet, Quasar, Gravedigger, Star-crossed, Amaterasu, Red Tulip, Aurora',
      'Isis, Wukong',
      'Necromancer, Dying Star',
      'Dreameater',
    ],
  );
});

void test('every table size has the numbers of Horrors of Fearville', () => {
  for (const [mine, theirs] of [
    ['holyMoonStars', 'horrors'],
    ['celestialsPlus', 'horrorsPlus'],
  ])
    for (let n = 5; n <= 20; n++) {
      assert.deepEqual(standardCounts(mine, n), standardCounts(theirs, n));
      const counts = standardCounts(mine, n);
      if (counts)
        assert.equal(counts.traveler, n < 8 ? 0 : n < 13 ? 1 : n < 17 ? 2 : 3);
    }
});

void test('a table of eight and one of five ask for their roles and curses, two more with a Celestial', () => {
  for (const [n, villagers, traveler, curses] of [
    [8, 5, 1, 1],
    [5, 3, 0, 0],
  ]) {
    const g = lobby('holyMoonStars', n);
    assert.deepEqual(setupCounts(g), {
      townsfolk: villagers,
      outsider: 0,
      traveler,
      minion: 1,
      demon: 1,
    });
    assert.equal(cursedCount(g), curses);
    execute(
      g,
      host,
      { action: 'setRoleSet', roles: ['celestial'], curses: [] },
      1,
    );
    assert.equal(cursedCount(g), curses + 2);
  }
});

void test('a table dealt before keeps the number of curses it was dealt', () => {
  const g = game(['celestial', 'priest', 'halo', 'astrophage', 'grimreaper']);
  assert.equal(cursedCount(g), 2);
  delete g.hms!.startPlayers;
  assert.equal(cursedCount(g), 0);
  const seen = view(g, { id: P(g, 2).id, host: false }, 1, later());
  assert.equal(
    distributionText(seen),
    '3 Villagers · 0 Travelers · 1 Haunt · 1 Horror',
    'nothing about a Celestial’s curses, which this table never had',
  );
});

void test('Randomize never puts the Black Hole and the Celestial in one set, and draws both', () => {
  for (const [script, from, to] of VERSIONS)
    for (let n = from; n <= to; n++) {
      const seen = { blackhole: 0, celestial: 0 };
      for (let k = 0; k < 120; k++) {
        const { roles } = drawn(lobby(script, n), `apart-${n}-${k}`);
        assert.equal(new Set(roles).size, n, `${script} ${n} ${k}`);
        const both = (['blackhole', 'celestial'] as const).filter((id) =>
          roles.includes(id),
        );
        assert.ok(both.length < 2, `${script} ${n} ${k}`);
        for (const id of both) seen[id]++;
      }
      assert.ok(seen.blackhole && seen.celestial, `${script} ${n}`);
    }
});

void test('both picked by hand wait for the override, which goes with either of them', () => {
  const g = lobby('holyMoonStars', 7);
  const set = [
    'celestial',
    'halo',
    'oracle',
    'priest',
    'comet',
    'blackhole',
    'grimreaper',
  ];
  const curses = ['sinful', 'amnesiac', 'vengeful'];
  const save = (roles: string[], more = {}) =>
    execute(g, host, { action: 'setRoleSet', roles, curses, ...more }, 1);
  const apart = () => texts(g, 'roles').filter((t) => /kept apart/.test(t));
  save(set);
  assert.deepEqual(apart(), [
    'The Black Hole and the Celestial are kept apart. The Celestial brings 2 more curses and the Black Hole makes more Villagers Sinful, so Good would have too few players to trust. Take one of them out, or override the rules in the Roles step.',
  ]);
  save(set, { together: true });
  assert.deepEqual(apart(), []);
  const seen = () => view(g, host, 1, 1).roleSet!;
  assert.equal(seen().together, true);
  // Another tap keeps it; taking one of the two out ends it.
  save(set.with(1, 'insomniac'));
  assert.deepEqual(apart(), []);
  save(set.with(5, 'phobos'));
  assert.equal(seen().together, undefined);
  save(set);
  assert.equal(apart().length, 1);
  // Other sets take no notice of it.
  save(set.with(5, 'phobos'), { together: true });
  assert.equal(seen().together, undefined);
});

void test('no list of the setup offers a role the script no longer deals', () => {
  for (const [script, from, to] of VERSIONS)
    for (const n of [from, to]) {
      const g = lobby(script, n);
      const { roles, curses } = drawn(g, `offer-${n}`);
      execute(g, host, { action: 'setRoleSet', roles, curses }, 1);
      const state = JSON.stringify(view(g, host, 1, 1));
      for (const r of HMS_LEFT_ROLES)
        assert.ok(!state.includes(`"${r.id}"`), `${script} ${n}: ${r.name}`);
      for (const id of LEFT) {
        assert.ok(!scriptRoles(script).some((r) => r.id === id), id);
        assert.throws(
          () =>
            execute(
              g,
              host,
              { action: 'assignRole', player: g.players[0].id, role: id },
              1,
            ),
          /from this script/,
        );
      }
    }
});

void test('a lobby saved with a role set that no longer fits keeps its players and asks for another', () => {
  const g = lobby('holyMoonStars', 7);
  g.roleSet = {
    roles: [
      'medium',
      'eclipse',
      'halo',
      'oracle',
      'comet',
      'sunspot',
      'grimreaper',
    ],
    curses: ['sinful'],
  };
  const saved = savedGame(JSON.stringify(g));
  assert.equal(saved.players.length, 7);
  assert.ok(
    texts(saved, 'roles').includes(
      'Divine Celestials has no Medium, Eclipse, Sunspot. Choose other roles for the role set.',
    ),
    texts(saved, 'roles').join('\n'),
  );
  assert.throws(
    () => execute(saved, host, { action: 'start' }, 1),
    /Assign all characters/,
  );
  const set = drawn(saved, 'again');
  execute(saved, host, { action: 'setRoleSet', ...set }, 2);
  assert.deepEqual(texts(saved, 'roles'), []);
});

// ------------------------------------------------- tables dealt before

const BEFORE = [
  'halo',
  'sunspot',
  'medium',
  'oracle',
  'quasar',
  'polestar',
  'eclipse',
  'miasma',
];

void test('a table dealt with roles that left keeps its numbers, and everyone may note them', () => {
  const g = savedGame(JSON.stringify(game(BEFORE.toSpliced(4, 1, 'comet'))));
  assert.deepEqual(setupCounts(g), {
    townsfolk: 6,
    outsider: 0,
    traveler: 0,
    minion: 1,
    demon: 1,
  });
  const seats = g.players.map((p) =>
    view(g, { id: p.id, host: false }, 1, later()),
  );
  // Every seat has the same list, so it says nothing about who holds one.
  for (const v of seats) assert.deepEqual(v.formerRoles, seats[0].formerRoles);
  assert.deepEqual(
    [...seats[0].formerRoles!].sort(),
    ['quasar', ...LEFT.filter((id) => !role(id)!.plus)].sort(),
  );
  // A table of today has none.
  const now = game(['halo', 'comet', 'oracle', 'astrophage', 'grimreaper']);
  assert.deepEqual(
    view(now, { id: P(now, 1).id, host: false }, 1, later()).formerRoles,
    [],
  );
});

for (const roles of [
  BEFORE.toSpliced(4, 1, 'comet'),
  [
    'guardianangel',
    'nova',
    'halo',
    'insomniac',
    'gravedigger',
    'redgiant',
    'illomen',
    'nightmare',
    'werewolf',
  ],
  [
    'halo',
    'insomniac',
    'nova',
    'oracle',
    'comet',
    'priest',
    'astrophage',
    'supernova',
  ],
])
  void test(`a game in progress with ${roles.filter((id) => LEFT.includes(id)).join(', ')} loads, plays its nights and finishes`, () => {
    const started = game(roles, {}, '', (g) => {
      for (const p of g.players)
        if (p.role === 'guardianangel') p.charge = P(g, 3).id;
    });
    let g = savedGame(JSON.stringify(started));
    assert.ok(tasks(g).length);
    for (let night = 0; night < 4 && g.phase === 'night'; night++) {
      finishNight(g);
      g = savedGame(JSON.stringify(g));
      if ((g.phase as string) !== 'ended') toNight(g);
    }
    if (g.phase !== 'ended') {
      finishNight(g);
      execute(
        g,
        host,
        { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
        later(),
      );
      const horror = g.players.find((p) => role(p.role)!.team === 'demon')!;
      if (horror.alive)
        execute(
          g,
          host,
          { action: 'execute', target: horror.id, override: true },
          later(),
        );
      while (pendingDeath(g)) deaths(g);
      nightOrWinner(g, later());
    }
    assert.equal(g.phase, 'ended');
    assert.match(g.winner, /^(Good|Evil)/);
  });
