// FEAR-63: Horrors of Fearville role and team strength (lib/game/hof/strength.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURSE_RATINGS,
  ROLE_RATINGS,
  hasStrength,
  roleRating,
  strengthOf,
  subcategoryValue,
  teamStrength,
  typicalStrength,
  verdictFor,
} from '../lib/game/hof/strength.ts';
import {
  CURSES,
  HOF_ROLES,
  HOF_RETIRED_ROLES,
  role,
} from '../lib/game/types.ts';

const GROUP_TEAM = {
  villager: 'townsfolk',
  traveler: 'traveler',
  haunt: 'minion',
  horror: 'demon',
} as const;

void test('AC1: every Horrors role and curse has a strength and a category', () => {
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
  for (const [id, r] of Object.entries(ROLE_RATINGS)) {
    const def = role(id);
    assert.ok(def, `rated role ${id} is not in the roster`);
    assert.ok(
      !HOF_RETIRED_ROLES.some((x) => x.id === id),
      `${id} is retired but rated`,
    );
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

void test('strengthOf reads a role or a curse for pips', () => {
  assert.deepEqual(
    [strengthOf('ghoul')?.strength, strengthOf('ghoul')?.team],
    [5, 'evil'],
  );
  assert.equal(strengthOf('fractured')?.team, 'curse');
  assert.equal(strengthOf('drifter')?.category, 'Neutral');
  assert.equal(strengthOf('astrologist'), undefined);
  assert.equal(strengthOf('toString'), undefined);
});

void test('AC4: the 9-player Standard Detective set with Fractured is Balanced at +0.21', () => {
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

void test('AC3: a curse lowers Good by its strength over the Villagers in play', () => {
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
  assert.equal(typicalStrength('holyMoonStars', 9), null);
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

void test('AC6: Holy Moon and Stars has no strength', () => {
  assert.equal(hasStrength('holyMoonStars'), false);
  assert.equal(hasStrength('horrors'), true);
  assert.equal(hasStrength(undefined), true);
  assert.equal(
    teamStrength({
      roles: ['astrologist', 'grimreaper'],
      curses: [],
      script: 'holyMoonStars',
      players: 9,
    }),
    null,
  );
});
