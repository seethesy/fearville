// What a player's Tonight card shows at night, worked out from the night
// choice the view carries now and the last one it carried this night (the
// view drops a choice once its timer ends or the Storyteller rules on it).
import type { GameView } from '@/lib/game/view';

export type Prompt = NonNullable<GameView['nightChoice']>;

/**
 * - `choosing`: a choice is open; it can be sent or changed.
 * - `sent`: the player's choice stands and the window has closed. `sentHere`
 *   covers the last player to send: once every choice is in the window closes
 *   at once, so the view drops the choice before it carries their pick.
 * - `ended`: the timer ran out with nothing sent.
 * - `closed`: the choice went away before its timer ended, with nothing sent.
 * - `quiet`: no choice tonight.
 */
export type TonightState = 'choosing' | 'sent' | 'ended' | 'closed' | 'quiet';

export function tonightState(
  current: Prompt | null,
  last: Prompt | null,
  now: number,
  sentHere = false,
): TonightState {
  const prompt = current ?? last;
  if (!prompt) return 'quiet';
  const over = prompt.deadline !== null && now >= prompt.deadline;
  if (current && !over) return 'choosing';
  if (prompt.choice || sentHere) return 'sent';
  return over ? 'ended' : 'closed';
}

/**
 * The night choice's countdown: whole seconds left, the share of the bar
 * still showing (the choice's full length is the table's night choice timer,
 * or longer when time was added), and whether it is urgent (20 seconds or
 * less, as the app's other urgent timers).
 */
export function choiceClock(deadline: number, now: number, length: number) {
  const left = Math.max(0, deadline - now);
  const seconds = Math.ceil(left / 1000);
  const total = Math.max(length, seconds, 1) * 1000;
  return { seconds, share: left / total, urgent: seconds <= 20 };
}
