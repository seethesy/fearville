// Role and team strength, for the Storyteller only. Every role of both
// scripts (Horrors of Fearville and Divine Celestials, Standard and Plus) and
// every curse carries a strength from 1 to 5 (its overall power) and a
// category. Ratings are team-relative: 3 is a typical role for its team.
//
// Every Villager also carries a rating up to 5 in each of Good's four
// subcategories (Knowledge, Investigation, Defense, Utility), and every Haunt
// and Horror one in each of Evil's (Killing, Disruption, Deception, Utility).
// 0 means none of it; below 0, the role costs its team some.
// Travelers have a lean instead. Curses have only a strength: they count
// under Good as a minus.
//
// This module is static role metadata and pure maths. It never reads a game:
// callers pass the role ids and curse ids in play, the script and the player
// count, and render the result. Strength, categories, subcategory ratings and
// totals, and the verdict are Storyteller-only: never put them in a player's
// view, a push payload or a log (tests/hidden-info-leak.test.ts).
//
// Tune the ratings here after playtests; the presets check
// themselves against these numbers. A Horrors score is measured against the
// typical totals of ./typical-totals.ts, which are generated from the ratings,
// the weights below and the count table: make that file again after a change
// (node --experimental-strip-types scripts/generate-typical-totals.mjs).
import { type Curse } from '../types/roles.ts';
import {
  DC_COUNTS,
  isCelestialsScript,
  isHorrorsScript,
  isPlusScript,
} from '../types/setup.ts';
import { TYPICAL_TOTALS } from './typical-totals.ts';

/** Strength on the 1–5 scale. */
export type Strength = 1 | 2 | 3 | 4 | 5;
/**
 * A subcategory rating: 1–5, 0 (the role does none of it), or a minus (the
 * role costs its own team that much).
 */
export type SubcategoryRating = Strength | 0 | -1 | -2 | -3 | -4 | -5;
/**
 * Team colour key: Villagers green, Travelers amber, Haunts and Horrors red,
 * curses purple (`.strength-pips[data-team]` in app/globals.css).
 */
export type StrengthTeam = 'good' | 'traveler' | 'evil' | 'curse';
/** Which side a Traveler's personal win condition helps. */
export type TravelerLean = 'Leans Good' | 'Leans Evil' | 'Neutral';
/** The roster group a rated role belongs to. */
export type RatedGroup = 'villager' | 'traveler' | 'haunt' | 'horror';

/**
 * Good's subcategories, in display order. Knowledge is what a role learns at
 * the start; Investigation is what it learns again and again.
 */
export const GOOD_SUBCATEGORIES = [
  'knowledge',
  'investigation',
  'defense',
  'utility',
] as const;
/** Evil's subcategories, in display order. */
export const EVIL_SUBCATEGORIES = [
  'killing',
  'disruption',
  'deception',
  'utility',
] as const;
export type GoodSubcategory = (typeof GOOD_SUBCATEGORIES)[number];
export type EvilSubcategory = (typeof EVIL_SUBCATEGORIES)[number];
export type Subcategory = GoodSubcategory | EvilSubcategory;
/** The word shown for each subcategory, the same for every script. */
export const SUBCATEGORY_LABELS: Readonly<Record<Subcategory, string>> = {
  knowledge: 'Knowledge',
  investigation: 'Investigation',
  defense: 'Defense',
  killing: 'Killing',
  disruption: 'Disruption',
  deception: 'Deception',
  utility: 'Utility',
};
/** A Villager's ratings in Good's four subcategories. */
export type GoodRatings = Readonly<Record<GoodSubcategory, SubcategoryRating>>;
/** A Haunt's or Horror's ratings in Evil's four subcategories. */
export type EvilRatings = Readonly<Record<EvilSubcategory, SubcategoryRating>>;

