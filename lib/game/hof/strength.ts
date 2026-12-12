// FEAR-63: Horrors of Fearville role and team strength, for the Storyteller
// only. Every Horrors role and curse carries a strength from 1 to 5 and a
// category. Ratings are team-relative: 3 is a typical role for its team.
//
// This module is static role metadata and pure maths. It never reads a game:
// callers pass the role ids and curse ids in play, the script and the player
// count, and render the result. Strength, categories and the verdict are
// Storyteller-only: never put them in a player's view (tests/hidden-info-leak.test.ts).
//
// Holy Moon and Stars has no ratings yet (it waits for its Divine Celestials
// redesign): `hasStrength` is false for it and `teamStrength` returns null.
//
// Ratings follow the decision record "Storyteller tools and game defaults"
// (Q1–Q3, Q13). Tune them here after playtests; the presets (FEAR-64) check
// themselves against these numbers.
import { type Curse } from '../types/roles.ts';
import { HOF_COUNTS, isHorrorsScript } from '../types/setup.ts';

/** Strength on the 1–5 scale. */
export type Strength = 1 | 2 | 3 | 4 | 5;
/**
 * Team colour key: Villagers green, Travelers amber, Haunts and Horrors red,
 * curses purple (`.strength-pips[data-team]` in app/globals.css).
 */
export type StrengthTeam = 'good' | 'traveler' | 'evil' | 'curse';
/** Which side a Traveler's personal win condition helps. */
export type TravelerLean = 'Leans Good' | 'Leans Evil' | 'Neutral';
/** The roster group a rated role belongs to. */
export type RatedGroup = 'villager' | 'traveler' | 'haunt' | 'horror';

export type RoleRating = {
  strength: Strength;
  /** Villager and Evil subcategory (Information, Killing…); a Traveler's lean. */
  category: string;
  team: Exclude<StrengthTeam, 'curse'>;
  group: RatedGroup;
  /** Only in Horrors of Fearville Plus. */
  plus: boolean;
  /** Travelers only. */
  lean?: TravelerLean;
};
export type CurseRating = {
  strength: Strength;
  category: 'Curse';
  team: 'curse';
};

