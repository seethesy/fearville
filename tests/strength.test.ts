// Role and team strength for both scripts (lib/game/hof/strength.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELESTIALS_CURSE_RATINGS,
  CELESTIALS_RATINGS,
  CURSE_RATINGS,
  EVIL_SUBCATEGORIES,
  GOOD_SUBCATEGORIES,
  GOOD_WEIGHTS,
  ROLE_RATINGS,
  SUBCATEGORY_LABELS,
  curseRating,
  hasStrength,
  horrorsTotals,
  mainCategory,
  ratingsFor,
  roleRating,
  roleValue,
  strengthFigure,
  strengthOf,
  strengthText,
  subcategoriesOf,
  subcategoryRatings,
  subcategoryValue,
  sumOfKinds,
  teamStrength,
  typicalAverages,
  verdictFor,
} from '../lib/game/hof/strength.ts';
import {
  TYPICAL_INPUTS,
  TYPICAL_TOTALS,
} from '../lib/game/hof/typical-totals.ts';
import {
  TYPICAL_COMMAND,
  TYPICAL_VERSIONS,
  sampleTotals,
  typicalInputs,
  typicalPlayers,
} from './typical-totals.ts';
import {
  CURSES,
  TEAM_COUNTS,
  HMS_RETIRED_ROLES,
  HMS_ROLES,
  HOF_ROLES,
  HOF_RETIRED_ROLES,
  role,
  type RoleDef,
} from '../lib/game/types.ts';

const GROUP_TEAM = {
  villager: 'townsfolk',
  traveler: 'traveler',
  haunt: 'minion',
  horror: 'demon',
} as const;

void test('every Horrors role and curse has a strength and a category', () => {
  const missing = HOF_ROLES.filter((r) => !roleRating(r.id)).map((r) => r.id);
  assert.deepEqual(missing, [], 'Horrors roles without a rating');
  for (const c of CURSES) {
    const rating = CURSE_RATINGS[c.id];
    assert.ok(rating, `curse ${c.id} has no rating`);
    assert.equal(rating.team, 'curse');
  }
  for (const [id, r] of [
    ...Object.entries(ROLE_RATINGS),
    ...Object.entries(CURSE_RATINGS),
  ]) {
    assert.ok(Number.isInteger(r.strength), id);
    assert.ok(r.strength >= 1 && r.strength <= 5, id);
    assert.ok(r.category, id);
  }
});

void test('ratings agree with the roster on team and version where the role exists', () => {
  const tables: [Record<string, unknown>, RoleDef[], RoleDef[]][] = [
    [ROLE_RATINGS, HOF_ROLES, HOF_RETIRED_ROLES],
    [CELESTIALS_RATINGS, HMS_ROLES, HMS_RETIRED_ROLES],
  ];
  for (const [table, roster, retired] of tables)
    for (const id of Object.keys(table)) {
      assert.ok(
        roster.some((x) => x.id === id),
        `rated role ${id} is not in its script's roster`,
      );
      assert.ok(
        !retired.some((x) => x.id === id),
        `${id} is retired but rated`,
      );
    }
  for (const [id, r] of [
    ...Object.entries(ROLE_RATINGS),
    ...Object.entries(CELESTIALS_RATINGS),
  ]) {
    const def = role(id);
    assert.ok(def, `rated role ${id} is not in the roster`);
    assert.equal(def.team, GROUP_TEAM[r.group], id);
    assert.equal(!!def.plus, r.plus, `${id} version`);
    assert.equal(
      r.team,
      r.group === 'villager'
        ? 'good'
        : r.group === 'traveler'
          ? 'traveler'
          : 'evil',
      id,
    );
    if (r.group === 'traveler') assert.equal(r.lean, r.category, id);
  }
});