export type RoleRating = {
  /** Overall strength, 1–5. */
  strength: Strength;
  /**
   * The role's main category for the category bars (Information, Killing…);
   * a Traveler's lean.
   */
  category: string;
  team: Exclude<StrengthTeam, 'curse'>;
  group: RatedGroup;
  /** Only in the Plus version of its script. */
  plus: boolean;
  /** Travelers only. */
  lean?: TravelerLean;
  /**
   * Villagers: Good's four subcategories. Haunts and Horrors: Evil's four.
   * Travelers have none. Read them in order with `subcategoryRatings`.
   */
  ratings?: GoodRatings | EvilRatings;
};
export type CurseRating = {
  strength: Strength;
  category: 'Curse';
  team: 'curse';
};

/** Four ratings in the team's subcategory order. */
type Four = readonly [
  SubcategoryRating,
  SubcategoryRating,
  SubcategoryRating,
  SubcategoryRating,
];
const keyed = <K extends Subcategory>(keys: readonly K[], values: Four) =>
  Object.fromEntries(keys.map((k, i) => [k, values[i]])) as Readonly<
    Record<K, SubcategoryRating>
  >;

/** [Knowledge, Investigation, Defense, Utility] */
const villager = (
  strength: Strength,
  category: string,
  ratings: Four,
  plus = false,
): RoleRating => ({
  strength,
  category,
  team: 'good',
  group: 'villager',
  plus,
  ratings: keyed(GOOD_SUBCATEGORIES, ratings),
});
const traveler = (
  strength: Strength,
  lean: TravelerLean,
  plus = false,
): RoleRating => ({
  strength,
  category: lean,
  lean,
  team: 'traveler',
  group: 'traveler',
  plus,
});
/** [Killing, Disruption, Deception, Utility] */
const evilRole =
  (group: 'haunt' | 'horror') =>
  (
    strength: Strength,
    category: string,
    ratings: Four,
    plus = false,
  ): RoleRating => ({
    strength,
    category,
    team: 'evil',
    group,
    plus,
    ratings: keyed(EVIL_SUBCATEGORIES, ratings),
  });
const haunt = evilRole('haunt');
const horror = evilRole('horror');

/**
 * Every Horrors of Fearville role, keyed by role id (`hoflibrarian`,
 * `hofmedium`; the Nightstalker is `sphinx`). `plus` marks Plus-only roles. The
 * version pools behind the typical values come from this table, so a role's
 * rating and version must be listed here before it counts.
 *
 * Villagers rate [Knowledge, Investigation, Defense, Utility]; Haunts and
 * Horrors rate [Killing, Disruption, Deception, Utility].
 */
export const ROLE_RATINGS: Readonly<Record<string, RoleRating>> = {
  // Villagers, Standard
  doctor: villager(4, 'Protection', [0, 0, 4, 0]),
  detective: villager(4, 'Information', [0, 5, 0, -3]),
  watchman: villager(4, 'Information', [0, 4, 0, 0]),
  judge: villager(3, 'Information', [0, 3, 0, 0]),
  mortician: villager(2, 'Information', [0, 2, 0, 0]),
  hoflibrarian: villager(3, 'Information', [3, 0, 0, 0]),
  teacher: villager(4, 'Information', [4, 0, 0, 0]),
  carpenter: villager(2, 'Information', [2, 0, 0, 0]),
  apothecary: villager(4, 'Information', [0, 3, 0, 2]),
  vigilante: villager(3, 'Offense', [0, 0, 0, 3]),
  pastor: villager(3, 'Protection', [0, 0, 3, 0]),
  // Villagers, Plus only
  hunter: villager(2, 'Offense', [0, 0, 1, 2], true),
  tracker: villager(3, 'Information', [0, 3, 0, 0], true),
  bodydouble: villager(4, 'Protection', [0, 0, 3, 3], true),
  hofmedium: villager(5, 'Support', [0, 2, 1, 4], true),
  magistrate: villager(2, 'Support', [0, 0, 2, 2], true),
  mayor: villager(5, 'Information', [5, 0, 0, 0], true),
  exorcist: villager(4, 'Support', [0, 2, 0, 5], true),
  // Travelers: a lean, no subcategory ratings
  executioner: traveler(3, 'Leans Evil'),
  jester: traveler(3, 'Neutral'),
  guardian: traveler(3, 'Leans Good', true),
  juror: traveler(3, 'Leans Evil', true),
  // Haunts
  basilisk: haunt(4, 'Disruption', [0, 4, 0, 0]),
  banshee: haunt(2, 'Disruption', [0, 2, 2, 0]),
  succubus: haunt(4, 'Vote control', [0, 2, 1, 4]),
  sphinx: haunt(3, 'Deception', [0, 0, 2, 3], true),
  hexer: haunt(5, 'Disruption', [0, 4, 2, 2], true),
  // Horrors
  monster: horror(3, 'Killing', [3, 3, 0, 0]),
  wraith: horror(4, 'Killing', [3, 0, 4, 0]),
  ghoul: horror(5, 'Killing', [5, 0, 0, 0], true),
};

