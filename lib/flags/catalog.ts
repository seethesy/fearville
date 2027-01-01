// Remote switches: the catalog and pure helpers. Storage lives in
// flags.ts; game enforcement in game.ts. Everything here is safe to import
// from client components.
import { UserError } from '../http/response.ts';
import { PATTERNS, type Pattern } from '../rite/types.ts';
import {
  ROOM_ONLY,
  TABLE_GAMES,
  gameSwitch,
  type RoomGame,
  type RoomOnlyGame,
} from '../puzzles/games.ts';
import { SCRIPTS, type RoleScript } from '../game/types/setup.ts';

/** on: available. off: unavailable for new games/requests. kill: off, and running features end. */
export type SwitchState = 'on' | 'off' | 'kill';
export type Severity = 'info' | 'warning' | 'critical';
export type Maintenance = {
  text: string;
  severity: Severity;
  newGamesDisabled: boolean;
};
export type Platform = 'ios' | 'android';
export type BuildPolicy = {
  /** Builds below this get "Update required" (0 = no minimum). */
  minimum: number;
  /** Builds below this get "Update available" (0 = no recommendation). */
  recommended: number;
  /** App Store / TestFlight / Play link; blank shows text only. */
  updateUrl: string;
};
export type Builds = Partial<Record<Platform, BuildPolicy>>;
export type Flags = {
  switches: Record<string, SwitchState>;
  maintenance: Maintenance | null;
  builds: Builds;
};

export type SwitchDef = {
  key: string;
  label: string;
  group:
    | 'Night Rite'
    | 'Puzzle games'
    | 'Puzzle Room'
    | 'Scripts'
    | 'Online Play'
    | 'AI Storyteller'
    | 'Accounts'
    | 'Notifications'
    | 'Shop';
  /** Kill ends the running feature; otherwise off only affects new games/requests. */
  killable?: boolean;
  /** Defined ahead of the feature; enforcement lands with that feature. */
  reserved?: boolean;
  /** The state with no stored row. Left out, a switch starts on. */
  initial?: 'off';
  /** Every change is told to running tables at once, not only a kill. */
  tells?: boolean;
};

export const SWITCHES: SwitchDef[] = [
  { key: 'rite', label: 'Night Rite', group: 'Night Rite', killable: true },
  // Each puzzle game, in the Night Rite and the Puzzle Room alike. `rite`
  // above ends the Night Rite alone; the Puzzle Room never asks for it.
  ...(Object.entries(PATTERNS) as [Pattern, string][]).map(
    ([pattern, label]) => ({
      key: gameSwitch(pattern),
      label,
      group: 'Puzzle games' as const,
      killable: true,
      ...(pattern === 'ritual' ? { initial: 'off' as const } : {}),
    }),
  ),
  // The games of the Puzzle Room alone. Each starts off, for a person to try on
  // staging before players see it.
  ...(Object.entries(ROOM_ONLY) as [RoomOnlyGame, string][]).map(
    ([game, label]) => ({
      key: gameSwitch(game),
      label,
      group: 'Puzzle Room' as const,
      initial: 'off' as const,
    }),
  ),
  ...(Object.entries(SCRIPTS) as [RoleScript, string][]).map(
    ([script, label]) => ({
      key: 'script.' + script,
      label,
      group: 'Scripts' as const,
    }),
  ),
  // Off: no new Online Play tables. Kill: running tables lose it too.
  { key: 'online', label: 'Online Play', group: 'Online Play', killable: true },
  // Off until someone turns it on, and without effect where the environment
  // has no voice service. Off: nobody can join voice and whoever is in it
  // stays. Kill: everyone leaves it at once. Text goes on either way.
  {
    key: 'online.voice',
    label: 'Voice at Online Play tables',
    group: 'Online Play',
    initial: 'off',
    killable: true,
  },
  // Off until someone turns it on. Off: no new tables the AI Storyteller
  // runs and no new games at them; a game already running plays on with
  // neutral picks, as it does with scored choices off.
  {
    key: 'ai',
    label: 'AI Storyteller tables',
    group: 'AI Storyteller',
    initial: 'off',
  },
  // Off until someone turns it on. Off: any game may be rated. On: only a game
  // the AI Storyteller runs may be, and a new game a person runs is not. It
  // counts as a game starts; a running game keeps the value it started with.
  {
    key: 'ai.rated',
    label: 'Rated games need the AI Storyteller',
    group: 'AI Storyteller',
    initial: 'off',
  },
  // Off: the AI Storyteller scores nothing. New games are dealt and played
  // with neutral picks among the legal options, and a game already running
  // changes to them for the rest of that game.
  {
    key: 'ai.scoring',
    label: 'AI Storyteller scored choices',
    group: 'AI Storyteller',
  },
  // Off until someone turns it on. On: at a table the AI Storyteller runs
  // with Online Play, the organizer may ask the players whether it may read
  // what they say to everyone. Off: nobody can be asked, and every game that
  // was being read stops being read at once and plays on.
  {
    key: 'ai.text',
    label: 'AI Storyteller reads public claims',
    group: 'AI Storyteller',
    initial: 'off',
    tells: true,
  },
  // Off, and without effect until a release opens it (`INFLUENCE_RELEASED`
  // in lib/game/signals/gate.ts); staging has a trial (`influenceOf`). There
  // it decides whether what was read may break a near tie between two clues;
  // reading itself goes on without it.
  {
    key: 'ai.text.influence',
    label: 'AI Storyteller lets public claims break near ties',
    group: 'AI Storyteller',
    initial: 'off',
    reserved: true,
  },
  { key: 'signups', label: 'New sign-ups', group: 'Accounts' },
  { key: 'guests', label: 'Guest play', group: 'Accounts' },
  // Off until someone turns it on. It also needs the environment's push key
  // (docs/mobile.md#push-notifications). Off: nothing is sent, and the iPhone
  // app offers no notifications.
  {
    key: 'push',
    label: 'Push notifications',
    group: 'Notifications',
    initial: 'off',
  },
  { key: 'shop', label: 'Shop', group: 'Shop', reserved: true },
  {
    key: 'purchases.web',
    label: 'Web purchases (Stripe)',
    group: 'Shop',
    reserved: true,
  },
  {
    key: 'purchases.ios',
    label: 'iOS in-app purchases',
    group: 'Shop',
    reserved: true,
  },
  {
    key: 'purchases.android',
    label: 'Android purchases',
    group: 'Shop',
    reserved: true,
  },
];
/** Value keys that are not on/off switches. */
export const VALUE_KEYS = ['maintenance', 'builds'] as const;
export const PLATFORMS: Platform[] = ['ios', 'android'];
export const DEFAULT_FLAGS: Flags = {
  switches: {},
  maintenance: null,
  builds: {},
};