// Every rated Villager carries Good's four subcategories, every Haunt and
// Horror Evil's four, each at most 5 and a minus at least -5; Travelers carry a lean and none.
function assertSubcategories(roster: { id: string; team: string }[]) {
  for (const def of roster) {
    const r = roleRating(def.id);
    assert.ok(r, `${def.id} has no rating`);
    if (def.team === 'traveler') {
      assert.equal(r.ratings, undefined, `${def.id} is a Traveler`);
      assert.ok(r.lean, `${def.id} has no lean`);
      assert.deepEqual(subcategoryRatings(def.id), [], def.id);
      continue;
    }
    const keys =
      def.team === 'townsfolk' ? GOOD_SUBCATEGORIES : EVIL_SUBCATEGORIES;
    assert.ok(r.ratings, `${def.id} has no subcategory ratings`);
    assert.deepEqual(Object.keys(r.ratings).sort(), [...keys].sort(), def.id);
    for (const [key, v] of Object.entries(r.ratings)) {
      assert.ok(Number.isInteger(v) && v >= -5 && v <= 5, `${def.id} ${key}`);
    }
    assert.deepEqual(
      subcategoryRatings(def.id).map((s) => s.key),
      [...keys],
      def.id,
    );
  }
}

void test('every Horrors Villager, Haunt and Horror is rated in its team’s four subcategories', () => {
  assertSubcategories(HOF_ROLES);
  assert.deepEqual(
    GOOD_SUBCATEGORIES.map((k) => SUBCATEGORY_LABELS[k]),
    ['Knowledge', 'Investigation', 'Defense', 'Utility'],
  );
  assert.deepEqual(
    EVIL_SUBCATEGORIES.map((k) => SUBCATEGORY_LABELS[k]),
    ['Killing', 'Disruption', 'Deception', 'Utility'],
  );
  assert.deepEqual(subcategoriesOf('traveler'), []);
  assert.deepEqual(subcategoriesOf('curse'), []);
  assert.deepEqual(subcategoryRatings('fractured'), [], 'a curse has none');
  assert.deepEqual(subcategoryRatings('bodyguard'), [], 'retired: unrated');
});

void test('the Wraith is rated Killing 3 and Deception 4', () => {
  assert.deepEqual(subcategoryRatings('wraith'), [
    { key: 'killing', label: 'Killing', rating: 3 },
    { key: 'disruption', label: 'Disruption', rating: 0 },
    { key: 'deception', label: 'Deception', rating: 4 },
    { key: 'utility', label: 'Utility', rating: 0 },
  ]);
});

// Overall, then the four subcategories in display order; Travelers: overall.
const EXPECTED: Record<string, number[]> = {
  doctor: [4, 0, 0, 4, 0],
  detective: [4, 0, 5, 0, -3],
  watchman: [4, 0, 4, 0, 0],
  judge: [3, 0, 3, 0, 0],
  mortician: [2, 0, 2, 0, 0],
  tracker: [3, 0, 3, 0, 0],
  hoflibrarian: [3, 3, 0, 0, 0],
  teacher: [4, 4, 0, 0, 0],
  carpenter: [2, 2, 0, 0, 0],
  apothecary: [4, 0, 3, 0, 2],
  hunter: [2, 0, 0, 1, 2],
  vigilante: [3, 0, 0, 0, 3],
  bodydouble: [4, 0, 0, 3, 3],
  pastor: [3, 0, 0, 3, 0],
  hofmedium: [5, 0, 2, 1, 4],
  magistrate: [2, 0, 0, 2, 2],
  mayor: [5, 5, 0, 0, 0],
  exorcist: [4, 0, 2, 0, 5],
  executioner: [3],
  jester: [3],
  guardian: [3],
  juror: [3],
  basilisk: [4, 0, 4, 0, 0],
  sphinx: [3, 0, 0, 2, 3],
  banshee: [2, 0, 2, 2, 0],
  succubus: [4, 0, 2, 1, 4],
  hexer: [5, 0, 4, 2, 2],
  monster: [3, 3, 3, 0, 0],
  wraith: [4, 3, 0, 4, 0],
  ghoul: [5, 5, 0, 0, 0],
};