/**
 * Every Divine Celestials role (script ids `holyMoonStars` and
 * `celestialsPlus`), keyed by role id (the Plus Constellation is `asterism`).
 * Same scale, subcategories and order as `ROLE_RATINGS`.
 */
export const CELESTIALS_RATINGS: Readonly<Record<string, RoleRating>> = {
  // Villagers, Standard
  astrologist: villager(2, 'Information', [0, 2, 0, 0]),
  astronaut: villager(2, 'Information', [2, 0, 0, 0]),
  stargazer: villager(3, 'Information', [0, 3, 0, 0]),
  insomniac: villager(3, 'Information', [0, 3, 0, 0]),
  medium: villager(2, 'Support', [0, 0, 0, 2]),
  quasar: villager(3, 'Information', [0, 3, 0, 0]),
  oracle: villager(3, 'Information', [0, 3, 0, 0]),
  halo: villager(4, 'Information', [0, 4, 0, 0]),
  comet: villager(3, 'Information', [0, 2, 0, 2]),
  guardianangel: villager(3, 'Protection', [1, 0, 3, 0]),
  eclipse: villager(4, 'Protection', [0, 0, 4, 0]),
  polestar: villager(2, 'Protection', [0, 0, 2, 1]),
  // Villagers, Plus only
  prophet: villager(3, 'Information', [4, 0, 0, 0], true),
  gravedigger: villager(3, 'Support', [0, 0, 0, 3], true),
  priest: villager(3, 'Protection', [0, 0, 3, 1], true),
  celestial: villager(3, 'Protection', [0, 0, 3, 0], true),
  starcrossed: villager(5, 'Protection', [2, 0, 4, 2], true),
  asterism: villager(3, 'Information', [3, 0, 0, 0], true),
  nova: villager(2, 'Protection', [0, 0, 2, 0], true),
  amaterasu: villager(3, 'Protection', [0, 0, 3, 0], true),
  redtulip: villager(2, 'Support', [0, 0, 1, 2], true),
  aurora: villager(2, 'Information', [0, 2, 0, 0], true),
  // Travelers: a lean, no subcategory ratings
  loki: traveler(3, 'Neutral'),
  vayu: traveler(3, 'Neutral'),
  isis: traveler(4, 'Neutral', true),
  wukong: traveler(5, 'Neutral', true),
  // Haunts
  sunspot: haunt(3, 'Disruption', [0, 3, 0, 0]),
  blackhole: haunt(3, 'Deception', [0, 0, 3, 0]),
  phobos: haunt(4, 'Disruption', [0, 4, 0, 0]),
  illomen: haunt(3, 'Disruption', [0, 3, 0, 1]),
  astrophage: haunt(3, 'Vote control', [0, 1, 0, 3]),
  necromancer: haunt(3, 'Disruption', [0, 0, 0, 3], true),
  dyingstar: haunt(3, 'Killing', [3, 1, 0, 0], true),
  nightmare: haunt(2, 'Disruption', [0, 2, 0, 2], true),
  redgiant: haunt(2, 'Disruption', [0, 2, 0, 0], true),
  // Horrors
  solareclipse: horror(4, 'Killing', [4, 2, 1, 0]),
  grimreaper: horror(4, 'Killing', [4, 0, 2, 0]),
  miasma: horror(3, 'Killing', [3, 2, 1, 0]),
  werewolf: horror(3, 'Killing', [4, 0, 1, 0], true),
  dreameater: horror(3, 'Killing', [3, 1, 0, 0], true),
  supernova: horror(4, 'Killing', [4, 0, 0, 0], true),
};

