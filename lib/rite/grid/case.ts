import { UserError } from '../../http/response.ts';
import { rng, shuffle } from '../random.ts';
import type { CaseScope, GridState, Triple } from '../types.ts';
import { difficulty } from './difficulty.ts';
import type { GridDifficulty } from './generator.ts';
import { type Card, drawMaker, makeCard } from './makers.ts';
import { type R, pick, render } from './prose.ts';
import {
  type Space,
  type World,
  and,
  every,
  popcount,
  space,
  toTriples,
} from './solver.ts';
import { CHARACTERS, KILLING, LOCATIONS, PASTIMES } from './vocabulary.ts';
// ---------------------------------------------------------------------------
// Cases: some of the suspects, places side by side, and one killing
// ---------------------------------------------------------------------------
type CaseLevel = {
  /** How many suspects, places and activities. */
  size: 3 | 4 | 5;
  /** The most clues a case may need. */
  clues: number;
  /** Clue kinds the levels before it do not have. */
  kinds: string[];
  /** How far apart on the street a clue may put two suspects. */
  relations: string[];
  /** The reasoning steps a case is chosen for (`difficulty`). */
  steps: number;
};
/** What each level of the Puzzle Room deals: the one place it is set. */
export const CASE_LEVELS: Record<number, CaseLevel> = {
  1: {
    size: 3,
    clues: 4,
    kinds: ['direct', 'negative', 'eitherOr', 'neitherNor', 'relational'],
    relations: ['next'],
    steps: 3,
  },
  2: {
    size: 3,
    clues: 4,
    kinds: ['crossCategory', 'compound'],
    relations: ['apart'],
    steps: 5,
  },
  3: {
    size: 4,
    clues: 6,
    kinds: ['setMembership', 'exclusivePair'],
    relations: ['west'],
    steps: 7,
  },
  4: {
    size: 4,
    clues: 6,
    kinds: ['oneOfThree', 'threeWay'],
    relations: ['westBy', 'gap'],
    steps: 10,
  },
  5: {
    size: 5,
    clues: 8,
    kinds: ['exclusiveOr', 'street'],
    relations: [],
    steps: 13,
  },
  6: { size: 5, clues: 8, kinds: ['conditional'], relations: [], steps: 18 },
};
/** Everything a level's clues may use: its own and what came before. */
const upTo = (level: number) => {
  const levels = Object.entries(CASE_LEVELS)
    .filter(([own]) => Number(own) <= level)
    .map(([, own]) => own);
  return {
    kinds: levels.flatMap((own) => own.kinds),
    relations: levels.flatMap((own) => own.relations),
  };
};
export type CaseTuning = {
  /** How many sets of clues are weighed against each other. */
  candidateCount: number;
  /** The Puzzle Room's steps are multiplied by this. */
  effort?: number;
};
type Case = {
  scope: CaseScope;
  solution: Triple[];
  cards: Card[];
  difficulty: GridDifficulty;
};

export function drawScope(r: R, size: number): CaseScope {
  const first = Math.floor(r() * (LOCATIONS.length - size + 1));
  const places = Array.from({ length: size }, (_, i) => first + i);
  const draw = (from: number[], n: number) =>
    shuffle(from, r)
      .slice(0, n)
      .sort((a, b) => a - b);
  return {
    suspects: draw(
      CHARACTERS.map((_, id) => id),
      size,
    ),
    places,
    activities: [...draw(PASTIMES, size - 1), KILLING],
    scene: pick(r, places),
  };
}
/** Clues true of `answer`, no two alike, that each leave much open. */
export function drawCards(
  r: R,
  answer: World,
  within: Space,
  level: number,
  floor: number,
) {
  const { kinds, relations } = upTo(level),
    least = floor * within.worlds.length;
  const cards = new Map<string, Card>();
  for (let i = 0; i < 700 && cards.size < 140; i++) {
    const card = makeCard(r, answer, drawMaker(r, kinds), within);
    if (
      card &&
      card.count >= least &&
      (card.logic.t !== 'rel' || relations.includes(card.logic.r))
    )
      cards.set(card.key, card);
  }
  return [...cards.values()];
}
export const left = (cards: Card[], within: Space) =>
  popcount(cards.reduce((live, card) => and(live, card.bits), every(within)));