void test('every Horrors role and curse has its own rating', () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(ROLE_RATINGS).map(([id, r]) => [
        id,
        [r.strength, ...subcategoryRatings(id).map((s) => s.rating)],
      ]),
    ),
    EXPECTED,
  );
  const strengths = (table: Record<string, { strength: number }>) =>
    Object.fromEntries(
      Object.entries(table).map(([id, c]) => [id, c.strength]),
    );
  assert.deepEqual(strengths(CURSE_RATINGS), {
    drunk: 4,
    sinful: 3,
    fractured: 3,
    amnesiac: 2,
    vengeful: 1,
  });
  // Divine Celestials rates the same curses for its own table.
  assert.deepEqual(strengths(CELESTIALS_CURSE_RATINGS), {
    drunk: 3,
    sinful: 3,
    amnesiac: 2,
    vengeful: 2,
    fractured: 1,
  });
  assert.equal(curseRating('drunk', 'horrorsPlus')?.strength, 4);
  assert.equal(curseRating('drunk', 'celestialsPlus')?.strength, 3);
  assert.equal(curseRating('toString', 'horrors'), undefined);
  assert.equal(roleRating('doctor')?.category, 'Protection');
  assert.equal(roleRating('succubus')?.category, 'Vote control');
});

void test('the main category is the highest rated one, the first on a tie', () => {
  for (const [id, key] of Object.entries({
    detective: 'investigation',
    teacher: 'knowledge',
    apothecary: 'investigation',
    exorcist: 'utility',
    bodydouble: 'defense',
    magistrate: 'defense',
    banshee: 'disruption',
    monster: 'killing',
    wraith: 'deception',
    sphinx: 'utility',
    drifter: undefined,
    drunk: undefined,
    bodyguard: undefined,
  }))
    assert.equal(mainCategory(id), key, id);
});

void test('a minus lowers its total: a Detective and a Vigilante make no Utility', () => {
  const utility = (roles: string[]) =>
    teamStrength({
      roles,
      curses: [],
      script: 'horrorsPlus',
      players: 9,
    })!.subtotals.good.find((t) => t.key === 'utility')!;
  assert.equal(utility(['detective', 'vigilante']).total, 0);
  assert.deepEqual(utility(['detective', 'vigilante']).ids, [
    'detective',
    'vigilante',
  ]);
  assert.equal(utility(['detective']).total, -3);
});

void test('team strength totals each subcategory and the curses’ minus', () => {
  const r = teamStrength({
    roles: [
      'detective',
      'doctor',
      'judge',
      'apothecary',
      'mortician',
      'teacher',
      'executioner',
      'basilisk',
      'monster',
    ],
    curses: ['fractured'],
    script: 'horrors',
    players: 9,
  })!;
  const totals = (list: { key: string; total: number }[]) =>
    Object.fromEntries(list.map((t) => [t.key, t.total]));
  assert.deepEqual(totals(r.subtotals.good), {
    knowledge: 4,
    investigation: 5 + 3 + 3 + 2,
    defense: 4,
    utility: 2 - 3,
  });
  assert.deepEqual(totals(r.subtotals.evil), {
    killing: 3,
    disruption: 4 + 3,
    deception: 0,
    utility: 0,
  });
  assert.equal(r.subtotals.curses, 3);
  assert.deepEqual(
    r.subtotals.good.map((t) => t.label),
    ['Knowledge', 'Investigation', 'Defense', 'Utility'],
  );
  assert.deepEqual(
    r.subtotals.good.find((t) => t.key === 'investigation')!.ids,
    ['detective', 'judge', 'apothecary', 'mortician'],
  );
  assert.deepEqual(
    r.subtotals.evil.find((t) => t.key === 'deception')!.ids,
    [],
  );
  // The Executioner (a Traveler) adds to no total.
  const without = teamStrength({
    roles: ['detective', 'doctor', 'basilisk', 'monster'],
    curses: ['fractured'],
    script: 'horrors',
    players: 9,
  })!;
  const withTraveler = teamStrength({
    roles: ['detective', 'doctor', 'basilisk', 'monster', 'executioner'],
    curses: ['fractured'],
    script: 'horrors',
    players: 9,
  })!;
  assert.deepEqual(withTraveler.subtotals, without.subtotals);
  // Curses count once each; the minus is their strength sum, uncapped.
  const cursed = teamStrength({
    roles: ['wraith', 'succubus', 'vigilante'],
    curses: ['drunk', 'vengeful', 'drunk', 'sinful'],
    script: 'horrorsPlus',
    players: 9,
  })!;
  assert.equal(cursed.subtotals.curses, 4 + 1 + 3);
  assert.deepEqual(totals(cursed.subtotals.evil), {
    killing: 3,
    disruption: 2,
    deception: 4 + 1,
    utility: 4,
  });
  assert.equal(
    cursed.subtotals.good.find((t) => t.key === 'utility')!.total,
    3,
  );
  // Nothing in play: every total is 0, all eight still listed.
  const empty = teamStrength({
    roles: [],
    curses: [],
    script: 'horrors',
    players: 9,
  })!;
  assert.equal(empty.subtotals.good.length, 4);
  assert.equal(empty.subtotals.evil.length, 4);
  assert.ok(
    [...empty.subtotals.good, ...empty.subtotals.evil].every(
      (t) => t.total === 0 && t.ids.length === 0,
    ),
  );
  assert.equal(empty.subtotals.curses, 0);
});

