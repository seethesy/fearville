import { UserError } from '../../http/response.ts';
import { uuid, type Command, type Game } from '../../game/types.ts';
import {
  DEFAULT_CONFIG,
  PATTERNS,
  movePlans,
  type Pattern,
  type Plan,
  type RiteConfig,
} from '../types.ts';
import { rng, shuffle } from '../random.ts';
import { DEFAULT_GENERATION } from '../generation-settings.ts';
export const check: (ok: unknown, message: string) => asserts ok = (
  ok,
  message,
) => {
  if (!ok) throw new UserError(message);
};
export function planVigils(
  ids: string[],
  patterns: Pattern[],
  seed: string,
): Plan[] {
  check(
    ids.length >= 2 && patterns.length,
    'Choose at least one puzzle and two players.',
  );
  const onlyRitual = patterns.every((p) => p === 'ritual');
  check(
    !onlyRitual || ids.length % 3 === 0,
    'Divination-only games need a player count divisible by three.',
  );
  const count = Math.max(1, Math.round(ids.length / 3)),
    size = Math.floor(ids.length / count),
    extra = ids.length % count;
  const random = rng(seed),
    players = shuffle(ids, random),
    kinds = shuffle(patterns, random);
  let cursor = 0;
  return Array.from({ length: count }, (_, i) => {
    const n = size + Number(i < extra),
      eligible = kinds.filter((k) => k !== 'ritual' || n === 3);
    check(
      eligible.length,
      'These team sizes need another enabled puzzle pattern.',
    );
    return {
      id: `vigil-${i + 1}`,
      kind: eligible[i % eligible.length],
      members: players.slice(cursor, (cursor += n)),
    };
  });
}
export function validatePlans(
  plans: Plan[],
  ids: string[],
  config: RiteConfig,
) {
  check(
    Array.isArray(plans) && plans.length > 0 && plans.length <= 9,
    'Choose valid vigils.',
  );
  const assigned = plans.flatMap((p) => p.members ?? []);
  check(
    assigned.length === ids.length &&
      new Set(assigned).size === ids.length &&
      assigned.every((id) => ids.includes(id)),
    'Every player must belong to exactly one vigil.',
  );
  check(
    new Set(plans.map((p) => p.id)).size === plans.length &&
      plans.every(
        (p) =>
          typeof p.id === 'string' &&
          p.id.length <= 50 &&
          config.patterns.includes(p.kind) &&
          p.members.length >= 2 &&
          p.members.length <= 4 &&
          (p.kind !== 'ritual' || p.members.length === 3),
      ),
    'Use enabled patterns and teams of 2–4; Divination requires three.',
  );
  const sizes = plans.map((p) => p.members.length);
  check(
    Math.max(...sizes) - Math.min(...sizes) <= 1,
    'Vigil sizes must be as equal as possible.',
  );
}
export function configOf(value: unknown): RiteConfig {
  const c = { ...DEFAULT_CONFIG, ...(value as Partial<RiteConfig>) };
  check(typeof c.timed === 'boolean', 'Choose valid Rite timing.');
  check(
    typeof c.enabled === 'boolean' && typeof c.notifyCompletion === 'boolean',
    'Choose valid Rite settings.',
  );
  check(
    Array.isArray(c.patterns) &&
      c.patterns.length > 0 &&
      new Set(c.patterns).size === c.patterns.length &&
      c.patterns.every((p) => Object.hasOwn(PATTERNS, p)),
    'Enable at least one puzzle pattern.',
  );
  for (const [v, lo, hi] of [
    [c.opensNight, 2, 20],
    [c.lockSeconds, 0, 120],
    [c.windowSeconds, 60, 300],
    [c.ritualFirstNight, 2, 20],
    [c.forgedPerEvil, 0, 4],
  ])
    check(
      Number.isInteger(v) && v >= lo && v <= hi,
      'Choose valid Rite timing and clue settings.',
    );
  check(
    Number.isFinite(c.threshold) && c.threshold > 0 && c.threshold <= 1,
    'Completion threshold must be between 1% and 100%.',
  );
  // Return an allowlist, so arbitrary input cannot persist secret/client fields.
  return {
    timed: c.timed,
    enabled: c.enabled,
    patterns: c.patterns,
    opensNight: c.opensNight,
    threshold: c.threshold,
    lockSeconds: c.lockSeconds,
    windowSeconds: c.windowSeconds,
    ritualFirstNight: c.ritualFirstNight,
    forgedPerEvil: c.forgedPerEvil,
    notifyCompletion: c.notifyCompletion,
  };
}
// Vigil teams are the Storyteller's picks. A save may hold an
// unfinished placement; it only has to name seated players once each.
function plansOf(value: unknown, ids: string[], config: RiteConfig): Plan[] {
  check(Array.isArray(value) && value.length <= 9, 'Choose valid vigils.');
  const placed = new Set<string>();
  const plans = (value as unknown[]).map((item) => {
    const p = (item ?? {}) as Partial<Plan>;
    check(
      typeof p.id === 'string' &&
        p.id.length > 0 &&
        p.id.length <= 50 &&
        config.patterns.includes(p.kind as Pattern) &&
        Array.isArray(p.members) &&
        p.members.length <= 4,
      'Use enabled patterns and teams of at most four.',
    );
    // Players who left drop out; nobody may be in two vigils.
    const members = (p.members as unknown[]).filter(
      (id): id is string => typeof id === 'string' && ids.includes(id),
    );
    for (const id of members) {
      check(!placed.has(id), 'Every player must belong to exactly one vigil.');
      placed.add(id);
    }
    return { id: p.id as string, kind: p.kind as Pattern, members };
  });
  check(
    new Set(plans.map((p) => p.id)).size === plans.length,
    'Choose valid vigils.',
  );
  return plans;
}
export function configureRite(g: Game, c: Command) {
  check(
    g.phase === 'lobby' ||
      (g.rite?.status === 'dormant' &&
        g.night < (g.rite?.config.opensNight ?? 2)),
    'Configure the Rite before it opens.',
  );
  const config = configOf(c.config),
    seed = c.redeal || !g.rite ? uuid() : g.rite.seed;
  const ids = g.players.filter((p) => !p.departed).map((p) => p.id);
  // Teams the Storyteller placed (`plans`), a Shuffle they pressed
  // (`redeal`), or the teams already saved, off a puzzle this setup no longer
  // has. Nothing is placed at random
  // without the Shuffle button.
  const plans =
    c.plans !== undefined
      ? plansOf(c.plans, ids, config)
      : c.redeal && config.enabled && ids.length >= 2
        ? planVigils(ids, config.patterns, seed)
        : movePlans(structuredClone(g.rite?.plans ?? []), config.patterns);
  g.rite = {
    generation: { revision: 0, settings: structuredClone(DEFAULT_GENERATION) },
    config,
    seed,
    epoch: uuid(),
    plans,
    squads: [],
    status: 'dormant',
    timerless: !config.timed || !!g.sandbox,
    resolvedNight: 0,
  };
  return c.redeal && c.plans === undefined
    ? 'Vigils shuffled. Every seat can still be moved.'
    : 'Night Rite setup saved.';
}
// Saved vigils limited to seated players: players who left drop out (a
// clean-up, not a pick) and empty vigils are ignored.
function seatedPlans(plans: Plan[], ids: string[]): Plan[] {
  return plans
    .map((p) => ({ ...p, members: p.members.filter((id) => ids.includes(id)) }))
    .filter((p) => p.members.length);
}
/**
 * Why the Rite can't start or open yet: every seat must be placed
 * in a vigil by the Storyteller, in teams that pass `validatePlans`.
 */