/** Clues that leave one answer together, and more without any one of them. */
export function minimalSet(r: R, cards: Card[], within: Space) {
  let live = every(within),
    open = popcount(live);
  const chosen: Card[] = [];
  for (const card of shuffle(cards, r)) {
    const next = and(live, card.bits),
      rest = popcount(next);
    if (rest === open) continue;
    chosen.push(card);
    live = next;
    open = rest;
    if (open === 1) break;
  }
  if (open !== 1) return null;
  return shuffle(chosen, r).reduce((set, card) => {
    const rest = set.filter((other) => other !== card);
    return left(rest, within) === 1 ? rest : set;
  }, chosen);
}
export const ofKind = (cards: Card[], pattern: string) =>
  cards.filter((card) => card.pattern === pattern).length;
/** At most half the clues of one kind, and one that simply gives an answer. */
export const varied = (cards: Card[]) =>
  ofKind(cards, 'direct') <= 1 &&
  cards.every((card) => ofKind(cards, card.pattern) <= cards.length / 2);
const kindsIn = (cards: Card[]) =>
  new Set(cards.map((card) => card.pattern)).size;
export const reasoning = (cards: Card[], within: Space) =>
  difficulty(
    cards.map((card) => card.bits),
    within,
  );
const TRIES = 40;
export const failed = () =>
  new UserError('Could not put a case together. Try again.');

/** A Puzzle Room case: every clue is needed, and none has to be guessed. */
export function makeCase(
  seed: string,
  level: number,
  { candidateCount, effort = 1 }: CaseTuning = { candidateCount: 40 },
): Case {
  const r = rng(seed),
    { size, clues, steps } = CASE_LEVELS[level],
    target = steps * effort;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const within = space(drawScope(r, size)),
      answer = pick(r, within.worlds),
      pool = drawCards(r, answer, within, level, 0);
    let best: {
      cards: Card[];
      difficulty: GridDifficulty;
      miss: number;
    } | null = null;
    for (let i = 0; i < candidateCount; i++) {
      const cards = minimalSet(r, pool, within);
      if (!cards || cards.length > clues || !varied(cards)) continue;
      const graded = reasoning(cards, within);
      if (graded.stalled) continue;
      const miss =
        Math.abs(graded.steps - target) - Math.min(kindsIn(cards), 6) * 0.1;
      if (!best || miss < best.miss) best = { cards, difficulty: graded, miss };
    }
    if (best)
      return {
        scope: within.scope,
        solution: toTriples(answer).filter(Boolean),
        cards: best.cards,
        difficulty: best.difficulty,
      };
  }
  throw failed();
}

/** Each clue's words, no two the same. */
export function wording(r: R) {
  const texts = new Set<string>();
  return ({ logic, form }: Pick<Card, 'logic' | 'form'>) => {
    let text = render(r, logic, form);
    for (let i = 0; i < 20 && texts.has(text); i++)
      text = render(r, logic, form);
    texts.add(text);
    return text;
  };
}
/** The Puzzle Room's case, with every clue open from the start. */
export function roomCase(
  seed: string,
  level: number,
  tuning?: CaseTuning,
): Pick<GridState, 'clues' | 'solution'> & { scope: CaseScope } {
  const { scope, solution, cards } = makeCase(seed, level, tuning),
    word = wording(rng(`${seed}:words`));
  return {
    scope,
    solution,
    clues: cards.map((card, i) => ({
      id: `clue-${i + 1}`,
      logic: card.logic,
      pattern: card.pattern,
      text: word(card),
      holder: '',
      revealNight: 0,
    })),
  };
}