void test('strengthOf reads a role or a curse for pips', () => {
  assert.deepEqual(
    [strengthOf('ghoul')?.strength, strengthOf('ghoul')?.team],
    [5, 'evil'],
  );
  assert.equal(strengthOf('fractured')?.team, 'curse');
  assert.equal(strengthOf('jester')?.category, 'Neutral');
  assert.equal(strengthOf('astrologist')?.team, 'good');
  assert.equal(strengthOf('mystic'), undefined, 'retired');
  assert.equal(strengthOf('toString'), undefined);
});

const near = (a: number, b: number, label?: string) =>
  assert.ok(Math.abs(a - b) < 1e-9, `${label ?? ''} ${a} is not ${b}`);

void test('a role’s value is its strength times the weight of its subcategories', () => {
  near(roleValue('mayor'), 5 * 0.8);
  near(roleValue('watchman'), 4 * 1.2);
  // Knowledge is worth less than Investigation at the same strength.
  assert.ok(roleValue('mayor') < 5 * GOOD_WEIGHTS.investigation);
  // Several subcategories count by their share of the ratings.
  near(roleValue('apothecary'), (4 * (3 * 1.2 + 2 * 1)) / 5);
  near(roleValue('hofmedium'), (5 * (2 * 1.2 + 1 * 1.2 + 4 * 1)) / 7);
  // A minus has no share: the Detective is Investigation alone.
  near(roleValue('detective'), 4 * 1.2);
  // Evil's weights are all 1.
  near(roleValue('succubus'), 4);
  near(roleValue('wraith'), 4);
  assert.equal(roleValue('executioner'), 0);
  assert.equal(roleValue('bodyguard'), 0);
});

void test('each further role of a kind counts less, never under 60%', () => {
  const same = (n: number) =>
    sumOfKinds(
      Array.from({ length: n }, () => ({ kind: 'investigation', value: 10 })),
    );
  near(same(3), 10 + 9 + 8);
  near(same(7), 10 + 9 + 8 + 7 + 6 + 6 + 6);
  // The most valuable counts in full, whatever the order.
  near(
    sumOfKinds([
      { kind: 'a', value: 2 },
      { kind: 'b', value: 1 },
      { kind: 'a', value: 4 },
    ]),
    4 + 2 * 0.9 + 1,
  );
  // Three of a kind are worth less than three different kinds.
  assert.ok(
    same(3) <
      sumOfKinds([
        { kind: 'knowledge', value: 10 },
        { kind: 'investigation', value: 10 },
        { kind: 'defense', value: 10 },
      ]),
  );
});

