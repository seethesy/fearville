import type { Command, Game } from '../types.ts';
import { travelerSuffix, winnerSentence } from '../winner.ts';
import { winnerOf } from '../../social/derive.ts';
import { rulesFor } from './script.ts';
import { setPhase } from './phase.ts';
import { clean, log, requireThat } from './shared.ts';

/** How the recap's decision begins that names the winner. */
const ANNOUNCED = 'End the game. ';

/** The Traveler's own yes or no in the `end` command. */
export const travelerKey = (id: string) => `traveler_${id}`;

/**
 * The Storyteller names the side that won and the Travelers who win with it;
 * a Traveler the command does not name wins by the rules. While the game
 * runs this ends it. After the end it corrects the result, which then stands
 * as if it had been announced that way: votes for the MVP stay, and the
 * recap tells one ending.
 */
export function announceWinner(g: Game, c: Command, now: number): string {
  const side = clean(c.winner);
  requireThat(['good', 'evil'].includes(side), 'Choose a winning team.');
  const correcting = g.phase === 'ended';
  requireThat(
    !correcting || winnerOf(g.winner),
    'This game was canceled, so nobody won it.',
  );
  const goals = rulesFor(g).travelerGoals?.(g) ?? [];
  const picked = (id: string) => c[travelerKey(id)];
  const named = goals.some((t) => typeof picked(t.id) === 'boolean');
  g.winner = side === 'good' ? 'Good' : 'Evil';
  if (goals.length && (named || correcting)) {
    const before = g.hms!.travelerWins ?? [];
    const won = goals.filter((t) => {
      const pick = picked(t.id);
      return typeof pick === 'boolean'
        ? pick
        : correcting
          ? before.includes(t.id)
          : t.won;
    });
    g.hms!.travelerWins = won.map((t) => t.id);
    g.winner += travelerSuffix(won);
    if (!correcting)
      for (const t of won.filter((t) => !before.includes(t.id)))
        log(
          g,
          `${t.name} (${t.role}) ${t.why ? `meets their win condition: ${t.why}` : 'wins, by the Storyteller’s decision'}.`,
          now,
        );
  }
  const verdict = `${winnerSentence(g.winner)}.`;
  if (!correcting) {
    setPhase(g, 'ended', now);
    return `${ANNOUNCED}${winnerSentence(g.winner)}.`;
  }
  const told = g.decisions?.findLast((d) => d.text.startsWith(ANNOUNCED));
  if (told) told.text = ANNOUNCED + verdict;
  return `Correct the winner. ${verdict}`;
}
