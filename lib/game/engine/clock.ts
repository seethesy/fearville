import { type Game, type Command } from '../types.ts';
import {
  nightChoiceTimeLeft,
  nightChoiceWindowDeadline,
} from '../rules/choices.ts';
import {
  moveNightChoices,
  pauseNightChoices,
  resumeNightChoices,
} from '../rules/choice-clock.ts';
import { requireThat } from './shared.ts';

/** The most one tap moves the clock, in seconds. */
const MOST = 3600;
const UP = 'The time is up. Add time or start the next phase.';

/**
 * Whether the Storyteller's clock is the night choice window now: players
 * still have time to choose, running or paused.
 */
export function nightClock(g: Game, now: number) {
  if (g.phase !== 'night' || g.sandbox || g.director) return false;
  return (
    nightChoiceTimeLeft(g) !== null || (nightChoiceWindowDeadline(g) ?? 0) > now
  );
}

/**
 * Pause, resume, and time added or taken off (`extend`, with seconds below
 * zero), for the day's phases and for the night choices. Time never goes
 * under zero. A phase whose time is up waits at 0:00 for the Storyteller,
 * whether it ran out or was taken off; time added then counts from now. The
 * phase the Storyteller saw comes with the tap, so one that arrives after the
 * phase changed does nothing.
 */
export function clockCommand(g: Game, c: Command, now: number): string {
  if (c.phaseToken !== undefined)
    requireThat(
      c.phaseToken === `${g.day}:${g.night}:${g.phase}`,
      'The phase changed. Review this timer again.',
    );
  const night = nightClock(g, now);
  if (c.action === 'pause') {
    if (night) {
      pauseNightChoices(g, now);
      return 'Pause the night choices for everyone.';
    }
    requireThat(g.deadline !== null, 'No running timer.');
    requireThat(g.deadline > now, UP);
    g.remaining = Math.max(0, Math.ceil((g.deadline - now) / 1000));
    g.deadline = null;
    return 'Pause the shared timer for everyone.';
  }
  if (c.action === 'resume') {
    if (night && g.nightChoicePausedAt !== undefined) {
      resumeNightChoices(g, now);
      return 'Resume the night choices.';
    }
    requireThat(g.deadline === null && g.remaining > 0, 'No paused timer.');
    g.deadline = now + g.remaining * 1000;
    return 'Resume the shared timer.';
  }
  requireThat(night || g.timers[g.phase], 'This phase has no timer.');
  const seconds = Number(c.seconds);
  requireThat(
    Number.isInteger(seconds) && seconds !== 0 && Math.abs(seconds) <= MOST,
    `Add or take off 1–${MOST} seconds.`,
  );
  const summary =
    seconds > 0 ? `Add ${seconds} seconds.` : `Take ${-seconds} seconds off.`;
  if (night) {
    moveNightChoices(g, seconds, now);
    // Nothing is left to stand still once the time is up.
    if (!nightClock(g, now)) resumeNightChoices(g, now);
    return summary;
  }
  const up = g.deadline !== null && g.deadline <= now;
  requireThat(!up || seconds > 0, UP);
  if (g.deadline !== null)
    g.deadline = Math.max(now, Math.max(now, g.deadline) + seconds * 1000);
  else {
    g.remaining = Math.max(0, g.remaining + seconds);
    // A paused clock with nothing left has nothing to hold: time is up.
    if (!g.remaining) g.deadline = now;
  }
  return summary;
}