void test('a Horrors score is 2.5 times the total over the typical total', () => {
  const input = {
    roles: [
      'detective',
      'doctor',
      'judge',
      'apothecary',
      'mortician',
      'teacher',
      'executioner',
      'basilisk',
      'monster',
    ],
    curses: ['fractured'],
    script: 'horrors',
    players: 9,
  };
  const typical = TYPICAL_TOTALS.horrors[9];
  const good =
    // Investigation: Detective, Lamplighter, Judge, Mortician.
    4 * 1.2 + 4.48 * 0.9 + 3.6 * 0.8 + 2.4 * 0.7 + 4 * 1.2 + 4 * 0.8 - 3;
  const evil = 4 + 3;
  const totals = horrorsTotals(input.roles, input.curses);
  near(totals.good, good);
  near(totals.evil, evil);
  const r = teamStrength(input)!;
  near(r.good.value!, (2.5 * good) / typical.good);
  near(r.evil.value!, (2.5 * evil) / typical.evil);
  assert.deepEqual([r.good.typical, r.evil.typical], [2.5, 2.5]);
  near(r.lean!, r.good.value! - r.evil.value!);
  assert.equal(r.verdict, verdictFor(r.lean!));
  assert.equal(r.outOf, null);
  // The curse takes its strength off Good's total, and nothing off Evil's.
  const clean = teamStrength({ ...input, curses: [] })!;
  near(r.good.curseLoss, (2.5 * 3) / typical.good);
  near(clean.good.value! - r.good.value!, r.good.curseLoss);
  assert.equal(clean.evil.value, r.evil.value);
  // The Executioner, a Traveler, changes neither score.
  const without = teamStrength({
    ...input,
    roles: input.roles.filter((id) => id !== 'executioner'),
  })!;
  assert.equal(without.lean, r.lean);
  assert.equal(r.travelers.value, 3);
  assert.equal(r.travelers.lean, 'Leans Evil');
  const info = r.good.categories.find((c) => c.category === 'Information')!;
  // Strongest Information role 4, +1 for each of the four others, capped at 5.
  assert.equal(info.value, 5);
  assert.equal(info.ids.length, 5);
  assert.deepEqual(r.good.curses, {
    category: 'Curses',
    value: 3,
    total: 3,
    ids: ['fractured'],
  });
  // A size the script is never dealt at has no typical total and no score.
  const small = teamStrength({ ...input, players: 4 })!;
  assert.deepEqual(
    [small.good.value, small.evil.value, small.lean, small.verdict],
    [null, null, null, null],
  );
});

void test('the typical totals are made from the ratings, weights, counts and versions of today', () => {
  assert.equal(
    TYPICAL_INPUTS,
    typicalInputs(),
    `lib/game/hof/typical-totals.ts is out of date. Run: ${TYPICAL_COMMAND}`,
  );
});

void test('random role sets score 2.5 on average for both teams at every size', () => {
  for (const script of TYPICAL_VERSIONS)
    for (const players of typicalPlayers(script)) {
      const typical = TYPICAL_TOTALS[script][players];
      const sample = sampleTotals(script, players, 1500, 7 + players);
      for (const team of ['good', 'evil'] as const) {
        const score = (2.5 * sample[team]) / typical[team];
        assert.ok(
          Math.abs(score - 2.5) <= 0.05,
          `${script} ${players} ${team}: ${score}`,
        );
      }
    }
});

void test('a strength reads with one decimal and a true minus', () => {
  assert.equal(strengthFigure(2.46), '2.5');
  assert.equal(strengthFigure(-1.21), '−1.2');
  assert.equal(strengthFigure(-0.04), '0.0');
  assert.equal(strengthText(2.61, 2.5, null), '2.6, typical 2.5');
  assert.equal(strengthText(3, 2.54, 5), '3.0 of 5, typical 2.5');
  assert.equal(strengthText(null, 2.5, null), 'none yet');
});

void test('Divine Celestials compares averages with its count table and pools', () => {
  // 9 players seat 6 Villagers (1 cursed), 1 Traveler, 1 Haunt and 1 Horror;
  // Standard Villagers 37/11, curse average 2.2, Haunts 10/3, Horrors 4.
  assert.deepEqual(TEAM_COUNTS[9], [6, 1, 1, 1, 1]);
  const d9 = typicalAverages('holyMoonStars', 9)!;
  near(d9.good, 37 / 11 - 2.2 / 6);
  near(d9.evil, (10 / 3 + 4) / 2);
  // Plus, 20 players: 4 Haunts (pool 15/5) and 1 Horror (pool 12/3).
  const d20 = typicalAverages('celestialsPlus', 20)!;
  near(d20.evil, (3 * 4 + 4) / 5);
  assert.equal(typicalAverages('holyMoonStars', 4), null);
});