export function switchDef(key: string) {
  return SWITCHES.find((s) => s.key === key);
}
export function isFlagKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    (!!switchDef(key) || (VALUE_KEYS as readonly string[]).includes(key))
  );
}

/**
 * Missing rows mean "on", so a feature is off only by an explicit row.
 * A switch whose catalog entry starts off is the exception: it is off until
 * a row turns it on.
 */
export function state(flags: Flags, key: string): SwitchState {
  return flags.switches[key] ?? switchDef(key)?.initial ?? 'on';
}
export function enabled(flags: Flags, key: string) {
  return state(flags, key) === 'on';
}
export const riteEnabled = (f: Flags) => enabled(f, 'rite');
export const patternEnabled = (f: Flags, p: Pattern) =>
  riteEnabled(f) && enabled(f, 'rite.' + p);
export const scriptEnabled = (f: Flags, s: string) => enabled(f, 'script.' + s);
export const onlineEnabled = (f: Flags) => enabled(f, 'online');
/** Players at an Online Play table may join voice. */
export const voiceOpen = (f: Flags) => enabled(f, 'online.voice');
/** New tables the AI Storyteller runs, and new games at them, are open. */
export const automaticEnabled = (f: Flags) => enabled(f, 'ai');
/** A new game a person runs is never rated. */
export const ratedNeedsAi = (f: Flags) => enabled(f, 'ai.rated');
/** The AI Storyteller may score its deals and clues, not only pick neutrally. */
export const scoringEnabled = (f: Flags) =>
  automaticEnabled(f) && enabled(f, 'ai.scoring');
/** The AI Storyteller may read public claims where every player agreed. */
export const readingEnabled = (f: Flags) =>
  automaticEnabled(f) && enabled(f, 'ai.text');
/** What was read may break a near tie between clues, once that is released. */
export const influenceEnabled = (f: Flags) =>
  scoringEnabled(f) && readingEnabled(f) && enabled(f, 'ai.text.influence');
export const newGamesAllowed = (f: Flags) => !f.maintenance?.newGamesDisabled;

const integer = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1e9;

