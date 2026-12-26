import { rng, shuffle } from '../random.ts';
import type { CaseScope, Clue, GridState, Triple } from '../types.ts';
import {
  drawCards,
  drawScope,
  failed,
  left,
  minimalSet,
  ofKind,
  reasoning,
  varied,
  wording,
} from './case.ts';
import type { GridDifficulty, GridGenerationOptions } from './generator.ts';
import { type Card, MAKERS, makeCard } from './makers.ts';
import { type R, pick } from './prose.ts';
import {
  type Space,
  type World,
  compile,
  space,
  toTriples,
  worldOf,
} from './solver.ts';
import { CLUES_PER_PLAYER } from './vocabulary.ts';
// ---------------------------------------------------------------------------
// The Night Rite's case: five suspects, and clues dealt to a team
// ---------------------------------------------------------------------------
/**
 * Which level's clue kinds each night difficulty uses, and the least share of
 * the answers a clue leaves open. Weaker clues need more reasoning.
 */
const NIGHTS = {
  easy: { level: 3, floor: 0.08, rounds: 1 },
  standard: { level: 5, floor: 0.15, rounds: 2 },
  hard: { level: 6, floor: 0.25, rounds: 4 },
} as const;
/** The sets of clues topped up to a full deal and graded once more. */
const FINALISTS = 12;
const TRIES = 40;

/** Clues that add little, of the kinds the set has least, up to `size`. */
function topUp(set: Card[], pool: Card[], size: number) {
  const cards = [...set],
    spare = pool
      .filter((card) => !set.includes(card) && card.pattern !== 'direct')
      .sort((a, b) => b.count - a.count);
  while (cards.length < size && spare.length) {
    const fewest = Math.min(
      ...spare.map((card) => ofKind(cards, card.pattern)),
    );
    const next = spare.findIndex(
      (card) => ofKind(cards, card.pattern) === fewest,
    );
    cards.push(...spare.splice(next, 1));
  }
  return cards;
}
export type VigilCase = {
  scope: CaseScope;
  solution: Triple[];
  /** Each player's clues, in the order they open. */
  hands: Card[][];
  difficulty: GridDifficulty;
};
type Draft = VigilCase & { within: Space; miss: number };

/** Clues in hands of four, none of which gives the answer on its own. */
function dealHands(r: R, cards: Card[], within: Space) {
  for (let i = 0; i < 20; i++) {
    const order = shuffle(cards, r);
    const hands = Array.from(
      { length: cards.length / CLUES_PER_PLAYER },
      (_, player) =>
        order.slice(player * CLUES_PER_PLAYER, (player + 1) * CLUES_PER_PLAYER),
    );
    if (hands.every((hand) => left(hand, within) > 1)) return hands;
  }
  return null;
}
function draftCase(
  r: R,
  players: number,
  options: GridGenerationOptions,
): Draft | null {
  const night = NIGHTS[options.difficulty ?? 'hard'],
    target = options.targetRounds ?? night.rounds,
    size = players * CLUES_PER_PLAYER;
  const within = space(drawScope(r, 5)),
    answer = pick(r, within.worlds),
    pool = drawCards(r, answer, within, night.level, night.floor);
  const sets = Array.from({ length: options.candidateCount ?? 40 }, () =>
    minimalSet(r, pool, within),
  )
    .filter((cards): cards is Card[] => !!cards && cards.length <= size)
    .map((cards) => ({ cards, graded: reasoning(cards, within) }))
    .filter(({ graded }) => !graded.stalled)
    // Topping a set up only makes it easier, so the hardest go first.
    .sort((a, b) =>
      target > 2
        ? b.graded.steps - a.graded.steps
        : a.graded.steps - b.graded.steps,
    );
  let best: Draft | null = null;
  for (const { cards: set } of sets.slice(0, FINALISTS)) {
    const cards = topUp(set, pool, size);
    if (cards.length < size || !varied(cards)) continue;
    const graded = reasoning(cards, within),
      miss = Math.abs(graded.rounds - target);
    if (graded.stalled || (best && miss >= best.miss)) continue;
    const hands = dealHands(r, cards, within);
    if (hands)
      best = {
        within,
        scope: within.scope,
        solution: toTriples(answer),
        hands,
        difficulty: graded,
        miss,
      };
  }
  return best;
}
/** A case for `players` players: together their clues leave one answer. */
export function makeVigilCase(
  seed: string,
  players: number,
  options: GridGenerationOptions = {},
): VigilCase & { within: Space } {
  const r = rng(seed);
  for (let i = 0; i < TRIES; i++) {
    const draft = draftCase(r, players, options);
    if (draft) return draft;
  }
  throw failed();
}
/** The answer with two suspects, or what two of them were doing, swapped. */
function nearby(r: R, answer: World, { places, scene }: CaseScope) {
  const rows = toTriples(answer);
  const [a, b] = shuffle(places, r)
    .slice(0, 2)
    .map((place) => rows.find((row) => row.location === place)!);
  const kind =
    r() < 0.5 || a.location === scene || b.location === scene
      ? 'character'
      : 'activity';
  [a[kind], b[kind]] = [b[kind], a[kind]];
  return worldOf(rows);
}
/**
 * A lie that reads like any other clue: true of a nearby answer, false of the
 * real one. Its holder knows it is one, so it may not complete their own hand.
 */
function forgedCard(r: R, solution: Triple[], hand: Card[], within: Space) {
  const answer = worldOf(solution),
    kinds = Object.keys(MAKERS).filter((kind) => kind !== 'direct');
  let last: Card | undefined;
  for (let i = 0; i < 400; i++) {
    const card = makeCard(
      r,
      nearby(r, answer, within.scope),
      pick(r, kinds),
      within,
    );
    if (!card || compile(card.logic)(answer)) continue;
    last = card;
    const opposite = { ...card, bits: card.bits.map((word) => ~word) };
    if (left([...hand, opposite], within) > 1) return card;
  }
  if (!last) throw failed();
  return last;
}
/** The state of a vigil's case as the Night Rite deals it. */
export function dealCase(
  seed: string,
  members: string[],
  evil: string[],
  opensNight: number,
  forgedCount = 1,
  options?: GridGenerationOptions,
): GridState {
  const r = rng(`${seed}:deal`),
    word = wording(r);
  const { scope, solution, hands, within } = makeVigilCase(
    seed,
    members.length,
    options,
  );
  const clues: Clue[] = hands.flatMap((hand, player) =>
    hand.map((card, i) => ({
      id: `true-${player * CLUES_PER_PLAYER + i}`,
      logic: card.logic,
      pattern: card.pattern,
      text: word(card),
      holder: members[player],
      // Two on the Rite's first night, then one more on each of the next two.
      revealNight: opensNight + Math.max(0, i - 1),
    })),
  );
  for (const holder of evil) {
    const hand = [...hands[members.indexOf(holder)]];
    for (let i = 0; i < forgedCount; i++) {
      const card = forgedCard(r, solution, hand, within);
      hand.push({ ...card, bits: card.bits.map((word) => ~word) });
      clues.push({
        id: `forged-${holder}-${i}`,
        holder,
        logic: card.logic,
        pattern: card.pattern,
        text: word(card),
        revealNight: opensNight,
        forged: true,
      });
    }
  }
  return {
    type: 'grid',
    scope,
    solution,
    clues,
    placements: {},
    submissions: {},
  };
}
