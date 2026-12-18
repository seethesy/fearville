import type { GameView } from '@/lib/game/view';

// The table's phase-change moments: which event each one belongs to, and
// how long it lasts. Every key names one public event of one game, so a
// moment plays once for it on a device (lib/motion.ts, useMoment) and never
// again after a reload, a reconnect or the Storyteller's rewind.

type MomentGame = Pick<
  GameView,
  | 'code'
  | 'gameStartedAt'
  | 'phase'
  | 'day'
  | 'night'
  | 'dawnAnnouncement'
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

/** The title card a phase shows: nightfall at night, dawn by day. */
export type TitleMoment = {
  key: string;
  kind: 'night' | 'dawn';
  /** The night's or the day's number, as the card names it. */
  number: number;
};

/**
 * The title card of the phase on screen. A night has its own; every day
 * phase shares its day's dawn card, so only the change from night to day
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
    };
  return null;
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