// [script, players, roles, curses, Good, Evil, lean, verdict]
const CELESTIALS_REFERENCE: [
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
][] = [
  [
    'holyMoonStars',
    7,
    'oracle astronaut halo asterism comet phobos grimreaper',
    'sinful',
    '3.000',
    '4.000',
    '-0.257',
    'Balanced',
  ],
  [
    'holyMoonStars',
    9,
    'insomniac polestar comet astrologist oracle priest loki astrophage grimreaper',
    'drunk',
    '2.833',
    '3.500',
    '0.003',
    'Balanced',
  ],
  [
    'holyMoonStars',
    9,
    'celestial comet halo insomniac astrologist stargazer vayu phobos grimreaper',
    'sinful drunk vengeful',
    '2.333',
    '4.000',
    '-0.997',
    'Favours Evil',
  ],
  [
    'celestialsPlus',
    12,
    'oracle prophet polestar insomniac asterism halo comet gravedigger wukong blackhole necromancer dreameater',
    'fractured sinful',
    '2.875',
    '3.000',
    '0.481',
    'Favours Good',
  ],
  [
    'celestialsPlus',
    12,
    'celestial redtulip aurora starcrossed asterism astrologist astronaut halo isis phobos astrophage dreameater',
    'sinful vengeful drunk amnesiac',
    '2.000',
    '3.667',
    '-1.061',
    'Favours Evil',
  ],
  [
    'celestialsPlus',
    17,
    'quasar insomniac halo priest astrologist amaterasu starcrossed polestar oracle gravedigger loki vayu isis necromancer dyingstar phobos solareclipse',
    'drunk sinful',
    '2.900',
    '3.250',
    '0.062',
    'Balanced',
  ],
  [
    'celestialsPlus',
    17,
    'oracle gravedigger stargazer celestial quasar polestar redtulip aurora asterism priest wukong loki vayu necromancer astrophage phobos grimreaper',
    'vengeful amnesiac sinful drunk',
    '2.200',
    '3.250',
    '-0.638',
    'Favours Evil',
  ],
];

void test('Divine Celestials verdicts follow its own calculation and curse ratings', () => {
  for (const [
    script,
    players,
    roles,
    curses,
    good,
    evil,
    lean,
    verdict,
  ] of CELESTIALS_REFERENCE) {
    const r = teamStrength({
      roles: roles.split(' '),
      curses: curses.split(' '),
      script,
      players,
    })!;
    assert.deepEqual(
      [
        r.good.value!.toFixed(3),
        r.evil.value!.toFixed(3),
        r.lean!.toFixed(3),
        r.verdict,
      ],
      [good, evil, lean, verdict],
      `${script} ${players}`,
    );
    assert.equal(r.outOf, 5);
  }
});

void test('at Divine Celestials a curse on two players counts for each of them', () => {
  const { good } = teamStrength({
    roles: ['celestial', 'halo', 'astronaut'],
    curses: ['sinful', 'sinful'],
    script: 'celestialsPlus',
    players: 20,
  })!;
  assert.equal(good.curses.total, 2 * CELESTIALS_CURSE_RATINGS.sinful.strength);
});

void test('verdict, subcategories, Travelers and unrated roles', () => {
  assert.equal(verdictFor(0.3), 'Balanced');
  assert.equal(verdictFor(-0.3), 'Balanced');
  assert.equal(verdictFor(0.31), 'Favours Good');
  assert.equal(verdictFor(-0.31), 'Favours Evil');
  assert.equal(subcategoryValue([]), 0);
  assert.equal(subcategoryValue([2]), 2);
  assert.equal(subcategoryValue([4, 2]), 5);
  assert.equal(subcategoryValue([5, 5, 5]), 5);

  const evilHeavy = teamStrength({
    roles: ['hoflibrarian', 'teacher', 'vigilante', 'wraith', 'basilisk'],
    curses: [],
    script: 'horrors',
    players: 5,
  })!;
  assert.equal(evilHeavy.verdict, 'Favours Evil');
  // Standard shows no Plus-only subcategory (Support, Deception).
  assert.deepEqual(
    evilHeavy.good.categories.map((c) => c.category),
    ['Information', 'Protection', 'Offense'],
  );
  assert.deepEqual(
    evilHeavy.evil.categories.map((c) => c.category),
    ['Killing', 'Disruption', 'Vote control'],
  );
  assert.equal(
    evilHeavy.good.categories.find((c) => c.category === 'Protection')!.value,
    0,
  );
  assert.equal(evilHeavy.travelers.value, null);
  assert.equal(evilHeavy.travelers.lean, null);

  const mixed = teamStrength({
    roles: ['guardian', 'juror', 'jester', 'bodyguard', ''],
    curses: ['sinful', 'sinful', 'nope'],
    script: 'horrorsPlus',
    players: 9,
  })!;
  assert.equal(mixed.travelers.lean, 'Mixed');
  assert.equal(mixed.good.value, null);
  assert.equal(mixed.lean, null);
  assert.equal(mixed.verdict, null);
  assert.deepEqual(mixed.unrated, ['bodyguard']);
  assert.equal(mixed.good.curses.total, 3, 'a curse counts once');
  assert.equal(
    teamStrength({
      roles: ['executioner', 'jester'],
      curses: [],
      script: 'horrors',
      players: 9,
    })!.travelers.lean,
    'Leans Evil',
  );
});

