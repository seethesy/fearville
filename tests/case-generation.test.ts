import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  ACTIVITIES,
  CASE_LEVELS,
  CHARACTERS,
  KILLING,
  LOCATIONS,
  clueHolds,
  compile,
  dealCase,
  difficulty,
  generateGrid,
  makeCase,
  openStreet,
  solveGrid,
  space,
  validPlacements,
  validTriples,
} from '../lib/rite/grid.ts';
import { bits } from '../lib/rite/grid/solver.ts';
import {
  DEFAULT_GENERATION,
  nightProfile,
} from '../lib/rite/generation-settings.ts';
import { createPuzzle, puzzleRequest } from '../lib/rite/puzzle.ts';
import type { CaseScope, Ent, Logic } from '../lib/rite/types.ts';

type Level = 1 | 2 | 3 | 4 | 5 | 6;
const ROOM_LEVELS: readonly Level[] = [1, 2, 3, 4, 5, 6];
const defaults = { revision: 0, settings: DEFAULT_GENERATION };
const dealt = (seed: string, level: Level) =>
  makeCase(seed, level, DEFAULT_GENERATION.levels[level].grid);
const night = nightProfile(defaults)!;
const hard = { ...night.grid, difficulty: night.difficulty };

function mentioned(l: Logic): Ent[] {
  switch (l.t) {
    case 'is':
    case 'not':
    case 'rel':
      return [l.a, l.b];
    case 'oneOf':
    case 'none':
      return [l.a, ...l.bs];
    case 'set':
      return [...l.as, ...l.bs];
    case 'distinct':
      return l.es;
    case 'at':
      return [l.a];
    default:
      return [...mentioned(l.p), ...mentioned(l.q)];
  }
}
/** The names a clue may not use: everyone and everything not in the case. */
const outsiders = (scope: CaseScope) => [
  ...CHARACTERS.filter((_, id) => !scope.suspects.includes(id)),
  ...LOCATIONS.filter((_, id) => !scope.places.includes(id)),
];
/** Everything a dealt case promises; returns its reasoning steps. */
function checkCase(seed: string, level: Level) {
  const { scope, solution, cards, difficulty } = dealt(seed, level);
  const { size, clues } = CASE_LEVELS[level];
  const name = `level ${level}, ${seed}`;
  for (const part of [scope.suspects, scope.places, scope.activities])
    assert.equal(new Set(part).size, size, name);
  assert.ok(
    scope.places.every((place, i) => place === scope.places[0] + i),
    `${name}: the places stand side by side`,
  );
  assert.ok(scope.activities.includes(KILLING), name);
  assert.ok(validTriples(solution, scope), name);
  assert.ok(cards.length <= clues, name);
  const within = space(scope);
  assert.deepEqual(solveGrid(cards, 2, within), [solution], name);
  for (const card of cards) {
    assert.ok(clueHolds(solution, card), name);
    const rest = cards.filter((other) => other !== card);
    assert.equal(solveGrid(rest, 2, within).length, 2, `${name}: spare clue`);
    const alike = cards.filter(({ pattern }) => pattern === card.pattern);
    assert.ok(alike.length <= cards.length / 2, `${name}: too much alike`);
    for (const { cat, id } of mentioned(card.logic))
      assert.ok(
        (cat === 'character'
          ? scope.suspects
          : cat === 'location'
            ? scope.places
            : scope.activities
        ).includes(id),
        `${name}: a clue about something else`,
      );
  }
  assert.equal(difficulty.stalled, false, `${name}: needs a guess`);
  return difficulty.steps;
}
function checkLevels(seeds: number) {
  let before = 0;
  for (const level of ROOM_LEVELS) {
    let steps = 0;
    for (let i = 0; i < seeds; i++) steps += checkCase(`case-${i}`, level);
    assert.ok(
      steps / seeds > before,
      `level ${level} takes ${steps / seeds} steps, the one before ${before}`,
    );
    before = steps / seeds;
  }
}
void test('every level deals cases of its size with one answer, no spare clue and no guess', () =>
  checkLevels(25));
void test('500 cases of every level keep their promises, each level harder than the last [slow]', () =>
  checkLevels(500));

const SAID: Record<number, RegExp> = {
  5: /paint|easel/,
  6: /fish|cast a line/,
  7: /\bbak|oven/,
  8: /\bsing|song|\bnote\b/,
  9: /\bwrit|\bpen\b/,
  10: /knit|wool/,
  11: /stargaz|stars/,
  12: /sweep|broom/,
  13: /chess/,
  14: /\btea\b/,
  15: /kill/,
};
void test('a case’s words name only what is in it, and repeat nothing', () => {
  for (const level of ROOM_LEVELS)
    for (let i = 0; i < 40; i++) {
      const { grid } = createPuzzle(
        { pattern: 'grid', level, seed: `words-${i}`, edition: 2 },
        defaults,
      );
      const { scope, clues } = grid!;
      assert.equal(new Set(clues.map((clue) => clue.text)).size, clues.length);
      for (const { text } of clues) {
        assert.match(text, /^[A-Z].*[.]$/);
        assert.doesNotMatch(text, /undefined|was the was|blood/);
        for (const name of outsiders(scope!))
          assert.ok(!text.includes(name), `${text} names the ${name}`);
        for (const [id, said] of Object.entries(SAID))
          if (!scope!.activities.includes(Number(id)))
            assert.doesNotMatch(text, said);
      }
    }
});
void test('the killing and the other activities come up in every way', () => {
  const seen = new Set<number>(),
    scenes = new Set<number>();
  for (let i = 0; i < 80; i++) {
    const { scope } = dealt(`draw-${i}`, 4);
    scope.activities.forEach((id) => seen.add(id));
    scenes.add(scope.scene!);
  }
  assert.equal(seen.size, ACTIVITIES.length);
  assert.equal(scenes.size, LOCATIONS.length);
});