/** The rating table of a script's family. An unset script is Horrors. */
export const ratingsFor = (
  script?: string,
): Readonly<Record<string, RoleRating>> =>
  isCelestialsScript(script) ? CELESTIALS_RATINGS : ROLE_RATINGS;

const curse = (strength: Strength): CurseRating => ({
  strength,
  category: 'Curse',
  team: 'curse',
});
/**
 * Every curse, in Horrors of Fearville. A curse weakens Good: it is a Curses
 * subcategory of Good.
 */
export const CURSE_RATINGS: Readonly<Record<Curse, CurseRating>> = {
  drunk: curse(4),
  sinful: curse(3),
  fractured: curse(3),
  amnesiac: curse(2),
  vengeful: curse(1),
};
/** Every curse, in Divine Celestials. */
export const CELESTIALS_CURSE_RATINGS: Readonly<Record<Curse, CurseRating>> = {
  drunk: curse(3),
  sinful: curse(3),
  amnesiac: curse(2),
  vengeful: curse(2),
  fractured: curse(1),
};
/** The curse ratings of a script's family. An unset script is Horrors. */
export const curseRatingsFor = (
  script?: string,
): Readonly<Record<Curse, CurseRating>> =>
  isCelestialsScript(script) ? CELESTIALS_CURSE_RATINGS : CURSE_RATINGS;

/** Category order in the category bars (each role's single `category`). */
export const GOOD_CATEGORIES = [
  'Information',
  'Protection',
  'Offense',
  'Support',
] as const;
export const EVIL_CATEGORIES = [
  'Killing',
  'Disruption',
  'Deception',
  'Vote control',
] as const;
/** Within this distance of zero, the lean reads "Balanced". */
export const BALANCE_MARGIN = 0.3;

/** A role's rating in either script (role ids are unique across scripts). */
export const roleRating = (id: string): RoleRating | undefined =>
  Object.hasOwn(ROLE_RATINGS, id)
    ? ROLE_RATINGS[id]
    : Object.hasOwn(CELESTIALS_RATINGS, id)
      ? CELESTIALS_RATINGS[id]
      : undefined;
/** A role's rating in a script's own table; undefined for another script's role. */
const ratingIn = (script: string | undefined, id: string) => {
  const table = ratingsFor(script);
  return Object.hasOwn(table, id) ? table[id] : undefined;
};
/** A curse's rating in a script. */
export const curseRating = (
  id: string,
  script?: string,
): CurseRating | undefined => {
  const table = curseRatingsFor(script);
  return Object.hasOwn(table, id) ? table[id as Curse] : undefined;
};
/**
 * A role's or a curse's rating, for pips on a card: `{ strength, category,
 * team }`. Role ids and curse ids overlap only in the retired `drunk` Fool,
 * which has no rating, so a `drunk` lookup is the curse.
 */
export const strengthOf = (
  id: string,
  script?: string,
): RoleRating | CurseRating | undefined =>
  roleRating(id) ?? curseRating(id, script);

/** The subcategory keys of a team, in order: none for Travelers and curses. */
export const subcategoriesOf = (team: StrengthTeam): readonly Subcategory[] =>
  team === 'good'
    ? GOOD_SUBCATEGORIES
    : team === 'evil'
      ? EVIL_SUBCATEGORIES
      : [];
