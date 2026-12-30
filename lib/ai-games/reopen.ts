// Settings that were kept, of games played before or of a template, back in
// the setup page. They may be older than the app is now: what can no longer
// be chosen becomes the closest thing that can, and the page says so.
import { settingsToOpen, type Again, type Kept } from './again.ts';
import { ARCHETYPES, SKILLS } from '../game/cpu/types.ts';
import {
  isStyle,
  STYLE_PARTS,
  type StyleWeights,
} from '../game/storyteller/styles.ts';
import {
  newDraft,
  redraft,
  runOf,
  seatRoles,
  withStyle,
  type Draft,
} from './draft.ts';
import { capital, plural } from './figures.ts';
import { KINDS, NO_MIX, withShare, type CpuChoice, type Mix } from './mix.ts';
import { chosenSet, isWhole, refit, type Chosen } from './refit.ts';
import { PLAYERS, type AiScript } from './role-sets.ts';
import { MOST_GAMES, speedName, SPEEDS } from './settings.ts';

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : {};
const texts = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const one = <T>(list: readonly T[], v: unknown) => list.find((x) => x === v);

function cpuOf(v: unknown, name: string, says: (text: string) => void) {
  const cpu = fields(v);
  const kind = <K extends 'archetype' | 'skill'>(
    key: K,
    kinds: readonly CpuChoice[K][],
  ): CpuChoice[K] => {
    const kept = one(kinds, cpu[key]);
    if (kept === undefined && cpu[key])
      says(`${name} was ${text(cpu[key])}, which is gone: Random.`);
    return kept ?? ('' as CpuChoice[K]);
  };
  // Randomness is the nearest thing older settings have to Hunches.
  const n = Number(cpu.hunches ?? cpu.randomness ?? NaN);
  const usable = Number.isInteger(n) && n >= 0 && n <= 100;
  if (usable && cpu.hunches === undefined)
    says('Randomness is gone. Hunches start at the same figures.');
  return {
    archetype: kind('archetype', ARCHETYPES),
    skill: kind('skill', SKILLS),
    ...(usable && { hunches: n, randomness: 0 }),
  };
}

function mixOf(v: unknown, says: (text: string) => void): Mix {
  let mix = NO_MIX;
  for (const key of ['archetype', 'skill'] as const)
    for (const [kind, share] of Object.entries(fields(fields(v)[key])))
      if (!(KINDS[key] as readonly string[]).includes(kind))
        says(`${kind} is gone from the table mix.`);
      else if (share === 'in' || Number.isInteger(share))
        mix = withShare(mix, key, kind, share as number);
  return mix;
}

/** The style with the weights it has now, or an admin's own weights. */
function styled(d: Draft, v: unknown, says: (text: string) => void): Draft {
  const { style, weights } = fields(v);
  if (isStyle(style)) return withStyle(d, style);
  const own = fields(weights);
  if (style !== 'custom' || !STYLE_PARTS.some((p) => Number(own[p]) > 0)) {
    says(`The style ${capital(text(style)) || 'it had'} is gone: Balanced.`);
    return withStyle(d, 'balanced');
  }
  for (const part of Object.keys(own))
    if (!(STYLE_PARTS as readonly string[]).includes(part))
      says(`${capital(part)} no longer counts in the score.`);
  return {
    ...d,
    style,
    weights: Object.fromEntries(
      STYLE_PARTS.map((p) => [p, Math.max(0, Number(own[p]) || 0)]),
    ) as StyleWeights,
  };
}

/** The roles in play, made to fit when one of them is gone. */
function withRoles(
  d: Draft,
  v: unknown,
  wanted: number,
  says: (text: string) => void,
): Draft {
  const roles = fields(v);
  if (roles.from !== 'preset' && roles.from !== 'picked') return d;
  const chosen: Chosen = {
    script: d.script,
    players: wanted,
    from: roles.from,
    preset: text(roles.preset),
    picked: { roles: texts(roles.roles), curses: texts(roles.curses) },
  };
  const set = chosenSet(chosen);
  if (!set) {
    says('Its preset is gone: the roles are drawn at random.');
    return d;
  }
  if (isWhole(chosen) && wanted === d.players)
    return {
      ...d,
      from: chosen.from,
      preset: chosen.preset,
      picked: chosen.picked,
    };
  return {
    ...d,
    from: 'picked',
    picked: refit(set, d.script, d.players),
    chosen,
  };
}

/** A draft with the settings in `kept`, and what is not as it was. */
export function reopened(kept: unknown): { draft: Draft; notes: string[] } {
  const v = fields(kept);
  const notes: string[] = [];
  const says = (text: string) => {
    if (!notes.includes(text)) notes.push(text);
  };
  const script = one(Object.keys(PLAYERS) as AiScript[], v.script);
  if (!script) says('Its version is gone: Standard.');
  const seats = Array.isArray(v.seats) ? (v.seats as unknown[]) : [];
  const games = Number(v.games) || 1;
  let draft = redraft(newDraft(), {
    script: script ?? 'horrors',
    players: seats.length,
    games,
    mix: mixOf(v.mix, says),
  });
  if (draft.players !== seats.length)
    says(
      `It had ${plural(seats.length, 'player')}, which is no size of a table now: ${draft.players}.`,
    );
  if (games > MOST_GAMES)
    says(`It had ${games} games. ${MOST_GAMES} is the most.`);
  const speed = one(SPEEDS, v.speed);
  if (speed) draft.speed = speed;
  else says(`Its speed is gone: ${speedName(draft.speed)}.`);
  draft = styled(draft, v.storyteller, says);
  draft = withRoles(draft, v.roles, seats.length, says);
  const open = seatRoles(draft);
  const lost: string[] = [];
  draft.seats = draft.seats.map((base, i) => {
    if (i >= Math.min(draft.players, seats.length)) return base;
    const seat = fields(seats[i]);
    const role = text(seat.role);
    if (role && !open.includes(role)) lost.push(role);
    return {
      ...base,
      role: open.includes(role) ? role : '',
      cpu: { ...base.cpu, ...cpuOf(seat.cpu, base.name, says) },
    };
  });
  // A role the script no longer has at all has no name to give but its own.
  if (lost.length) draft.lost = [...new Set(lost)];
  return { draft: redraft(draft, {}), notes };
}

/** The games of `kept` to play once more, on new deals until told otherwise. */
export function againDraft(
  kept: Kept,
  of: Again['of'] = kept.game ? 'game' : 'set',
  same = false,
): Draft {
  const { draft, notes } = reopened(settingsToOpen(kept, of));
  return { ...draft, notes, again: { kept, of, same, was: runOf(draft) } };
}
