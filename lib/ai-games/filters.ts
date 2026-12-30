// Which of the finished AI games an admin is looking at. The page's address,
// every request and every query carry the same filters, so the figures, the
// list, a download and a deletion are of the same games.
import {
  ARCHETYPES,
  SKILLS,
  type Archetype,
  type Skill,
} from '../game/cpu/types.ts';
import { BOTS_VERSION } from '../game/cpu/version.ts';
import { STYLES } from '../game/storyteller/styles.ts';
import { ALL_ROLES, scriptRoles } from '../game/types.ts';
import type { WinningSide } from '../game/winner.ts';
import { PLAYERS, type AiScript } from './role-sets.ts';

export type Filters = {
  /** The games that were started together. */
  set?: string;
  script?: AiScript;
  players?: number;
  winner?: WinningSide;
  style?: string;
  /** At least one player was it. The two need not be the same player. */
  archetype?: Archetype;
  skill?: Skill;
  /** A role somebody held. */
  role?: string;
  /** Finished at or after `from`, and before `until`. */
  from?: number;
  until?: number;
  /** Left out: the newest version of the bots that has games. */
  bots?: number | 'all';
};

const VERSION_NAMES: Record<AiScript, string> = {
  horrors: 'Standard',
  horrorsPlus: 'Plus',
};
const WINNERS: Record<WinningSide, string> = {
  good: 'Good',
  evil: 'Evil',
  jester: 'Jester',
};
/** Every style a game can be of, by name. */
export const STYLE_NAMES: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(STYLES).map(([id, { name }]) => [id, name]),
  ),
  custom: 'Custom',
};
/** Every number of players a game can have. */
export const SIZES = Array.from(
  {
    length:
      Math.max(...Object.values(PLAYERS).map(([, most]) => most)) -
      Math.min(...Object.values(PLAYERS).map(([least]) => least)) +
      1,
  },
  (_, i) => Math.min(...Object.values(PLAYERS).map(([least]) => least)) + i,
);
const PLAYED = new Set(
  (Object.keys(PLAYERS) as AiScript[]).flatMap((s) =>
    scriptRoles(s).map((r) => r.id),
  ),
);
/** Every role an AI game can have in play, in the script's own order. */
export const ROLES = ALL_ROLES.filter((r) => PLAYED.has(r.id));

/** One filter: how it is read from an address, and what it says. */
type Reader<K extends keyof Filters> = {
  read: (text: string) => Filters[K] | undefined;
  say: (value: NonNullable<Filters[K]>) => string;
};
const oneOf =
  <T extends string>(known: readonly T[]) =>
  (text: string) =>
    known.find((k) => k === text);
const whole = (least: number, most: number) => (text: string) => {
  const n = /^\d{1,15}$/.test(text) ? Number(text) : NaN;
  return n >= least && n <= most ? n : undefined;
};
const day = (at: number) => new Date(at).toISOString().slice(0, 16) + ' UTC';
const READERS: { [K in keyof Required<Filters>]: Reader<K> } = {
  set: {
    read: (text) => (/^[0-9a-f-]{36}$/.test(text) ? text : undefined),
    say: (id) => `the set ${id.slice(0, 8)}`,
  },
  script: {
    read: oneOf(Object.keys(VERSION_NAMES) as AiScript[]),
    say: (v) => `version ${VERSION_NAMES[v]}`,
  },
  players: {
    read: whole(SIZES[0], SIZES.at(-1)!),
    say: (n) => `${n} players`,
  },
  winner: {
    read: oneOf(Object.keys(WINNERS) as WinningSide[]),
    say: (w) => `won by ${w === 'jester' ? 'the ' : ''}${WINNERS[w]}`,
  },
  style: {
    read: oneOf(Object.keys(STYLE_NAMES)),
    say: (s) => `style ${STYLE_NAMES[s]}`,
  },
  archetype: {
    read: oneOf(ARCHETYPES),
    say: (a) => `at least one ${a}`,
  },
  skill: {
    read: oneOf(SKILLS),
    say: (s) => `at least one ${s} player`,
  },
  role: {
    read: oneOf(ROLES.map((r) => r.id)),
    say: (id) => `${ROLES.find((r) => r.id === id)!.name} in play`,
  },
  from: { read: whole(0, 1e14), say: (at) => `finished from ${day(at)}` },
  until: { read: whole(0, 1e14), say: (at) => `finished before ${day(at)}` },
  bots: {
    read: (text) => (text === 'all' ? 'all' : whole(1, BOTS_VERSION)(text)),
    say: (v) => (v === 'all' ? 'all bots versions' : `bots version ${v}`),
  },
};
const KEYS = Object.keys(READERS) as (keyof Filters)[];

/** The filters in an address. What it does not know is no filter. */
export function readFilters(params: URLSearchParams): Filters {
  return Object.fromEntries(
    KEYS.flatMap((k) => {
      const value = READERS[k].read(params.get(k) ?? '');
      return value === undefined ? [] : [[k, value]];
    }),
  ) as Filters;
}
/** The same filters, for an address. */
export const writeFilters = (filters: Filters): Record<string, string> =>
  Object.fromEntries(
    KEYS.flatMap((k) =>
      filters[k] === undefined ? [] : [[k, String(filters[k])]],
    ),
  );
/** The filters that leave a whole set, whatever bots played it. */
export const setOnly = (set: string): Filters => ({ set, bots: 'all' });
/** What the filters leave, in words: "7 players, Detective in play". */
export const filterWords = (filters: Filters): string =>
  KEYS.flatMap((k) =>
    filters[k] === undefined
      ? []
      : [(READERS[k].say as (v: unknown) => string)(filters[k])],
  ).join(', ');
/** Whether anything is narrowed beside the bots the page opens on. */
export const isNarrowed = (filters: Filters, newest: number | null) =>
  KEYS.some((k) =>
    k === 'bots'
      ? filters.bots !== undefined && filters.bots !== newest
      : filters[k] !== undefined,
  );
export const nameOf = {
  script: VERSION_NAMES,
  winner: WINNERS,
} as const;