export type RatedSubcategory = {
  key: Subcategory;
  /** `SUBCATEGORY_LABELS[key]`. */
  label: string;
  rating: SubcategoryRating;
};
/**
 * A role's four subcategory ratings in display order, with their labels,
 * for a role card. Empty for a Traveler, a curse or an unrated id.
 */
export function subcategoryRatings(id: string): RatedSubcategory[] {
  const r = roleRating(id);
  const ratings = r?.ratings as
    | Partial<Record<Subcategory, SubcategoryRating>>
    | undefined;
  if (!r || !ratings) return [];
  return subcategoriesOf(r.team).map((key) => ({
    key,
    label: SUBCATEGORY_LABELS[key],
    rating: ratings[key] ?? 0,
  }));
}

/**
 * A role's main category: its highest rated subcategory, the first in
 * display order on a tie. Undefined for a Traveler, a curse or an unrated id.
 */
export function mainCategory(id: string): Subcategory | undefined {
  let main: RatedSubcategory | undefined;
  for (const s of subcategoryRatings(id))
    if (s.rating > (main?.rating ?? 0)) main = s;
  return main?.key;
}

/** Ratings exist for every version of both scripts. */
export const hasStrength = (script?: string) =>
  isHorrorsScript(script) || isCelestialsScript(script);

const average = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

/**
 * What a point in each subcategory is worth in a Horrors score. What a role
 * learns once, at the start, is worth less than what it learns or prevents
 * again and again.
 */
export const GOOD_WEIGHTS: Readonly<Record<GoodSubcategory, number>> = {
  knowledge: 0.8,
  investigation: 1.2,
  defense: 1.2,
  utility: 1,
};
export const EVIL_WEIGHTS: Readonly<Record<EvilSubcategory, number>> = {
  killing: 1,
  disruption: 1,
  deception: 1,
  utility: 1,
};
/** Each further role of a kind counts this much less than the one before. */
export const KIND_STEP = 0.1;
/** The least a further role of a kind counts. */
export const KIND_FLOOR = 0.6;
/** The score of a typical team, whatever the version and the table size. */
export const TYPICAL_SCORE = 2.5;

/**
 * What a role brings its team in a Horrors score: its overall strength times
 * the average weight of its subcategories, each by its share of the ratings
 * above 0. 0 for a Traveler or an unrated id.
 */
export function roleValue(id: string): number {
  const rating = roleRating(id);
  if (!rating) return 0;
  const weights: Partial<Record<Subcategory, number>> =
    rating.team === 'good' ? GOOD_WEIGHTS : EVIL_WEIGHTS;
  const rated = subcategoryRatings(id).filter((s) => s.rating > 0);
  const points = rated.reduce((a, s) => a + s.rating, 0);
  const weighed = rated.reduce((a, s) => a + s.rating * weights[s.key]!, 0);
  return points ? (rating.strength * weighed) / points : 0;
}

/**
 * The sum of the values of a team's roles. Roles of a kind (the same main
 * category) share the work: the most valuable one counts in full, each further
 * one `KIND_STEP` less, never under `KIND_FLOOR`.
 */
export function sumOfKinds(
  roles: { kind: string | undefined; value: number }[],
): number {
  const seen = new Map<string | undefined, number>();
  let sum = 0;
  for (const { kind, value } of roles.toSorted((a, b) => b.value - a.value)) {
    const before = seen.get(kind) ?? 0;
    seen.set(kind, before + 1);
    sum += value * Math.max(KIND_FLOOR, 1 - KIND_STEP * before);
  }
  return sum;
}

/** Both teams' totals in one number each, before or after comparing. */
export type TeamTotals = { good: number; evil: number };
/** The totals of a Horrors role set. Good's loses the strength of each curse. */
export function horrorsTotals(
  roles: readonly string[],
  curses: readonly string[],
): TeamTotals {
  const total = (team: StrengthTeam) =>
    sumOfKinds(
      roles
        .filter((id) => roleRating(id)?.team === team)
        .map((id) => ({ kind: mainCategory(id), value: roleValue(id) })),
    );
  const loss = curses.reduce(
    (a, id) => a + (curseRating(id)?.strength ?? 0),
    0,
  );
  return { good: total('good') - loss, evil: total('evil') };
}