/** Validate a stored or submitted value for a key. Throws a user-facing error. */
export function parseValue(key: string, value: unknown): unknown {
  const def = switchDef(key);
  if (def) {
    if (value === true) value = 'on';
    if (value === false) value = 'off';
    if (value !== 'on' && value !== 'off' && value !== 'kill')
      throw new UserError('Use on, off or kill.');
    if (value === 'kill' && !def.killable)
      throw new UserError(
        `${def.label} has no kill; turn it off for new games.`,
      );
    return value;
  }
  if (key === 'maintenance') {
    if (value === null) return null;
    const m = value as Partial<Maintenance>;
    if (
      !m ||
      typeof m !== 'object' ||
      typeof m.text !== 'string' ||
      !m.text.trim() ||
      m.text.length > 280 ||
      !['info', 'warning', 'critical'].includes(m.severity as string) ||
      typeof (m.newGamesDisabled ?? false) !== 'boolean'
    )
      throw new UserError(
        'A banner needs text (up to 280 characters) and a severity of info, warning or critical.',
      );
    return {
      text: m.text.trim(),
      severity: m.severity as Severity,
      newGamesDisabled: !!m.newGamesDisabled,
    } satisfies Maintenance;
  }
  if (key === 'builds') {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new UserError('Builds must be an object keyed by platform.');
    const out: Builds = {};
    for (const [platform, raw] of Object.entries(value)) {
      if (!PLATFORMS.includes(platform as Platform))
        throw new UserError('Builds are set for ios or android.');
      const p = raw as Partial<BuildPolicy>;
      const url = p?.updateUrl ?? '';
      if (
        !p ||
        !integer(p.minimum ?? 0) ||
        !integer(p.recommended ?? 0) ||
        typeof url !== 'string' ||
        url.length > 300 ||
        (url && !/^https:\/\/[^\s]+$/.test(url))
      )
        throw new UserError(
          'Builds need whole-number minimum/recommended builds and an https update link (or blank).',
        );
      out[platform as Platform] = {
        minimum: p.minimum ?? 0,
        recommended: Math.max(p.recommended ?? 0, p.minimum ?? 0),
        updateUrl: url,
      };
    }
    return out;
  }
  throw new UserError('Unknown switch.');
}

/** Build a Flags object from stored rows, ignoring unknown or invalid rows. */
export function fromRows(rows: { key: string; value: string }[]): Flags {
  const flags: Flags = { switches: {}, maintenance: null, builds: {} };
  for (const row of rows) {
    try {
      const value = parseValue(row.key, JSON.parse(row.value));
      if (switchDef(row.key)) flags.switches[row.key] = value as SwitchState;
      else if (row.key === 'maintenance')
        flags.maintenance = value as Maintenance | null;
      else if (row.key === 'builds') flags.builds = value as Builds;
    } catch {
      /* An unreadable row never takes a feature down. */
    }
  }
  return flags;
}

/** What every client may see: no audit data, only what the UI needs. */
export type PublicFlags = {
  maintenance: Maintenance | null;
  off: string[];
  builds: Builds;
};
export function publicFlags(f: Flags): PublicFlags {
  return {
    maintenance: f.maintenance,
    off: [
      ...Object.entries(f.switches)
        .filter(([, s]) => s !== 'on')
        .map(([k]) => k),
      // A switch that starts off is off for clients before it has a row.
      ...SWITCHES.filter(
        (s) => s.initial === 'off' && !(s.key in f.switches),
      ).map((s) => s.key),
    ],
    builds: f.builds,
  };
}
/** Client-side check against the public subset. */
export function publicEnabled(p: PublicFlags | null | undefined, key: string) {
  if (key.startsWith('rite.') && p?.off.includes('rite')) return false;
  return publicOn(p, key);
}
function publicOn(p: PublicFlags | null | undefined, key: string) {
  // Until the switches load, each one is as it starts.
  return p ? !p.off.includes(key) : switchDef(key)?.initial !== 'off';
}

/** What a player reads when they ask for a puzzle game that is off. */
export const PUZZLE_GAME_OFF =
  'This puzzle is not available right now. Choose another one.';
/** The server's switches, or the public subset (null until it loads). */
export type AnyFlags = Flags | PublicFlags | null | undefined;
/**
 * Whether a puzzle game is on, wherever it is played. The Night Rite's own
 * switch (`rite`) does not count: with it off the Puzzle Room keeps every
 * game. For a puzzle in a Night Rite, `patternEnabled` and `publicEnabled`
 * ask for both.
 */
export function puzzleGameOn(f: AnyFlags, game: RoomGame): boolean {
  const key = gameSwitch(game);
  return f && 'switches' in f ? enabled(f, key) : publicOn(f, key);
}
/** The puzzle games of the Night Rite that are on, in their usual order. */
export const puzzleGamesOn = (f: AnyFlags) =>
  (Object.keys(PATTERNS) as Pattern[]).filter((p) => puzzleGameOn(f, p));
/** Every game the Puzzle Room shows. */
export const roomGamesOn = (f: AnyFlags): RoomGame[] => [
  ...puzzleGamesOn(f),
  ...(Object.keys(ROOM_ONLY) as RoomOnlyGame[]).filter((game) =>
    puzzleGameOn(f, game),
  ),
];
/** Those that can be played beside a game at a table. */
export const tableGamesOn = (f: AnyFlags) =>
  TABLE_GAMES.filter((game) => puzzleGameOn(f, game));
/**
 * The puzzles a Night Rite set up with `wanted` can use: those of them that
 * are on, or every game that is on when none of them is.
 */
export function offeredPatterns(f: AnyFlags, wanted: Pattern[]): Pattern[] {
  const kept = wanted.filter((p) => puzzleGameOn(f, p));
  return kept.length || !wanted.length ? kept : puzzleGamesOn(f);
}
