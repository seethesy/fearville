// The setup page of AI games while it is filled in: every choice an admin has
// made, and which of them still stand once the version or the number of
// players is another. The page shows this and starts exactly this.
import { STYLE_PARTS, scaled, styleOf } from '../game/storyteller/styles.ts';
import type { StyleId, StyleWeights } from '../game/storyteller/styles.ts';
import { CURSES } from '../game/types.ts';
import { dealsOf, type Again, type Deals } from './again.ts';
import { isMixed, mixIssue, NO_MIX, type Mix } from './mix.ts';
import { refit, refitWords, chosenSet, isWhole, type Chosen } from './refit.ts';
import {
  PLAYERS,
  presetsOf,
  rolesFor,
  type AiScript,
  type RoleSet,
} from './role-sets.ts';
import {
  CPU_NAMES,
  defaultSeat,
  MOST_GAMES,
  rolesIssue,
  type RoleSettings,
  type RunSettings,
  type SeatChoice,
  type Speed,
} from './settings.ts';

export type Draft = {
  script: AiScript;
  players: number;
  games: number;
  speed: Speed;
  from: RoleSettings['from'];
  /** '' until one is chosen for this many players. */
  preset: string;
  picked: RoleSet;
  style: StyleId | 'custom';
  /** Where the sliders stand. What counts is each one's share of them all. */
  weights: StyleWeights;
  /** Every seat a game can have. The first `players` of them are played. */
  seats: SeatChoice[];
  /** How many of each kind of player the whole table is to have. */
  mix: Mix;
  /** The roles as they were chosen, while the table is of another size. */
  chosen?: Chosen;
  /** The roles that had to leave their seat with the last changes of size. */
  lost?: string[];
  /** What was opened and is not as it was kept, in words. */
  notes?: string[];
  /** The games these are to be played after. */
  again?: Again;
};

const NOTHING = Object.fromEntries(
  STYLE_PARTS.map((p) => [p, 0]),
) as StyleWeights;
export const newDraft = (): Draft => ({
  script: 'horrors',
  players: 8,
  games: 10,
  speed: 8,
  from: 'random',
  preset: '',
  picked: { roles: [], curses: [] },
  style: 'balanced',
  weights: styleOf('balanced').weights!,
  seats: CPU_NAMES.map((_, i) => defaultSeat(i)),
  mix: NO_MIX,
});

/** The roles a seat can be given: of the preset, of the picks, or any. */
export function seatRoles(d: Draft): string[] {
  if (d.from === 'picked') return d.picked.roles;
  if (d.from === 'preset')
    return (
      presetsOf(d.script, d.players).find((p) => p.id === d.preset)?.roles ?? []
    );
  return rolesFor(d.script, d.players).map((r) => r.id);
}
const between = (n: number, [least, most]: readonly [number, number]) =>
  Math.min(most, Math.max(least, n));

/**
 * The roles for a table that is now of another version or size. A whole set
 * is made to fit it, and comes back as it was with the table it was for. One
 * that is still being picked is left to whoever picks it.
 */
function resized(d: Draft, before: Draft): void {
  const { script, players, from, preset, picked } = before;
  const were: Chosen | null =
    from === 'random' ? null : { script, players, from, preset, picked };
  const chosen = d.chosen ?? (were && isWhole(were) ? were : null);
  if (!chosen) return;
  if (
    chosen.script === d.script &&
    chosen.players === d.players &&
    isWhole(chosen)
  ) {
    const { from, preset, picked } = chosen;
    Object.assign(d, { from, preset, picked, chosen: undefined });
  } else
    Object.assign(d, {
      from: 'picked',
      picked: refit(chosenSet(chosen)!, d.script, d.players),
      chosen,
    });
}