/** Rated roles available in a Divine Celestials version: all of them in Plus. */
const pool = (script: string | undefined, group: RatedGroup) =>
  Object.values(CELESTIALS_RATINGS)
    .filter((r) => r.group === group && (isPlusScript(script) || !r.plus))
    .map((r) => r.strength);
/**
 * Each Divine Celestials team's typical average for a version and player
 * count, from the count table. Null outside the table.
 *
 * typical Good = avg(Villager pool) − avg(curse strength) × curses ÷ Villagers
 * typical Evil = (avg(Haunt pool) × Haunts + avg(Horror pool) × Horrors) ÷ (Haunts + Horrors)
 */
export function typicalAverages(
  script: string | undefined,
  players: number,
): TeamTotals | null {
  const counts = DC_COUNTS[players];
  if (!counts) return null;
  const [villagers, cursed, haunts, horrors] = counts;
  const curseAverage = average(
    Object.values(CELESTIALS_CURSE_RATINGS).map((c) => c.strength),
  );
  return {
    good:
      average(pool(script, 'villager')) -
      (villagers ? (curseAverage * cursed) / villagers : 0),
    evil:
      (average(pool(script, 'haunt')) * haunts +
        average(pool(script, 'horror')) * horrors) /
      (haunts + horrors),
  };
}

type Rated = RoleRating & { id: string };
/** One team's strength, what is typical for it, and what the curses cost it. */
type Weighed = {
  good: number | null;
  evil: number | null;
  curseLoss: number;
  typical: TeamTotals | null;
};
/**
 * Horrors of Fearville: each team's total against the typical total of the
 * version and player count, where `TYPICAL_SCORE` is typical.
 */
function weighHorrors(
  script: string | undefined,
  players: number,
  villagers: Rated[],
  evil: Rated[],
  curses: { id: string; strength: number }[],
): Weighed {
  const version = isPlusScript(script) ? 'horrorsPlus' : 'horrors';
  const typical = TYPICAL_TOTALS[version][players];
  if (!typical) return { good: null, evil: null, curseLoss: 0, typical: null };
  const totals = horrorsTotals(
    [...villagers, ...evil].map((r) => r.id),
    curses.map((c) => c.id),
  );
  const loss = curses.reduce((a, c) => a + c.strength, 0);
  return {
    good: villagers.length
      ? (TYPICAL_SCORE * totals.good) / typical.good
      : null,
    evil: evil.length ? (TYPICAL_SCORE * totals.evil) / typical.evil : null,
    curseLoss: villagers.length ? (TYPICAL_SCORE * loss) / typical.good : 0,
    typical: { good: TYPICAL_SCORE, evil: TYPICAL_SCORE },
  };
}
/** Divine Celestials: each team's average strength, 1 to 5. */
function weighCelestials(
  script: string | undefined,
  players: number,
  villagers: Rated[],
  evil: Rated[],
  curses: { strength: number }[],
): Weighed {
  const loss = curses.reduce((a, c) => a + c.strength, 0);
  const curseLoss = villagers.length ? loss / villagers.length : 0;
  return {
    good: villagers.length
      ? average(villagers.map((r) => r.strength)) - curseLoss
      : null,
    evil: evil.length ? average(evil.map((r) => r.strength)) : null,
    curseLoss,
    typical: typicalAverages(script, players),
  };
}

/** A subcategory bar: the strongest role in it, +1 per extra role, up to 5. */
export type SubcategoryBar = {
  category: string;
  /** 0 when the team has nothing in this category. */
  value: number;
  /** Role ids (or curse ids for Curses) in this subcategory. */
  ids: string[];
};
export function subcategoryValue(strengths: number[]) {
  return strengths.length
    ? Math.min(5, Math.max(...strengths) + strengths.length - 1)
    : 0;
}

