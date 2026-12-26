import { dayStep, type Game } from '../types.ts';
import { nightClock } from '../engine/clock.ts';
import { TIMER_MAX, TIMER_STEP } from '../timer-format.ts';
import { num, type AddControl } from './fields.ts';

const TIMED = ['discovery', 'discussion', 'nomination', 'defense', 'voting'];

/**
 * The Storyteller's clock: pause or resume, time added or taken off, and the
 * step that ends the phase now. The clock is the phase's own by day and the
 * night choice window at night. A phase without a timer has no clock, and
 * still has its step.
 */
export function clockControls(g: Game, now: number, add: AddControl) {
  const night = nightClock(g, now);
  const day = !g.sandbox && !!g.timers[g.phase];
  if (night ? g.nightChoicePausedAt === undefined : day && g.deadline !== null)
    add('pause', 'Pause timer', 'Pause for everyone.');
  else if (night || (day && g.remaining > 0))
    add('resume', 'Resume timer', 'Continue the shared countdown.');
  if (night || day)
    add(
      'extend',
      'Change the time',
      'Add seconds to this timer, or take them off with a number below zero.',
      [num('seconds', 'Seconds', TIMER_STEP, -TIMER_MAX, TIMER_MAX)],
    );
  if (TIMED.includes(g.phase))
    add(
      'advance',
      dayStep[g.phase] ?? 'Advance phase',
      g.sandbox
        ? 'Sandbox timers are disabled. Advance whenever you are ready.'
        : 'End this phase now and advance the game.',
      [],
      true,
    );
}
