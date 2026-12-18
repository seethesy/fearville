// Role and team strength for both scripts (lib/game/hof/strength.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELESTIALS_RATINGS,
  CURSE_RATINGS,
  EVIL_SUBCATEGORIES,
  GOOD_SUBCATEGORIES,
  ROLE_RATINGS,
  SUBCATEGORY_LABELS,
  hasStrength,
  ratingsFor,
  roleRating,
  strengthOf,
  subcategoriesOf,
  subcategoryRatings,
  subcategoryValue,
  teamStrength,
  typicalStrength,
  verdictFor,
} from '../lib/game/hof/strength.ts';
import {
  CURSES,
  DC_COUNTS,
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
// Horror Evil's four, each 0–5; Travelers carry a lean and none.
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
      assert.ok(Number.isInteger(v) && v >= 0 && v <= 5, `${def.id} ${key}`);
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

void test('overall strengths and categories stay as rated', () => {
  const overall = Object.fromEntries(
    Object.entries(ROLE_RATINGS).map(([id, r]) => [id, r.strength]),
  );
  assert.deepEqual(overall, {
    doctor: 4,
    detective: 4,
    watchman: 4,
    judge: 4,
    mortician: 3,
    tracker: 3,
    hoflibrarian: 2,
    teacher: 2,
    carpenter: 2,
    apothecary: 2,
    hunter: 2,
    vigilante: 4,
    bodydouble: 4,
    pastor: 3,
    hofmedium: 3,
    magistrate: 3,
    mayor: 2,
    exorcist: 2,
    executioner: 3,
    drifter: 1,
    guardian: 3,
    juror: 3,
    basilisk: 4,
    sphinx: 3,
    banshee: 2,
    succubus: 4,
    hexer: 3,
    monster: 3,
    wraith: 4,
    ghoul: 5,
  });
  assert.equal(roleRating('doctor')?.category, 'Protection');
  assert.equal(roleRating('succubus')?.category, 'Vote control');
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
    knowledge: 2,
    investigation: 4 + 4 + 2 + 3,
    defense: 4,
    utility: 1,
  });
  assert.deepEqual(totals(r.subtotals.evil), {
    killing: 3,
    disruption: 4 + 2,
    deception: 0,
    utility: 0,
  });
  assert.equal(r.subtotals.curses, 1);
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
  assert.equal(cursed.subtotals.curses, 3 + 2 + 3);
  assert.deepEqual(totals(cursed.subtotals.evil), {
    killing: 3,
    disruption: 2,
    deception: 4,
    utility: 4,
  });
  assert.equal(
    cursed.subtotals.good.find((t) => t.key === 'utility')!.total,
    4,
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
  assert.equal(strengthOf('drifter')?.category, 'Neutral');
  assert.equal(strengthOf('astrologist')?.team, 'good');
  assert.equal(strengthOf('mystic'), undefined, 'retired');
  assert.equal(strengthOf('toString'), undefined);
});

void test('the 9-player Standard Detective set with Fractured is Balanced at +0.21', () => {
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
  assert.equal(r.good.value!.toFixed(2), '3.00');
  assert.equal(r.good.typical!.toFixed(2), '2.54');
  assert.equal(r.evil.value!.toFixed(2), '3.50');
  assert.equal(r.evil.typical!.toFixed(2), '3.25');
  assert.equal(r.lean!.toFixed(2), '0.21');
  assert.equal(r.verdict, 'Balanced');
  assert.equal(r.travelers.value, 3);
  assert.equal(r.travelers.lean, 'Leans Evil');
  const info = r.good.categories.find((c) => c.category === 'Information')!;
  // Strongest Information role 4, +1 for each of the four others, capped at 5.
  assert.equal(info.value, 5);
  assert.equal(info.ids.length, 5);
  assert.deepEqual(r.good.curses, {
    category: 'Curses',
    value: 1,
    total: 1,
    ids: ['fractured'],
  });
});