export type Verdict = 'Balanced' | 'Favours Good' | 'Favours Evil';
export type TeamStrengthInput = {
  /** Role ids in play (one per seat or pick). Unrated ids are listed in `unrated`. */
  roles: string[];
  /** Curse ids placed or chosen. */
  curses: string[];
  /** The table's script (`horrors`, `horrorsPlus`, `holyMoonStars`, `celestialsPlus`). */
  script: string | undefined;
  /** Table size, for the typical values. A custom distribution changes nothing. */
  players: number;
};
export type TeamStrengthResult = {
  good: {
    /**
     * Horrors: Good's score, where `TYPICAL_SCORE` is typical. Divine
     * Celestials: average Villager strength minus (sum of curses ÷ Villagers).
     * Null with no Villagers, or for a Horrors table of no size it is dealt at.
     */
    value: number | null;
    typical: number | null;
    /** What the curses take off Good's value. */
    curseLoss: number;
    categories: SubcategoryBar[];
    /** The Curses subcategory: the sum of curse strengths (bar capped at 5). */
    curses: SubcategoryBar & { total: number };
  };
  evil: {
    /** Evil's score, or the average strength of its roles. Null with none. */
    value: number | null;
    typical: number | null;
    categories: SubcategoryBar[];
  };
  travelers: {
    /** Average Traveler strength; null with none. Travelers stay out of the verdict. */
    value: number | null;
    /** Combined lean of the Travelers in play; null with none. */
    lean: TravelerLean | 'Mixed' | null;
    roles: { id: string; strength: Strength; lean: TravelerLean }[];
  };
  /** What the teams' values are out of: 5 for averages, null for scores. */
  outOf: 5 | null;
  /** (Good − typical Good) − (Evil − typical Evil); null if either side is missing. */
  lean: number | null;
  verdict: Verdict | null;
  /** Ids that have no rating in the script (retired roles, another script's roles). */
  unrated: string[];
  /** What the role set is strong at, for the balance card. */
  subtotals: SubcategoryTotals;
};
/** One subcategory's total for the roles in play. */
export type SubcategoryTotal<K extends Subcategory = Subcategory> = {
  key: K;
  /** `SUBCATEGORY_LABELS[key]`. */
  label: string;
  /**
   * The sum of the ratings in this subcategory of the team's roles in play;
   * below 0 when they cost more than they give.
   */
  total: number;
  /** Role ids in play that raise or lower this total. */
  ids: string[];
};
export type SubcategoryTotals = {
  /** Good's four totals (the Villagers in play), in `GOOD_SUBCATEGORIES` order. */
  good: SubcategoryTotal<GoodSubcategory>[];
  /** Evil's four totals (the Haunts and Horrors in play), in `EVIL_SUBCATEGORIES` order. */
  evil: SubcategoryTotal<EvilSubcategory>[];
  /**
   * The curses' minus on Good: the sum of the strengths of the curses placed
   * or chosen (each curse once), shown as −total. Travelers add nothing.
   */
  curses: number;
};

/** The subcategory totals of the rated roles in play. */
function totals<K extends Subcategory>(
  keys: readonly K[],
  list: { id: string; ratings?: RoleRating['ratings'] }[],
): SubcategoryTotal<K>[] {
  return keys.map((key) => {
    const rated = list.flatMap((r) => {
      const v =
        (r.ratings as Partial<Record<Subcategory, number>> | undefined)?.[
          key
        ] ?? 0;
      return v ? [{ id: r.id, v }] : [];
    });
    return {
      key,
      label: SUBCATEGORY_LABELS[key],
      total: rated.reduce((a, r) => a + r.v, 0),
      ids: rated.map((r) => r.id),
    };
  });
}

export const verdictFor = (lean: number): Verdict =>
  Math.abs(lean) <= BALANCE_MARGIN
    ? 'Balanced'
    : lean > 0
      ? 'Favours Good'
      : 'Favours Evil';

