import { winnerSentence } from '../../../lib/game/winner.ts';
import {
  TEAM_NAMES,
  TEAM_ORDER,
  isCelestialsScript,
} from '../../../lib/game/types/setup.ts';
import type { GameView } from '@/lib/game/view';

// The words and the clock of the phase banner, the table's one title band.

type PhaseGame = Pick<
  GameView,
  'phase' | 'phaseLabel' | 'day' | 'night' | 'winner'
>;

/**
 * The banner's headline and, by day, the day it belongs to (shown above the
 * headline). A night is its own headline ("Night 2"), so it has no line
 * above it.
 */
export function phaseHeadline(game: PhaseGame): {
  title: string;
  day: string | null;
} {
  if (game.phase === 'lobby') return { title: 'Lobby', day: null };
  if (game.phase === 'ended')
    return { title: winnerSentence(game.winner) + '.', day: null };
  if (game.phase === 'night')
    return { title: `${game.phaseLabel} ${game.night}`, day: null };
  return { title: game.phaseLabel, day: game.day ? `Day ${game.day}` : null };
}

export type PhaseClock = {
  /** Whole seconds left, never below 0. */
  seconds: number;
  /** The share of the ring still lit, from 0 to 1. */
  left: number;
  /** Said beside the clock when it is not the phase's own running timer. */
  note: 'Paused' | 'Night choices' | null;
  /** The last 20 seconds. */
  urgent: boolean;
};

/**
 * The ring's state, or null when no timer runs and none is paused: then the
 * banner shows no clock at all.
 */
export function phaseClock({
  running,
  nightChoices,
  seconds,
  remaining,
  length,
}: {
  /** A deadline is counting down. */
  running: boolean;
  /** The countdown is the night choice window. */
  nightChoices: boolean;
  seconds: number;
  /** Seconds kept by a paused timer. */
  remaining: number;
  /** The clock's full length in seconds, 0 or undefined when unknown. */
  length?: number;
}): PhaseClock | null {
  if (!running && remaining <= 0) return null;
  const left = Math.max(0, seconds);
  const total = Math.max(length ?? 0, left);
  return {
    seconds: left,
    left: total > 0 ? left / total : 0,
    note: nightChoices ? 'Night choices' : running ? null : 'Paused',
    urgent: left <= 20,
  };
}

type SetupGame = Pick<
  GameView,
  'script' | 'roleDistribution' | 'customRoleDistribution' | 'cursedCount'
>;

/** "Standard" or "Custom": whether the role counts are the script's own. */
export function setupKind(game: SetupGame) {
  return game.customRoleDistribution ? 'Custom' : 'Standard';
}

/**
 * The role counts at the table, for example "8 Villagers (2 Cursed) ·
 * 1 Traveler · 2 Haunts · 1 Horror", or null before they are known. No
 * script has Fools, and Divine Celestials has no Travelers.
 */
export function distributionText(game: SetupGame): string | null {
  const counts = game.roleDistribution;
  if (!counts) return null;
  return TEAM_ORDER.filter(
    (t) =>
      t !== 'outsider' &&
      (!isCelestialsScript(game.script) || t !== 'traveler'),
  )
    .map(
      (t) =>
        `${counts[t]} ${counts[t] === 1 ? TEAM_NAMES[t].replace(/s$/, '') : TEAM_NAMES[t]}${t === 'townsfolk' && game.cursedCount ? ` (${game.cursedCount} Cursed)` : ''}`,
    )
    .join(' · ');
}
