// The Dreameater: any number of guesses a night, each one a visit. Everyone
// guessed right dies, and the third wrong guess of the game kills the
// Dreameater.
import type { ResolveAbilityContext } from '../engine/script.ts';
import { person, requireThat } from '../engine/shared.ts';
import { listed } from '../listed.ts';
import { words } from '../message-card.ts';
import { fearedVisits } from '../rules/feared-visits.ts';
import { enqueueDeath, visit } from '../rules/night.ts';
import { clean, fearUntilDawn, roleName } from '../rules/shared.ts';
import { role, type Command, type Game } from '../types.ts';
import { vayuSends } from './vayu.ts';

export const MISSES = 3;

/** The guesses a night step carries: fields `g1player` and `g1role`, and so
 * on. A row left empty is no guess. */
function guessesOf(g: Game, c: Command) {
  const rows = Object.keys(c)
    .flatMap((key) => /^g(\d+)(?:player|role)$/.exec(key)?.[1] ?? [])
    .map(Number);
  const guesses = [...new Set(rows)]
    .sort((a, b) => a - b)
    .map((n) => ({
      player: clean(c[`g${n}player`]),
      role: clean(c[`g${n}role`]),
    }))
    .filter((x) => x.player || x.role);
  requireThat(
    guesses.every(
      (x) => g.players.some((p) => p.id === x.player) && role(x.role),
    ),
    'Each guess needs a player and a character.',
  );
  requireThat(
    new Set(guesses.map((x) => x.player)).size === guesses.length,
    'Guess each player once.',
  );
  return guesses;
}

export function resolveDreameater(
  g: Game,
  c: Command,
  { p, r, fine, send, isST, came }: ResolveAbilityContext,
): string {
  const guesses = guessesOf(g, c);
  if (!guesses.length) {
    came?.({ answer: 'No guess' });
    send('You make no guess tonight.', [words('You make no guess tonight.')]);
    return 'Dreameater made no guess.';
  }
  came?.({
    to: guesses.map((x) => x.player),
    answer: guesses.map((x) => roleName(x.role)).join(', '),
  });
  // Right or wrong, works or not: every guess is a visit, and counts for the
  // player it reaches.
  const reached = guesses.map((x) => ({
    ...x,
    player: vayuSends(g, p, r, x.player)?.id ?? x.player,
  }));
  for (const x of reached) visit(g, p.id, x.player, 'dreameater');
  const told =
    guesses.length === 1
      ? 'Your guess is recorded.'
      : 'Your guesses are recorded.';
  send(told, [words(told)]);
  const feared = fearedVisits(g, p, r).some((f) =>
    reached.some((x) => x.player === f.target),
  );
  if (feared) fearUntilDawn(g, p);
  if (!fine || feared)
    return 'Dreameater is impaired: the guesses have no effect.';
  const says = ({ player, role }: (typeof guesses)[number]) =>
    `${person(g, player).name} as the ${roleName(role)}`;
  const isRight = (x: (typeof guesses)[number]) =>
    person(g, x.player).role === x.role;
  const right = reached.filter(isRight);
  const wrong = reached.filter((x) => !isRight(x));
  for (const x of right) enqueueDeath(g, x.player, 'Dreameater');
  const misses = (isST ? 0 : (p.misses ?? 0)) + wrong.length;
  // A right guess never costs a Wukong who outlived the third wrong one.
  const dies = !isST && !!wrong.length && misses >= MISSES;
  if (wrong.length && !isST) p.misses = misses;
  // Last in the queue: tonight's other deaths are settled before it.
  if (dies)
    enqueueDeath(g, p.id, 'Dreameater’s third wrong guess', {
      // Nothing saves a Dreameater from it. Wukong's extra lives do.
      certain: p.role !== 'wukong',
    });
  return [
    right.length && `Dreameater guesses right: ${listed(right.map(says))}.`,
    wrong.length &&
      `Dreameater guesses wrong: ${listed(wrong.map(says))} (${misses} in the game).`,
    dies &&
      (misses > MISSES
        ? 'That is one more than three, so they die.'
        : 'That is the third, so the Dreameater dies.'),
  ]
    .filter(Boolean)
    .join(' ');
}