/** A strength with one decimal, and a true minus. */
export const strengthFigure = (n: number) => {
  const text = Math.abs(n).toFixed(1);
  return n < 0 && Number(text) ? `−${text}` : text;
};
/** A team's strength in words, for a screen reader and the setup picks. */
export const strengthText = (
  value: number | null,
  typical: number | null,
  outOf: number | null,
) =>
  value === null
    ? 'none yet'
    : strengthFigure(value) +
      (outOf === null ? '' : ` of ${outOf}`) +
      (typical === null ? '' : `, typical ${strengthFigure(typical)}`);

/**
 * Team bars, category bars, subcategory totals and the balance verdict for a
 * role set. Pure:
 * the client calls it with the Storyteller's live picks (seat roles, chosen
 * curses) so the bars update before anything is submitted.
 */
export function teamStrength({
  roles,
  curses,
  script,
  players,
}: TeamStrengthInput): TeamStrengthResult | null {
  if (!hasStrength(script)) return null;
  const rated = roles.flatMap((id) => {
    const r = ratingIn(script, id);
    return r ? [{ id, ...r }] : [];
  });
  const unrated = roles.filter((id) => id && !ratingIn(script, id));
  const villagers = rated.filter((r) => r.group === 'villager');
  const evil = rated.filter((r) => r.team === 'evil');
  const travelers = rated.filter((r) => r.group === 'traveler');
  const cursed = [...new Set(curses)].flatMap((id) => {
    const c = curseRating(id, script);
    return c ? [{ id, ...c }] : [];
  });
  const curseTotal = cursed.reduce((a, c) => a + c.strength, 0);
  const celestials = isCelestialsScript(script);
  const {
    good: goodValue,
    evil: evilValue,
    curseLoss,
    typical,
  } = (celestials ? weighCelestials : weighHorrors)(
    script,
    players,
    villagers,
    evil,
    cursed,
  );
  const bars = (list: typeof rated, names: readonly string[]) =>
    names
      .filter(
        (name) =>
          list.some((r) => r.category === name) ||
          Object.values(ratingsFor(script)).some(
            (r) => r.category === name && (isPlusScript(script) || !r.plus),
          ),
      )
      .map((category) => {
        const inIt = list.filter((r) => r.category === category);
        return {
          category,
          value: subcategoryValue(inIt.map((r) => r.strength)),
          ids: inIt.map((r) => r.id),
        };
      });
  const lean =
    goodValue !== null && evilValue !== null && typical
      ? goodValue - typical.good - (evilValue - typical.evil)
      : null;
  const leans = new Set(travelers.map((r) => r.lean!));
  return {
    good: {
      value: goodValue,
      typical: typical?.good ?? null,
      curseLoss,
      categories: bars(villagers, GOOD_CATEGORIES),
      curses: {
        category: 'Curses',
        value: Math.min(5, curseTotal),
        total: curseTotal,
        ids: cursed.map((c) => c.id),
      },
    },
    evil: {
      value: evilValue,
      typical: typical?.evil ?? null,
      categories: bars(evil, EVIL_CATEGORIES),
    },
    travelers: {
      value: travelers.length
        ? average(travelers.map((r) => r.strength))
        : null,
      lean: !travelers.length
        ? null
        : leans.size === 1
          ? [...leans][0]
          : leans.has('Leans Good') && leans.has('Leans Evil')
            ? 'Mixed'
            : [...leans].find((l) => l !== 'Neutral')!,
      roles: travelers.map((r) => ({
        id: r.id,
        strength: r.strength,
        lean: r.lean!,
      })),
    },
    outOf: celestials ? 5 : null,
    lean,
    verdict: lean === null ? null : verdictFor(lean),
    unrated,
    subtotals: {
      good: totals(GOOD_SUBCATEGORIES, villagers),
      evil: totals(EVIL_SUBCATEGORIES, evil),
      curses: curseTotal,
    },
  };
}