void test('every Divine Celestials role is rated in both versions', () => {
  const missing = HMS_ROLES.filter((r) => !roleRating(r.id)).map((r) => r.id);
  assert.deepEqual(missing, [], 'Divine Celestials roles without a rating');
  assertSubcategories(HMS_ROLES);
  for (const [id, r] of Object.entries(CELESTIALS_RATINGS)) {
    assert.ok(Number.isInteger(r.strength), id);
    assert.ok(r.strength >= 1 && r.strength <= 5, id);
    assert.ok(r.category, id);
  }
  assert.equal(ratingsFor('holyMoonStars'), CELESTIALS_RATINGS);
  assert.equal(ratingsFor('celestialsPlus'), CELESTIALS_RATINGS);
  assert.equal(ratingsFor('horrorsPlus'), ROLE_RATINGS);
  assert.equal(ratingsFor(undefined), ROLE_RATINGS);
});

void test('both scripts have strength in both versions', () => {
  for (const script of [
    'horrors',
    'horrorsPlus',
    'holyMoonStars',
    'celestialsPlus',
    undefined,
  ])
    assert.equal(hasStrength(script), true, String(script));
});

void test('team strength totals a Divine Celestials role set', () => {
  const r = teamStrength({
    roles: [
      'halo',
      'celestial',
      'astronaut',
      'insomniac',
      'polestar',
      'comet',
      'vayu',
      'blackhole',
      'grimreaper',
    ],
    curses: ['drunk'],
    script: 'holyMoonStars',
    players: 9,
  })!;
  assert.ok(r, 'Divine Celestials has a result');
  // Good: (4 + 5 + 2 + 3 + 2 + 4) / 6 − 3 / 6.
  assert.ok(Math.abs(r.good.value! - (20 - 3) / 6) < 1e-9);
  assert.equal(r.evil.value, 3.5);
  assert.ok(r.good.typical !== null && r.evil.typical !== null);
  assert.ok(r.verdict);
  assert.deepEqual(r.unrated, []);
  const totals = (list: { key: string; total: number }[]) =>
    Object.fromEntries(list.map((t) => [t.key, t.total]));
  assert.deepEqual(totals(r.subtotals.good), {
    knowledge: 2,
    investigation: 4 + 3 + 3,
    defense: 5 + 2,
    utility: 1 + 2 - 2,
  });
  assert.deepEqual(totals(r.subtotals.evil), {
    killing: 4,
    disruption: 0,
    deception: 3 + 2,
    utility: 0,
  });
  assert.equal(r.subtotals.curses, 3);
  // Vayu alone; Plus-only categories stay out of a Standard table's bars.
  assert.equal(r.travelers.value, 3);
  assert.deepEqual(
    r.good.categories.map((c) => c.category),
    ['Information', 'Protection'],
  );
  // Each script rates only its own roles.
  const crossed = teamStrength({
    roles: ['halo', 'detective'],
    curses: [],
    script: 'celestialsPlus',
    players: 9,
  })!;
  assert.deepEqual(crossed.unrated, ['detective']);
  const back = teamStrength({
    roles: ['detective', 'halo'],
    curses: [],
    script: 'horrors',
    players: 9,
  })!;
  assert.deepEqual(back.unrated, ['halo']);
});
