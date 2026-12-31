import { winnerVerdict } from '../../../lib/game/winner.ts';
import {
  TEAM_NAMES,
  isCelestialsScript,
  teamsIn,
} from '../../../lib/game/types/setup.ts';
import { CELESTIAL_CURSES } from '../../../lib/game/types/curse-count.ts';
import { dayStep } from '../../../lib/game/types/state.ts';
import type { GameView } from '@/lib/game/view';

// The words and the clock of the phase banner, the table's one title band.

type PhaseGame = Pick<
  GameView,
  'phase' | 'phaseLabel' | 'day' | 'night' | 'winner'
>;

/**
 * The banner's headline and, by day, the day it belongs to (shown above the
 * headline). A night is its own headline ("Night 2"), so it has no line
 * above it. A finished game's headline is its verdict, with any Traveler
 * result or other note as the line under it (`detail`).
 */
export function phaseHeadline(game: PhaseGame): {
  title: string;
  day: string | null;
  detail?: string | null;
} {
  if (game.phase === 'lobby') return { title: 'Lobby', day: null };
  if (game.phase === 'ended') {
    const { headline, detail } = winnerVerdict(game.winner);
    return { title: headline, day: null, detail };
  }
  if (game.phase === 'night')
    return { title: `${game.phaseLabel} ${game.night}`, day: null };
  return { title: game.phaseLabel, day: game.day ? `Day ${game.day}` : null };
}

/**
 * A player's title while someone is on the block: who defends themselves,
 * then the question the vote answers, also while a closed vote (`counted`) is
 * read out. Null for everyone else and at every other time.
 */
export function stageTitle(
  game: Pick<GameView, 'host' | 'phase' | 'me'> & {
    active: { target: string } | null;
    players: readonly { id: string; name: string }[];
  },
  counted?: { target: string },
): string | null {
  const target = counted?.target ?? game.active?.target;
  if (game.host || !target) return null;
  const mine = target === game.me;
  const name = game.players.find((p) => p.id === target)?.name;
  if (!name) return null;
  if (counted || game.phase === 'voting')
    return `Execute ${mine ? 'you' : name}?`;
  if (game.phase === 'defense') return mine ? 'You are nominated' : name;
  return null;
}

export type PhaseClock = {
  /** Whole seconds left, never below 0. */
  seconds: number;
  /** Said beside the clock when it is not the phase's own running timer. */
  note: 'Paused' | 'Night choices' | 'Time’s up' | null;
  /** The last 20 seconds. */
  urgent: boolean;
  /** The phase waits at 0:00 for the Storyteller. */
  up: boolean;
};

/**
 * Whether a phase of the day waits at 0:00 for the Storyteller to start the
 * next one. A table that runs itself moves on by itself and never waits, and
 * a Sandbox has no timers. `at` is the server's time.
 */
export function timeIsUp(
  game: Pick<GameView, 'phase' | 'deadline' | 'automatic'>,
  at: number,
) {
  return (
    game.phase in dayStep &&
    !game.automatic &&
    game.deadline !== null &&
    game.deadline <= at
  );
}

/**
 * The clock's state, or null when no timer runs and none is paused: then no
 * clock shows at all.
 */
export function phaseClock({
  running,
  nightChoices,
  seconds,
  remaining,
  up = false,
}: {
  /** A deadline is counting down. */
  running: boolean;
  /** The countdown is the night choice window. */
  nightChoices: boolean;
  seconds: number;
  /** Seconds kept by a paused timer. */
  remaining: number;
  /** The phase's time is up and it waits for the Storyteller (`timeIsUp`). */
  up?: boolean;
}): PhaseClock | null {
  if (!running && remaining <= 0) return null;
  const left = Math.max(0, seconds);
  return {
    seconds: left,
    note: nightChoices
      ? 'Night choices'
      : up
        ? 'Time’s up'
        : running
          ? null
          : 'Paused',
    urgent: left <= 20,
    up,
  };
}

type SetupGame = Pick<
  GameView,
  'script' | 'roleDistribution' | 'customRoleDistribution' | 'cursedCount'
> &
  Partial<Pick<GameView, 'host' | 'formerRoles'>>;

/** "Standard" or "Custom": whether the role counts are the script's own. */
export function setupKind(game: SetupGame) {
  return game.customRoleDistribution ? 'Custom' : 'Standard';
}

/**
 * " (2 Cursed)". A Celestial in the game adds to it, which only the Storyteller
 * may know: a player reads both numbers. At a table dealt with the script's
 * former roles a Celestial adds none.
 */
function cursedText(game: SetupGame) {
  const { script, cursedCount: own, host, formerRoles } = game;
  if (!isCelestialsScript(script) || host || formerRoles?.length)
    return own ? ` (${own} Cursed)` : '';
  const more = `${own + CELESTIAL_CURSES} ${own ? '' : 'Cursed '}with a Celestial`;
  return own ? ` (${own} Cursed, ${more})` : ` (${more})`;
}

/**
 * The role counts at the table, for example "8 Villagers (2 Cursed) ·
 * 1 Traveler · 2 Haunts · 1 Horror", or null before they are known. Only
 * the teams the script has are named.
 */
export function distributionText(game: SetupGame): string | null {
  const counts = game.roleDistribution;
  if (!counts) return null;
  return teamsIn(game.script ?? undefined)
    .map(
      (t) =>
        `${counts[t]} ${counts[t] === 1 ? TEAM_NAMES[t].replace(/s$/, '') : TEAM_NAMES[t]}${t === 'townsfolk' ? cursedText(game) : ''}`,
    )
    .join(' · ');
}