export function riteSetupIssues(g: Game): string[] {
  const r = g.rite;
  if (!r?.config.enabled) return [];
  const seated = g.players.filter((p) => !p.departed);
  const ids = seated.map((p) => p.id);
  const plans = seatedPlans(r.plans, ids);
  const placed = new Set(plans.flatMap((p) => p.members));
  const unplaced = seated
    .filter((p) => !placed.has(p.id))
    .sort((a, b) => a.seat - b.seat)
    .map((p) => (p.seat > 0 ? `${p.name} (seat ${p.seat})` : p.name));
  if (unplaced.length)
    return [
      `Place ${unplaced.length === 1 ? 'this seat' : 'these seats'} in a Night Rite vigil: ${unplaced.join(', ')}.`,
    ];
  try {
    validatePlans(plans, ids, r.config);
  } catch (error) {
    return [`Night Rite vigils: ${(error as Error).message}`];
  }
  return [];
}
/** Refuses to start or open the Rite until the Storyteller's vigils are valid. */
export function riteSetupCheck(g: Game) {
  const r = g.rite;
  if (!r?.config.enabled) return;
  const issues = riteSetupIssues(g);
  check(!issues.length, issues.join(' '));
  r.plans = seatedPlans(
    r.plans,
    g.players.filter((p) => !p.departed).map((p) => p.id),
  );
}
