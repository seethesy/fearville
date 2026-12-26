// What a player's Tonight card shows at night, worked out from the night
// choice the view carries now and the last one it carried this night (the
// view drops a choice once its timer ends or the Storyteller rules on it).
import type { GameView } from '@/lib/game/view';
import {
  choiceSignature,
  type SentChoice,
} from '../../../lib/game/sent-choice.ts';
export {
  chosenPlayers,
  choiceSignature,
  type SentChoice,
} from '../../../lib/game/sent-choice.ts';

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
 * The night choice's countdown: whole seconds left, the share of the fuse
 * still unburnt, whether it is urgent (20 seconds or less, as the app's other
 * urgent timers) and the choice's full length in ms, which is the table's
 * night choice timer, or longer when time was added.
 */
export function choiceClock(deadline: number, now: number, length: number) {
  const left = Math.max(0, deadline - now);
  const seconds = Math.ceil(left / 1000);
  const total = Math.max(length, seconds, 1) * 1000;
  return { seconds, share: left / total, urgent: seconds <= 20, total };
}

/**
 * The role a night choice belongs to, as its player believes it: the task
 * key starts with it. A masked key (an Amnesiac, a Fractured player) names
 * none, so the card shows no role.
 */
export function choiceRole(
  task: string,
  known: (id: string) => boolean,
): string | null {
  const id = task.split(':')[0];
  return task.includes(':') && known(id) ? id : null;
}

/**
 * The choice the sent card shows. This device's send wins until the server's
 * copy changes from what it held when the player pressed Confirm (`before`):
 * until then the view still carries the earlier choice, or none. Once the
 * server's copy changes it wins, so a change made on another of the player's
 * devices shows too.
 */
export function shownChoice(
  server: SentChoice | null | undefined,
  local: { choice: SentChoice; before?: string } | null,
): SentChoice | null {
  if (!local) return server ?? null;
  if (!server) return local.choice;
  return choiceSignature(server) === (local.before ?? '')
    ? local.choice
    : server;
}

/** The Storyteller's answers to this card, from the player's own messages. */
export function choiceAnswers(
  game: Pick<GameView, 'gameStartedAt' | 'night' | 'me' | 'messages'>,
  prompt: Pick<Prompt, 'task'>,
) {
  const key = `${game.gameStartedAt ?? 0}:${game.night}:${prompt.task}`;
  return (game.messages ?? []).filter(
    (m) => m.answers === key && m.to === game.me,
  );
}

/**
 * When the sent card's parts arrive while it plays, in ms from the send:
 * the chosen players rise in one after another, the mark (`mark` ms long)
 * plays on them, then the sent line rises. The same for every outcome: it
 * depends only on how many players were chosen and the mark's length.
 */
export function sentTimeline(count: number, mark: number) {
  const avatars = 120 + (Math.max(1, count) - 1) * 90 + 320;
  const status = avatars + (mark ? mark + 80 : 0);
  return { mark: avatars - 80, status, end: status + 320 };
}