void test('a curse lowers Good by its strength over the Villagers in play', () => {
  const base = {
    roles: ['detective', 'doctor', 'judge', 'teacher', 'basilisk', 'monster'],
    script: 'horrors',
    players: 6,
  };
  const clean = teamStrength({ ...base, curses: [] })!;
  const cursed = teamStrength({ ...base, curses: ['drunk', 'vengeful'] })!;
  assert.equal(clean.good.value, 3.5);
  assert.equal(cursed.good.value, 3.5 - 5 / 4);
  assert.equal(cursed.good.curseLoss, 5 / 4);
  assert.equal(cursed.good.curses.total, 5);
  assert.deepEqual(cursed.good.curses.ids, ['drunk', 'vengeful']);
  assert.equal(cursed.evil.value, clean.evil.value);
  // Many curses: the bar caps at 5, the total does not.
  const heavy = teamStrength({
    ...base,
    curses: ['drunk', 'sinful', 'amnesiac'],
  })!;
  assert.equal(heavy.good.curses.value, 5);
  assert.equal(heavy.good.curses.total, 8);
});

void test('typical values follow the count table and the version pool', () => {
  // Standard Villager pool 32/11, curse average 2.2, 9 players: 6 Villagers, 1 curse.
  const s9 = typicalStrength('horrors', 9)!;
  assert.ok(Math.abs(s9.good - (32 / 11 - 2.2 / 6)) < 1e-9);
  assert.equal(s9.evil, (3 + 3.5) / 2);
  // Plus adds Plus-only roles to every pool; 11 players seat 2 Haunts.
  const p11 = typicalStrength('horrorsPlus', 11)!;
  assert.ok(Math.abs(p11.evil - ((16 / 5) * 2 + 4) / 3) < 1e-9);
  assert.equal(typicalStrength('horrors', 4), null);
  // Divine Celestials reads its own count table and pools: 9 players seat
  // 7 Villagers (1 cursed), 1 Haunt and 1 Horror; Standard Villagers 34/12.
  assert.deepEqual(DC_COUNTS[9], [7, 1, 1, 1]);
  const d9 = typicalStrength('holyMoonStars', 9)!;
  assert.ok(Math.abs(d9.good - (34 / 12 - 2.2 / 7)) < 1e-9);
  assert.equal(d9.evil, (3 + 3.5) / 2);
  // Plus, 20 players: 5 Haunts (pool 19/7) and 1 Horror (pool 17/5).
  const d20 = typicalStrength('celestialsPlus', 20)!;
  assert.ok(Math.abs(d20.evil - ((19 / 7) * 5 + 17 / 5) / 6) < 1e-9);
  assert.equal(typicalStrength('holyMoonStars', 4), null);
});

// Cross-check against the refinement's reference maths (check.js) on a few
// draft presets: [script, players, roles, curses, Good, Evil, lean].
const REFERENCE: [
  string,
  number,
  string[],
  string[],
  string,
  string,
  string,
][] = [
  [
    'horrors',
    8,
    [
      'detective',
      'watchman',
      'hoflibrarian',
      'teacher',
      'carpenter',
      'drifter',
      'sphinx',
      'monster',
    ],
    ['amnesiac'],
    '2.40',
    '3.00',
    '0.18',
  ],
  [
    'horrors',
    10,
    [
      'detective',
      'doctor',
      'judge',
      'apothecary',
      'mortician',
      'teacher',
      'watchman',
      'executioner',
      'basilisk',
      'monster',
    ],
    ['vengeful', 'sinful'],
    '2.57',
    '3.50',
    '0.04',
  ],
  [
    'horrorsPlus',
    8,
    [
      'doctor',
      'bodydouble',
      'pastor',
      'watchman',
      'teacher',
      'guardian',
      'basilisk',
      'ghoul',
    ],
    ['fractured'],
    '3.20',
    '4.50',
    '-0.20',
  ],
  [
    'horrorsPlus',
    12,
    [
      'detective',
      'exorcist',
      'apothecary',
      'tracker',
      'hofmedium',
      'carpenter',
      'watchman',
      'mortician',
      'executioner',
      'hexer',
      'succubus',
      'wraith',
    ],
    ['drunk', 'fractured'],
    '2.38',
    '3.67',
    '-0.22',
  ],
];

