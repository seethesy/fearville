// The Quasar: once per game, at night, they learn who every player visited.
import type { CardPart, Command, Game, Player } from '../types.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { requireThat } from '../engine/shared.ts';
import { listed } from '../listed.ts';
import { requireSettled } from '../rules/answers.ts';
import {
  clean,
  enforce,
  hms,
  seats,
  ST,
  type Ledger,
} from '../rules/shared.ts';
import { answerPart, words } from '../message-card.ts';
import { visitPair } from '../night-answers.ts';
import { usedTonight } from './used.ts';

/** What an answer with no visits at all is sent as. */
export const NO_VISITS = 'none';

/**
 * Tonight's visits as they landed, each once, by the visitor's seat. One a
 * Nightmare turned back onto its own visitor is no visit to anyone, and
 * hidden visits don't show.
 */
export function visitsTonight(g: Game): string[] {
  const went = new Set(
    hms(g)
      .visits.filter((v) => !v.hidden && v.from !== v.to)
      .map((v) => visitPair(v.from, v.to)),
  );
  const ids = [...seats(g).map((p) => p.id), ST];
  return ids.flatMap((from) =>
    ids.map((to) => visitPair(from, to)).filter((pair) => went.has(pair)),
  );
}

type Report = {
  rows: { from: Player | null; to: Player[] }[];
  home: Player[];
};
/** Visits in seat order, and everyone else alive as having visited nobody. A
 * visitor of null is the Storyteller's own ability. */
function reportOf(g: Game, pairs: readonly string[]): Report {
  const all = seats(g);
  const rows = [...all, null]
    .map((from) => ({
      from,
      to: all.filter((q) => pairs.includes(visitPair(from?.id ?? ST, q.id))),
    }))
    .filter((row) => row.to.length);
  return {
    rows,
    home: all.filter((p) => p.alive && !rows.some((row) => row.from === p)),
  };
}

/** The visits an answer names, or null for one that isn't a list of them. */
function parsed(g: Game, given: string): string[] | null {
  if (given === NO_VISITS) return [];
  const pairs = given.split(';');
  const known = (id: string) => id === ST || g.players.some((p) => p.id === id);
  return pairs.every((pair) => {
    const [from, to, more] = pair.split('>');
    return to && !more && from !== to && known(from) && known(to);
  })
    ? pairs
    : null;
}

const namesOf = (players: Player[]) => players.map((p) => p.name);
const visitor = (from: Player | null) => from?.name ?? 'An unseen visitor';

export function resolveQuasar(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send, once, holder } = context;
  if (!usedTonight(c, context, 'Quasar')) {
    context.came?.({ answer: 'Not used' });
    const text = 'You save your ability for another night.';
    send(text, [words(text)], ['Passed', [answerPart('Passed')]]);
    return 'Quasar passed.';
  }
  requireThat(!spent(holder), 'The Quasar has already used their ability.');
  const truth = visitsTonight(g);
  const given = clean(c.info, 8000);
  requireSettled(g, p, fine, given);
  const told = given ? parsed(g, given) : truth;
  requireThat(told, 'Choose who each player is said to have visited.');
  const same =
    told!.length === truth.length &&
    truth.every((pair) => told!.includes(pair));
  enforce(!fine || same, 'This differs from the calculated information.', c);
  once();
  const { rows, home } = reportOf(g, told!);
  context.came?.({
    answer: `${rows.length} player${rows.length === 1 ? '' : 's'} visited someone`,
    untrue: !same,
  });
  const lines = rows.map(
    (row) => `${visitor(row.from)} visited ${listed(namesOf(row.to))}.`,
  );
  if (home.length) lines.push(`Visited nobody: ${namesOf(home).join(', ')}.`);
  const part: CardPart = {
    kind: 'visits',
    visits: rows.map((row) => ({
      from: visitor(row.from),
      to: namesOf(row.to),
    })),
    nobody: namesOf(home),
  };
  const text = lines.join('\n');
  send(text, [part], [text, [part]]);
  return `Quasar learns who visited whom tonight: ${lines.join(' ')}`;
}

/** Whether a Quasar has used the ability. A game saved with one of two checks
 * used counts it as spent. */
export const spent = (p: Ledger) => p.used || !!p.uses;