const villager = (
  strength: Strength,
  category: string,
  plus = false,
): RoleRating => ({
  strength,
  category,
  team: 'good',
  group: 'villager',
  plus,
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
const haunt = (
  strength: Strength,
  category: string,
  plus = false,
): RoleRating => ({ strength, category, team: 'evil', group: 'haunt', plus });
const horror = (
  strength: Strength,
  category: string,
  plus = false,
): RoleRating => ({ strength, category, team: 'evil', group: 'horror', plus });

/**
 * Every Horrors of Fearville role, keyed by role id (`hoflibrarian`,
 * `hofmedium`; the Gargoyle is `sphinx`). `plus` marks Plus-only roles. The
 * version pools behind the typical values come from this table, so a role's
 * rating and version must be listed here before it counts.
 */
export const ROLE_RATINGS: Readonly<Record<string, RoleRating>> = {
  // Villagers, Standard
  doctor: villager(4, 'Protection'),
  detective: villager(4, 'Information'),
  watchman: villager(4, 'Information'),
  judge: villager(4, 'Information'),
  mortician: villager(3, 'Information'),
  tracker: villager(3, 'Information'),
  hoflibrarian: villager(2, 'Information'),
  teacher: villager(2, 'Information'),
  carpenter: villager(2, 'Information'),
  apothecary: villager(2, 'Information'),
  hunter: villager(2, 'Offense'),
  // Villagers, Plus only
  vigilante: villager(4, 'Offense', true),
  bodydouble: villager(4, 'Protection', true),
  pastor: villager(3, 'Protection', true),
  hofmedium: villager(3, 'Support', true),
  magistrate: villager(3, 'Support', true),
  mayor: villager(2, 'Information', true),
  exorcist: villager(2, 'Support', true),
  // Travelers
  executioner: traveler(3, 'Leans Evil'),
  drifter: traveler(1, 'Neutral'),
  guardian: traveler(3, 'Leans Good', true),
  juror: traveler(3, 'Leans Evil', true),
  // Haunts
  basilisk: haunt(4, 'Disruption'),
  sphinx: haunt(3, 'Deception'),
  banshee: haunt(2, 'Disruption'),
  succubus: haunt(4, 'Vote control', true),
  hexer: haunt(3, 'Disruption', true),
  // Horrors
  monster: horror(3, 'Killing'),
  wraith: horror(4, 'Killing'),
  ghoul: horror(5, 'Killing', true),
};

/** Every curse. A curse weakens Good: it is a Curses subcategory of Good. */
export const CURSE_RATINGS: Readonly<Record<Curse, CurseRating>> = {
  drunk: { strength: 3, category: 'Curse', team: 'curse' },
  sinful: { strength: 3, category: 'Curse', team: 'curse' },
  amnesiac: { strength: 2, category: 'Curse', team: 'curse' },
  vengeful: { strength: 2, category: 'Curse', team: 'curse' },
  fractured: { strength: 1, category: 'Curse', team: 'curse' },
};

/** Subcategory order in the bars. */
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

export const roleRating = (id: string): RoleRating | undefined =>
  Object.hasOwn(ROLE_RATINGS, id) ? ROLE_RATINGS[id] : undefined;
export const curseRating = (id: string): CurseRating | undefined =>
  Object.hasOwn(CURSE_RATINGS, id) ? CURSE_RATINGS[id as Curse] : undefined;
/**
 * A role's or a curse's rating, for pips on a card: `{ strength, category,
 * team }`. Role ids and curse ids overlap only in the retired `drunk` Fool,
 * which has no rating, so a `drunk` lookup is the curse.
 */
export const strengthOf = (id: string): RoleRating | CurseRating | undefined =>
  roleRating(id) ?? curseRating(id);

/** Ratings exist for both Horrors of Fearville versions, not Holy Moon and Stars. */
export const hasStrength = (script?: string) => isHorrorsScript(script);
const isPlus = (script?: string) => script === 'horrorsPlus';

const average = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
/** Rated roles available in a version: Standard roles only, or all for Plus. */
const pool = (script: string | undefined, group: RatedGroup) =>
  Object.values(ROLE_RATINGS)
    .filter((r) => r.group === group && (isPlus(script) || !r.plus))
    .map((r) => r.strength);

export type TypicalStrength = {
  /** Typical Good: the Villager pool's average minus the expected curse loss. */
  good: number;
  /** Typical Evil: Haunt and Horror pool averages, weighted by their counts. */
  evil: number;
};
/**
 * Each team's typical value for a version and player count, from the standard
 * count table (HOF_COUNTS). Null outside the table or for Holy Moon and Stars.
 *
 * typical Good = avg(Villager pool) − avg(curse strength) × curses ÷ Villagers
 * typical Evil = (avg(Haunt pool) × Haunts + avg(Horror pool) × Horrors) ÷ (Haunts + Horrors)
 */
export function typicalStrength(
  script: string | undefined,
  players: number,
): TypicalStrength | null {
  if (!hasStrength(script)) return null;
  const counts = HOF_COUNTS[players];
  if (!counts) return null;
  const [villagers, cursed, , haunts, horrors] = counts;
  const curseAverage = average(
    Object.values(CURSE_RATINGS).map((c) => c.strength),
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
  /** `horrors` (Standard) or `horrorsPlus`; Holy Moon and Stars returns null. */
  script: string | undefined;
  /** Table size, for the typical values. */
  players: number;
};
export type TeamStrengthResult = {
  good: {
    /** Average Villager strength minus (sum of curses ÷ Villagers). Null with no Villagers. */
    value: number | null;
    typical: number | null;
    /** What the curses take off Good's average. */
    curseLoss: number;
    categories: SubcategoryBar[];
    /** The Curses subcategory: the sum of curse strengths (bar capped at 5). */
    curses: SubcategoryBar & { total: number };
  };
  evil: {
    /** Average strength of the Haunts and Horrors in play. Null with none. */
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
  /** (Good − typical Good) − (Evil − typical Evil); null if either side is missing. */
  lean: number | null;
  verdict: Verdict | null;
  /** Ids that have no rating (Holy Moon and Stars or retired roles). */
  unrated: string[];
};

export const verdictFor = (lean: number): Verdict =>
  Math.abs(lean) <= BALANCE_MARGIN
    ? 'Balanced'
    : lean > 0
      ? 'Favours Good'
      : 'Favours Evil';

/**
 * Team bars, subcategory bars and the balance verdict for a role set. Pure:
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
    const r = roleRating(id);
    return r ? [{ id, ...r }] : [];
  });
  const unrated = roles.filter((id) => id && !roleRating(id));
  const villagers = rated.filter((r) => r.group === 'villager');
  const evil = rated.filter((r) => r.team === 'evil');
  const travelers = rated.filter((r) => r.group === 'traveler');
  const cursed = [...new Set(curses)].flatMap((id) => {
    const c = curseRating(id);
    return c ? [{ id, ...c }] : [];
  });
  const curseTotal = cursed.reduce((a, c) => a + c.strength, 0);
  const curseLoss = villagers.length ? curseTotal / villagers.length : 0;
  const goodValue = villagers.length
    ? average(villagers.map((r) => r.strength)) - curseLoss
    : null;
  const evilValue = evil.length ? average(evil.map((r) => r.strength)) : null;
  const typical = typicalStrength(script, players);
  const bars = (list: typeof rated, names: readonly string[]) =>
    names
      .filter(
        (name) =>
          list.some((r) => r.category === name) ||
          Object.values(ROLE_RATINGS).some(
            (r) => r.category === name && (isPlus(script) || !r.plus),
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
    lean,
    verdict: lean === null ? null : verdictFor(lean),
    unrated,
  };
}