void test('matches the reference maths on draft presets', () => {
  for (const [script, players, roles, curses, good, evil, lean] of REFERENCE) {
    const r = teamStrength({ roles, curses, script, players })!;
    const name = `${script} ${players}`;
    assert.equal(r.good.value!.toFixed(2), good, name);
    assert.equal(r.evil.value!.toFixed(2), evil, name);
    assert.equal(r.lean!.toFixed(2), lean, name);
    assert.equal(r.verdict, 'Balanced', name);
    assert.deepEqual(r.unrated, [], name);
  }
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
    roles: ['hoflibrarian', 'teacher', 'hunter', 'wraith', 'basilisk'],
    curses: [],
    script: 'horrors',
    players: 5,
  })!;
  assert.equal(evilHeavy.verdict, 'Favours Evil');
  // Standard shows no Plus-only subcategory (Support, Vote control).
  assert.deepEqual(
    evilHeavy.good.categories.map((c) => c.category),
    ['Information', 'Protection', 'Offense'],
  );
  assert.deepEqual(
    evilHeavy.evil.categories.map((c) => c.category),
    ['Killing', 'Disruption', 'Deception'],
  );
  assert.equal(
    evilHeavy.good.categories.find((c) => c.category === 'Protection')!.value,
    0,
  );
  assert.equal(evilHeavy.travelers.value, null);
  assert.equal(evilHeavy.travelers.lean, null);

  const mixed = teamStrength({
    roles: ['guardian', 'juror', 'drifter', 'bodyguard', ''],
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
      roles: ['executioner', 'drifter'],
      curses: [],
      script: 'horrors',
      players: 9,
    })!.travelers.lean,
    'Leans Evil',
  );
});

void test('every Divine Celestials Villager, Haunt and Horror is rated in both versions', () => {
  const missing = HMS_ROLES.filter((r) => !roleRating(r.id)).map((r) => r.id);
  assert.deepEqual(missing, [], 'Divine Celestials roles without a rating');
  assertSubcategories(HMS_ROLES);
  assert.ok(!HMS_ROLES.some((r) => r.team === 'traveler'), 'no Travelers');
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
      'eclipse',
      'astronaut',
      'insomniac',
      'quasar',
      'polestar',
      'comet',
      'sunspot',
      'grimreaper',
    ],
    curses: ['drunk'],
    script: 'holyMoonStars',
    players: 9,
  })!;
  assert.ok(r, 'Divine Celestials has a result');
  // Good: (4 + 4 + 2 + 3 + 3 + 2 + 3) / 7 − 3 / 7.
  assert.ok(Math.abs(r.good.value! - (21 - 3) / 7) < 1e-9);
  assert.equal(r.evil.value, 3.5);
  assert.ok(r.good.typical !== null && r.evil.typical !== null);
  assert.ok(r.verdict);
  assert.deepEqual(r.unrated, []);
  const totals = (list: { key: string; total: number }[]) =>
    Object.fromEntries(list.map((t) => [t.key, t.total]));
  assert.deepEqual(totals(r.subtotals.good), {
    knowledge: 2,
    investigation: 4 + 3 + 3 + 2,
    defense: 4 + 2,
    utility: 1 + 2,
  });
  assert.deepEqual(totals(r.subtotals.evil), {
    killing: 4,
    disruption: 3,
    deception: 2,
    utility: 0,
  });
  assert.equal(r.subtotals.curses, 3);
  // No Travelers; Plus-only categories stay out of a Standard table's bars.
  assert.equal(r.travelers.value, null);
  assert.deepEqual(
    r.good.categories.map((c) => c.category),
    ['Information', 'Protection', 'Support'],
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