const members = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
/** What the riddles before the cases asked, over the same 200 seeds. */
const EARLIER_ROUNDS = { 2: 3, 3: 2.965, 4: 2.71 } as const;
function checkDeals(seeds: number) {
  for (const n of [2, 3, 4] as const) {
    let rounds = 0;
    for (let i = 0; i < seeds; i++) {
      const team = members(n);
      const deal = () => dealCase(`night-${i}`, team, ['p0'], 2, 2, hard);
      const { scope, solution, clues } = deal();
      const within = space(scope!),
        fair = clues.filter((clue) => !clue.forged),
        forged = clues.filter((clue) => clue.forged);
      assert.equal(scope!.suspects.length, 5);
      assert.deepEqual(solveGrid(fair, 2, within), [solution]);
      assert.equal(new Set(clues.map((clue) => clue.text)).size, clues.length);
      assert.ok(fair.every((clue) => clueHolds(solution, clue)));
      assert.equal(forged.length, 2);
      assert.ok(forged.every((clue) => !clueHolds(solution, clue)));
      for (const id of team) {
        const own = fair.filter((clue) => clue.holder === id);
        assert.deepEqual(
          own.map((clue) => clue.revealNight),
          [2, 2, 3, 4],
        );
        // Even one who knows which of their clues are lies.
        const lies = forged
          .filter((clue) => clue.holder === id)
          .map((clue) => clue.logic!);
        const open = solveGrid(own, 20_000, within).filter((answer) =>
          lies.every((logic) => !clueHolds(answer, { logic })),
        );
        assert.ok(open.length > 1, `deal-${i}: ${id} can solve it alone`);
      }
      if (!i) assert.deepEqual(deal(), { ...deal(), scope, solution, clues });
      const taken = difficulty(
        fair.map((clue) => bits(compile(clue.logic!), within)),
        within,
      );
      assert.equal(taken.stalled, false);
      rounds += taken.rounds;
    }
    assert.ok(
      rounds / seeds >= EARLIER_ROUNDS[n],
      `${n} players: ${rounds / seeds} rounds`,
    );
  }
}
void test('a vigil shares out four true clues each, as hard as the riddles were, and nobody can solve it alone', () =>
  checkDeals(12));
void test('200 vigils of every size are as hard as the riddles were, and nobody can solve one alone [slow]', () =>
  checkDeals(200));

void test('the killing cannot be moved, and nothing from outside the case can be placed', () => {
  const { scope, solution } = dealt('placing', 1);
  const scene = scope.scene!;
  const start = openStreet(scope);
  assert.ok(validPlacements(start, scope));
  assert.equal(start[scene].activity, KILLING);
  const change = (place: number, to: Partial<(typeof start)[number]>) =>
    start.map((row) => (row.location === place ? { ...row, ...to } : row));
  const suspect = scope.suspects[0],
    stranger = [0, 1, 2, 3, 4].find((id) => !scope.suspects.includes(id))!,
    elsewhere = [0, 1, 2, 3, 4].find((id) => !scope.places.includes(id))!,
    activity = scope.activities[0],
    unused = Array.from({ length: KILLING }, (_, id) => id).find(
      (id) => !scope.activities.includes(id),
    )!,
    free = scope.places.find((place) => place !== scene)!;
  assert.ok(validPlacements(change(free, { character: suspect }), scope));
  assert.ok(validPlacements(change(free, { activity }), scope));
  for (const refused of [
    change(scene, { activity: -1 }),
    change(scene, { activity }),
    change(free, { activity: KILLING }),
    change(free, { character: stranger }),
    change(free, { activity: unused }),
    change(elsewhere, { character: suspect }),
    openStreet(),
  ])
    assert.equal(validPlacements(refused, scope), false);
  const moved = solution.map((row) => ({ ...row }));
  const other = moved.find((row) => row.activity !== KILLING)!,
    killer = moved.find((row) => row.activity === KILLING)!;
  [other.activity, killer.activity] = [killer.activity, other.activity];
  assert.equal(validTriples(moved, scope), false);
});

void test('a replay link from before the cases opens the riddle it always did', () => {
  const link = { pattern: 'grid', level: 6, seed: 'moonlit', revision: 0 };
  const old = createPuzzle(puzzleRequest(link), defaults);
  assert.equal(old.edition, undefined);
  assert.equal(old.grid!.scope, undefined);
  const request = puzzleRequest({ ...link, edition: 2 });
  const today = createPuzzle(request, defaults);
  assert.equal(today.edition, 2);
  assert.deepEqual(today, createPuzzle(request, defaults));
  assert.notDeepEqual(today.grid!.clues, old.grid!.clues);
  assert.throws(() => puzzleRequest({ ...link, edition: 3 }), /newer version/);
  // Every word of them, at each difficulty and team size.
  const hash = createHash('sha256');
  for (const difficulty of ['easy', 'standard', 'hard', undefined] as const)
    for (const n of [2, 3, 4])
      hash.update(
        JSON.stringify(
          generateGrid('old-0', members(n), ['p0'], 2, 2, {
            difficulty,
            candidateCount: 12,
          }),
        ),
      );
  assert.equal(
    hash.digest('hex'),
    '72fe596ade4e78cae0f37a60e2524f9d11e1079c4ed8b2e2d3da749bf526c160',
  );
});
