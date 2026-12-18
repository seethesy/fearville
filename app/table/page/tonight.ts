// What a player's Tonight card shows at night, worked out from the night
// choice the view carries now and the last one it carried this night (the
// view drops a choice once its timer ends or the Storyteller rules on it).
import type { GameView } from '@/lib/game/view';

export type Prompt = NonNullable<GameView['nightChoice']>;

/**
 * - `choosing`: a choice is open; it can be sent or changed.
 * - `sent`: the player's choice stands and the window has closed.
 * - `ended`: the timer ran out with nothing sent.
 * - `closed`: the choice went away before its timer ended, with nothing sent.
 * - `quiet`: no choice tonight.
 */
export type TonightState = 'choosing' | 'sent' | 'ended' | 'closed' | 'quiet';

export function tonightState(
  current: Prompt | null,
  last: Prompt | null,
  now: number,
): TonightState {
  const prompt = current ?? last;
  if (!prompt) return 'quiet';
  const over = prompt.deadline !== null && now >= prompt.deadline;
  if (current && !over) return 'choosing';
  if (prompt.choice) return 'sent';
  return over ? 'ended' : 'closed';
}