/**
 * The draft with `change` made. Every other choice that is still legal is
 * kept, and one that is not is dropped: a role this version or this many
 * players cannot have, a preset for another number of players, and all that
 * was chosen for a seat that nobody sits in, so that a new player starts with
 * nothing chosen. Whether the roles that are picked and the table mix come
 * out even is not looked at here: the page says what is wrong with them.
 */
export function redraft(draft: Draft, change: Partial<Draft>): Draft {
  const d = { ...draft, ...change };
  d.players = between(d.players, PLAYERS[d.script]);
  d.games = between(d.games, [1, MOST_GAMES]);
  if ('from' in change || 'preset' in change || 'picked' in change) {
    d.chosen = undefined;
    d.lost = undefined;
  } else if (d.script !== draft.script || d.players !== draft.players)
    resized(d, draft);
  const allowed = rolesFor(d.script, d.players).map((r) => r.id);
  d.picked = {
    roles: d.picked.roles.filter((id) => allowed.includes(id)),
    curses: d.picked.curses.filter((id) => CURSES.some((c) => c.id === id)),
  };
  if (!presetsOf(d.script, d.players).some((p) => p.id === d.preset))
    d.preset = '';
  const open = new Set(seatRoles(d));
  const held = d.seats.map((s) => s.role).filter(Boolean);
  d.seats = d.seats.map((s, i) => {
    // Each role is one seat's, and the first to have it keeps it.
    if (i >= d.players)
      return { ...s, role: '', cpu: { ...s.cpu, archetype: '', skill: '' } };
    const stays = open.delete(s.role);
    return stays || !s.role ? s : { ...s, role: '' };
  });
  const lost = [...(d.lost ?? []), ...held].filter(
    (id) => !seatRoles(d).includes(id),
  );
  d.lost = lost.length ? [...new Set(lost)] : undefined;
  return d;
}
/** What a change of version or size did to the roles, in words, or ''. */
export const roleNote = (d: Draft): string =>
  refitWords(d.chosen, d.picked, d.lost ?? []);

/** Another style moves the sliders to where it has them. */
export const withStyle = (d: Draft, style: Draft['style']): Draft => ({
  ...d,
  style,
  weights: style === 'custom' ? d.weights : (styleOf(style).weights ?? NOTHING),
});
/** Moving a slider makes the style the admin's own. */
export const withWeight = (
  d: Draft,
  part: keyof StyleWeights,
  n: number,
): Draft => ({
  ...d,
  style: 'custom',
  weights: { ...d.weights, [part]: n },
});
/** What each part of the score counts, in percent: the sliders to scale. */
export const counted = (d: Draft): StyleWeights => scaled(d.weights) ?? NOTHING;

const seated = (d: Draft) => d.seats.slice(0, d.players);
const rolesOf = (d: Draft): RoleSettings =>
  d.from === 'picked'
    ? { from: 'picked', ...d.picked }
    : d.from === 'preset'
      ? { from: 'preset', preset: d.preset }
      : { from: 'random' };
/** Why these games cannot be started yet, or ''. */
export function draftIssue(d: Draft): string {
  return (
    rolesIssue(d.script, seated(d), rolesOf(d)) ||
    mixIssue(
      seated(d).map((s) => s.cpu),
      d.mix,
    ) ||
    (d.style === 'custom' && !scaled(d.weights)
      ? 'Give at least one part of the score a weight.'
      : '')
  );
}
/** What is sent to start them. */
export const orderOf = (d: Draft): RunSettings & { deals?: Deals } => ({
  ...runOf(d),
  ...(d.again?.same && { deals: dealsOf(d.again) }),
});
/** The settings alone, as a template keeps them. */
export const runOf = (d: Draft): RunSettings => ({
  script: d.script,
  seats: seated(d),
  ...(isMixed(d.mix) && { mix: d.mix }),
  roles: rolesOf(d),
  storyteller:
    d.style === 'custom'
      ? { style: 'custom', weights: counted(d) }
      : styleOf(d.style),
  speed: d.speed,
  games: d.games,
});
