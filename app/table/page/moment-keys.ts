import type { CometNews } from '@/lib/game/comet';
import type { GameView } from '@/lib/game/view';
import { MOTION } from '../../../lib/motion.ts';

// The table's phase-change moments: which event each one belongs to, and
// how long it lasts. Every key names one public event of one game, so a
// moment plays once for it on a device (lib/motion.ts, useMoment) and never
// again after a reload, a reconnect or the Storyteller's rewind.

type MomentGame = Partial<Pick<GameView, 'executionNews'>> &
  Pick<
    GameView,
    | 'code'
    | 'gameStartedAt'
    | 'phase'
    | 'day'
    | 'night'
    | 'dawnAnnouncement'
    | 'declaredDeath'
    | 'execution'
    | 'players'
    | 'active'
    | 'ballots'
  >;

const DAY_PHASES = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];

const gameOf = (game: MomentGame) => `${game.code}:${game.gameStartedAt ?? 0}`;

/** The change of sky a phase brings: nightfall at night, sunrise by day. */
export type TitleMoment = {
  key: string;
  kind: 'night' | 'dawn';
  /** The night's or the day's number, as its title names it. */
  number: number;
  /** The night before this day was skipped. */
  skipped?: true;
};

/**
 * The change of sky of the phase on screen. A night has its own; every day
 * phase shares its day's sunrise, so only the change from night to day
 * (or from day to night) plays one.
 */
export function titleMoment(game: MomentGame): TitleMoment | null {
  if (game.phase === 'night')
    return {
      key: `title:${gameOf(game)}:night:${game.night}`,
      kind: 'night',
      number: game.night,
    };
  if (DAY_PHASES.includes(game.phase) && game.day)
    return {
      key: `title:${gameOf(game)}:dawn:${game.day}`,
      kind: 'dawn',
      number: game.day,
      ...(game.dawnAnnouncement?.skipped && { skipped: true }),
    };
  return null;
}

/** One public death announcement, with the dead in the order announced. */
export type DeathMoment = {
  key: string;
  kind: 'dawn' | 'execution' | 'declaration';
  /** The night (dawn) or the day (execution, declaration) it belongs to. */
  number: number;
  players: { id: string; name: string; avatar?: string; backdrop?: string }[];
  /** A declaration's acting player, and the role its public message named
   * (none for an Amnesiac). */
  by?: { name: string; role: string | null };
  /** What everyone is told as they die: the Aurora's number. */
  news?: string;
};

/**
 * The death announcement the table shows now: an execution once its death
 * is public (until the next dawn replaces it), otherwise the dawn's night
 * deaths. Both use only what every seat's view already holds.
 */
export function deathMoment(game: MomentGame): DeathMoment | null {
  if (game.execution && ['dayReview', 'night'].includes(game.phase)) {
    const executed = game.players.find((p) => p.id === game.execution);
    if (executed && !executed.publicAlive)
      return {
        key: `death:${gameOf(game)}:execution:${game.day}:${executed.id}`,
        kind: 'execution',
        number: game.day,
        players: [
          {
            id: executed.id,
            name: executed.name,
            avatar: executed.avatar,
            backdrop: executed.backdrop,
          },
        ],
        ...(game.executionNews && { news: game.executionNews }),
      };
  }
  // A public ability's kill by day (the Vigilante's), once the death is
  // public: it replaces the dawn's announcement for the rest of the day.
  const declared = game.declaredDeath;
  const killed =
    declared && DAY_PHASES.includes(game.phase)
      ? game.players.find((p) => p.id === declared.target)
      : undefined;
  if (declared && killed)
    return {
      key: `death:${gameOf(game)}:declaration:${declared.id}`,
      kind: 'declaration',
      number: game.day,
      players: [
        {
          id: killed.id,
          name: killed.name,
          avatar: killed.avatar,
          backdrop: killed.backdrop,
        },
      ],
      by: { name: declared.by, role: declared.role },
    };
  const dawn = game.dawnAnnouncement;
  if (!dawn?.names.length || !DAY_PHASES.includes(game.phase)) return null;
  return {
    key: `death:${dawn.id}`,
    kind: 'dawn',
    number: dawn.night,
    players: dawn.names.map((name, i) => {
      const id = dawn.playerIds?.[i] ?? name;
      const player = game.players.find((p) => p.id === id);
      return { id, name, avatar: player?.avatar, backdrop: player?.backdrop };
    }),
  };
}

/** What the Comets found out, in the order announced at one dawn. */
export type CometMoment = {
  key: string;
  /** The night that ended. */
  number: number;
  results: (CometNews & { avatar?: string; backdrop?: string })[];
};

/**
 * The Comet's results the table heard this dawn, all day long: one event, so
 * they play once, one after another. The portrait never shows a death, which
 * the announcement before it told.
 */
export function cometMoment(game: MomentGame): CometMoment | null {
  const dawn = game.dawnAnnouncement;
  if (!dawn?.comets?.length || !DAY_PHASES.includes(game.phase)) return null;
  return {
    key: `comet:${dawn.id}`,
    number: dawn.night,
    results: dawn.comets.map((found) => {
      const player = game.players.find((p) => p.id === found.player);
      return { ...found, avatar: player?.avatar, backdrop: player?.backdrop };
    }),
  };
}

/**
 * The event of the phase sign: every phase but the night,
 * Discovery (reached at dawn) and the lobby and game end, which have their
 * own moments. Repeated phases of one day differ by the ballot.
 */
export function bannerKey(game: MomentGame): string | null {
  if (!DAY_PHASES.includes(game.phase) || game.phase === 'discovery')
    return null;
  return `banner:${gameOf(game)}:${game.day}:${game.phase}:${game.ballots.length}:${game.active?.id ?? ''}`;
}

/** How long a death announcement of `count` deaths lasts, in ms. */
export function deathLength(count: number) {
  return MOTION.death + Math.max(0, count - 1) * MOTION.deathExtra;
}

/** The second stroke of a death follows its first after this many ms. */
export const SECOND_STROKE = 180;

/** When the `index`th death's first stroke lands, in ms from the start. */
export function strokeAt(index: number) {
  return MOTION.deathStroke + index * MOTION.deathExtra;
}

/**
 * The time of the newest correction message in the view: it rises when
 * the Storyteller rewinds (lib/game/engine/seats.ts sends one to everyone
 * with the restored state), so a change that comes with a rise is a rewind.
 */
export function newestCorrection(game: Pick<GameView, 'messages'>) {
  let newest = 0;
  for (const m of game.messages ?? [])
    if (m.kind === 'correction' && m.at > newest) newest = m.at;
  return newest;
}
