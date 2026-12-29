import type { Command, Game } from '../types.ts';
import { travelerSuffix, winnerSentence, winningSide } from '../winner.ts';
import { rulesFor } from './script.ts';
import { setPhase } from './phase.ts';
import { clean, log, requireThat } from './shared.ts';

/** How the recap's decision begins that names the winner. */
const ANNOUNCED = 'End the game. ';

/** The Traveler's own yes or no in the `end` command. */
export const travelerKey = (id: string) => `traveler_${id}`;

/** The side's label, and which Travelers win beside it. */
function announceSide(g: Game, c: Command, side: string, now: number) {
  const correcting = g.phase === 'ended';
  // A Jester's win had set the goals aside that others had met.
  const alone = winningSide(g.winner) === 'jester';
  const goals = rulesFor(g).travelerGoals?.(g) ?? [];
  const picked = (id: string) => c[travelerKey(id)];
  const named = goals.some((t) => typeof picked(t.id) === 'boolean');
  if (g.hms) delete g.hms.goalsMet;
  g.winner = side === 'good' ? 'Good' : 'Evil';
  if (!goals.length || !(named || correcting)) return;
  const before = alone
    ? goals.filter((t) => t.won).map((t) => t.id)
    : (g.hms!.travelerWins ?? []);
  const won = goals.filter((t) => {
    const pick = picked(t.id);
    // A Jester wins alone or not at all.
    if (t.alone) return false;
    if (typeof pick === 'boolean') return pick;
    return correcting ? before.includes(t.id) : t.won;
  });
  g.hms!.travelerWins = won.map((t) => t.id);
  g.winner += travelerSuffix(won);
  if (!correcting)
    for (const t of won.filter((t) => !before.includes(t.id)))
      log(
        g,
        `${t.name} (${t.role}) ${t.why ? `wins: ${t.why}` : 'wins, by the Storyteller’s decision'}.`,
        now,
      );
}

/** The recap's decision that tells how the game ended tells it anew. */
function retell(g: Game, before: string, verdict: string) {
  const told = g.decisions?.findLast(
    (d) => d.text.startsWith(ANNOUNCED) || d.text.includes(before),
  );
  if (told)
    told.text = told.text.startsWith(ANNOUNCED)
      ? ANNOUNCED + verdict
      : told.text.replace(before, verdict);
}

/**
 * The Storyteller names the side that won and the Travelers who win with it,
 * or the Jester, who wins alone; a Traveler the command does not name wins by
 * the rules. While the game runs this ends it. After the end it corrects the
 * result, which then stands as if it had been announced that way: votes for
 * the MVP stay, and the recap tells one ending.
 */
export function announceWinner(g: Game, c: Command, now: number): string {
  const side = clean(c.winner);
  const jester = side === 'jester' && rulesFor(g).jester?.(g);
  requireThat(
    jester || ['good', 'evil'].includes(side),
    'Choose a winning team.',
  );
  const correcting = g.phase === 'ended';
  requireThat(
    !correcting || winningSide(g.winner),
    'This game was canceled, so nobody won it.',
  );
  const before = `${winnerSentence(g.winner)}.`;
  if (jester) rulesFor(g).crownJester!(g, jester);
  else announceSide(g, c, side, now);
  const verdict = `${winnerSentence(g.winner)}.`;
  if (!correcting) {
    setPhase(g, 'ended', now);
    return ANNOUNCED + verdict;
  }
  retell(g, before, verdict);
  return `Correct the winner. ${verdict}`;
}
