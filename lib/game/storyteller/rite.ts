// The Night Rite at a table the server runs. The organizer may turn it on
// in the lobby; the server then plays the one configuration on this list,
// draws the vigils from the match's secret and the seats alone, and runs
// the nights around the puzzles exactly as a Storyteller who never forces,
// redeals or passes a turn would. Nothing here reads a role or an
// alignment, and nothing can complete a puzzle, add a refresh or change
// what a completed Rite gives back.
import { createHash } from 'node:crypto';
import { UserError } from '../../http/response.ts';
import { DEFAULT_GENERATION } from '../../rite/generation-settings.ts';
import { planVigils, tickRite } from '../../rite/engine.ts';
import {
  DEFAULT_CONFIG,
  type Pattern,
  type RiteConfig,
} from '../../rite/types.ts';
import { uuid, type Game } from '../types.ts';

/**
 * The Night Rite the server runs: timed windows (a view-only lock, then the
 * puzzle window, with five-second turns) so every night ends by the clock,
 * the two turn-based puzzles, and the usual opening night, threshold and
 * private completion notices. Crack the Case and Divination are not on the list.
 */
export const AUTOMATIC_RITE: RiteConfig = {
  ...DEFAULT_CONFIG,
  enabled: true,
  timed: true,
  patterns: ['board', 'lab'],
};
/** Table sizes whose games with this Rite have been played to a result. */
export const AUTOMATIC_RITE_SEATS: readonly number[] = [5, 6, 7, 8, 9, 10];

/**
 * Whether `config` is the listed Night Rite: every setting as listed, with
 * the listed puzzles or some of them (switches can turn a puzzle off).
 */
export function certifiedRite(config: RiteConfig): boolean {
  const { patterns, ...rest } = config;
  const { patterns: listed, ...expected } = AUTOMATIC_RITE;
  return (
    Array.isArray(patterns) &&
    patterns.length > 0 &&
    new Set(patterns).size === patterns.length &&
    patterns.every((p) => listed.includes(p)) &&
    (Object.keys(expected) as (keyof typeof expected)[]).every(
      (key) => rest[key] === expected[key],
    ) &&
    Object.keys(rest).length === Object.keys(expected).length
  );
}

/**
 * Why a table the server runs cannot play its Night Rite with `seats`
 * players, in words every seat may read, or '' when it can (or the Rite is
 * off).
 */
export function automaticRiteIssue(g: Game, seats: number): string {
  const r = g.rite;
  if (!r?.config.enabled) return '';
  if (g.script === 'horrorsPlus')
    return 'Automatic Plus tables do not support the Night Rite.';
  if (!certifiedRite(r.config))
    return 'The AI Storyteller runs only its own Night Rite.';
  if (!AUTOMATIC_RITE_SEATS.includes(seats))
    return `The AI Storyteller runs the Night Rite with ${AUTOMATIC_RITE_SEATS[0]} to ${AUTOMATIC_RITE_SEATS.at(-1)} players.`;
  return '';
}

/**
 * The organizer turns the Night Rite on or off for the next game, in the
 * lobby. `patterns` are the listed puzzles the switches allow now. Vigils
 * are drawn only when the game starts.
 */
export function setAutomaticRite(
  g: Game,
  enabled: boolean,
  patterns: readonly Pattern[] = AUTOMATIC_RITE.patterns,
): string {
  if (g.phase !== 'lobby')
    throw new UserError('The Night Rite is set in the lobby.');
  if (!enabled) {
    delete g.rite;
    return 'The next game has no Night Rite.';
  }
  const allowed = AUTOMATIC_RITE.patterns.filter((p) => patterns.includes(p));
  if (!allowed.length)
    throw new UserError('No Night Rite puzzle is available right now.');
  g.rite = {
    generation: { revision: 0, settings: structuredClone(DEFAULT_GENERATION) },
    config: { ...AUTOMATIC_RITE, patterns: allowed },
    seed: '',
    epoch: uuid(),
    plans: [],
    squads: [],
    status: 'dormant',
    timerless: false,
    resolvedNight: 0,
  };
  return 'The next game plays the Night Rite.';
}

const drawn = (secret: string, label: string) =>
  createHash('sha256').update(`rite-1\n${secret}\n${label}`).digest('hex');

/**
 * Draws the vigils for a lobby about to start, from the match's secret and
 * the seated players' ids: an even shuffle with no look at a role, a team
 * or anything a seat said. The puzzles are picked from the certified bank
 * at once, so the second night never waits for them. The secret itself is
 * never kept: only a hash of it seeds the puzzles.
 */
export function drawVigils(g: Game, secret: string, now: number) {
  const r = g.rite;
  if (!r?.config.enabled) return;
  const ids = g.players.filter((p) => !p.departed).map((p) => p.id);
  r.seed = drawn(secret, 'puzzles');
  r.epoch = uuid();
  r.plans = planVigils(ids, r.config.patterns, drawn(secret, 'vigils'));
  delete r.prepared;
  delete r.preparing;
  tickRite(g, now);
}
