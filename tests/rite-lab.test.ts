// The Alchemist's Laboratory as its players meet it: the goal, the locked
// vial, a vial's spoken name, and a vigil's laboratory on the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { beginNight } from '../lib/game/engine.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { DEFAULT_CONFIG, type LabState, type Vial } from '../lib/rite/types.ts';
import { configureRite, resolveRite, riteAction } from '../lib/rite/engine.ts';
import {
  generateLab,
  labSolved,
  pour,
  solveLab,
  vialLocked,
  type Pour,
} from '../lib/rite/lab.ts';
import {
  lockNotice,
  pourNotice,
  sameShelves,
  tapVial,
  vialName,
} from '../lib/rite/vials.ts';
import { rng, shuffle } from '../lib/rite/random.ts';
import { riteView } from '../lib/rite/view.ts';

/** Vials a, b, c… of these layers, bottom first. */
const shelves = (layers: number[][], units?: number): Vial[] =>
  layers.map((own, i) => ({
    id: 'abcdefghijkl'[i],
    shape: i % 7,
    layers: own,
    ...(units ? { units } : {}),
  }));
const layersOf = (vials: Vial[]) => vials.map((vial) => vial.layers);

/** A game on night 2 whose one vigil works these shelves. */
function labGame(vials: Vial[]) {
  const g = newGame('RITE', 'Host');
  g.gameStartedAt = 1;
  g.players = Array.from({ length: 6 }, (_, i) => ({
    ...newPlayer(`Player ${i}`, i + 1),
    id: `p${i}`,
    role: i === 5 ? 'monster' : 'vigilante',
    shown: i === 5 ? 'monster' : 'vigilante',
  }));
  configureRite(g, {
    action: 'configureRite',
    config: { ...DEFAULT_CONFIG, enabled: true, patterns: ['lab'] },
    redeal: true,
  });
  const lab: LabState = {
    type: 'lab',
    vials,
    original: structuredClone(vials),
    nightStart: structuredClone(vials),
    par: 1,
    distance: 1,
    solved: false,
    history: [],
  };
  g.rite!.prepared = Object.fromEntries(
    g.rite!.plans.map((p) => [
      `${p.id}:${p.kind}:${p.members.length}`,
      structuredClone(lab),
    ]),
  );
  beginNight(g, 100);
  beginNight(g, 200);
  return g;
}
const vigil = (g: Game) => {
  const squad = g.rite!.squads[0],
    state = squad.state as LabState,
    turn = state.turn!;
  return {
    squad,
    state,
    turn,
    player: turn.order[turn.cursor % turn.order.length],
  };
};
const act = (g: Game, action: string, payload = {}, now = 200) =>
  riteAction(
    g,
    { id: vigil(g).player, host: false },
    {
      action,
      epoch: g.rite!.epoch,
      night: g.night,
      turn: vigil(g).turn.token,
      ...payload,
    },
    now,
  );
const pourAs = (g: Game, move: Pour) => act(g, 'riteLabPour', { ...move });
const seen = (g: Game, id: string) => {
  const view = riteView(g, { id, host: false }, 200);
  assert.ok(view && !view.host && view.puzzle);
  return view.puzzle;
};

void test('separated liquids are not solved while one sits in two vials; joining it solves the lab', () => {
  const split = shelves([[0, 0, 0, 0], [1, 1], [1, 1], []]);
  assert.equal(labSolved(split), false);
  assert.deepEqual(solveLab(split)?.length, 1);
  assert.equal(labSolved(pour(split, { from: 'b', to: 'c' })!), true);

  const g = labGame(split);
  assert.equal(vigil(g).state.solved, false);
  assert.equal(pourAs(g, { from: 'b', to: 'c' }), 'Your pour was recorded.');
  const { state, squad } = vigil(g);
  assert.equal(state.solved, true);
  assert.equal(seen(g, squad.members[0]).phase, 'done');
});

void test('the server refuses a pour from a locked vial and changes nothing', () => {
  const g = labGame(shelves([[0, 0, 0, 0], [1, 1], [1, 1], []]));
  const before = structuredClone(vigil(g).state);
  for (const to of ['b', 'd'])
    assert.throws(() => pourAs(g, { from: 'a', to }), /could not be completed/);
  // Full, so nothing pours into it either.
  assert.throws(() => pourAs(g, { from: 'b', to: 'a' }), /could not be/);
  assert.deepEqual(vigil(g).state, before);
});

void test('an undo unlocks the vial its pour had filled', () => {
  const g = labGame(shelves([[0, 1, 1], [1, 1], [0, 0, 0], []]));
  pourAs(g, { from: 'a', to: 'b' });
  assert.ok(vialLocked(vigil(g).state.vials[1]));
  const { squad, player } = vigil(g);
  act(g, 'riteLabCall', { kind: 'undo' });
  const vote = vigil(g).turn.vote!;
  for (const id of squad.members.filter((member) => member !== player))
    riteAction(
      g,
      { id, host: false },
      {
        action: 'riteLabBallot',
        epoch: g.rite!.epoch,
        night: g.night,
        vote: vote.id,
        yes: true,
      },
      200,
    );
  const { state } = vigil(g);
  assert.deepEqual(layersOf(state.vials), [[0, 1, 1], [1, 1], [0, 0, 0], []]);
  assert.equal(vialLocked(state.vials[1]), false);
  // Unlocked, so it can be poured from again.
  assert.equal(pourAs(g, { from: 'b', to: 'd' }), 'Your pour was recorded.');
});

void test('a lab resets as ruined only when no solution is left', () => {
  // One bad pour from here leaves no way to gather the liquids.
  const start = [
    [1, 2, 0],
    [2, 0, 0, 1],
    [1, 1, 0],
    [2, 2],
  ];
  const doomed = labGame(shelves(start));
  assert.ok(solveLab(shelves(start)));
  assert.equal(
    pourAs(doomed, { from: 'c', to: 'a' }),
    'The brew is ruined. The laboratory resets to the start of tonight.',
  );
  const ruined = vigil(doomed);
  assert.deepEqual(layersOf(ruined.state.vials), start);
  assert.deepEqual(ruined.state.history, []);
  assert.equal(ruined.state.solved, false);
  assert.ok(ruined.turn.ruined);

  // Every liquid separated but one still in two vials: a pour is left.
  const split = labGame(
    shelves([[0, 0, 0, 0], [1, 1, 2], [1, 1], [2, 2, 2], []]),
  );
  assert.equal(
    pourAs(split, { from: 'b', to: 'd' }),
    'Your pour was recorded.',
  );
  assert.deepEqual(layersOf(vigil(split).state.vials), [
    [0, 0, 0, 0],
    [1, 1],
    [1, 1],
    [2, 2, 2, 2],
    [],
  ]);
  assert.equal(vigil(split).state.solved, false);
  assert.equal(vigil(split).state.distance, 1);
  assert.equal(vigil(split).turn.ruined, undefined);
});

void test('a search that runs out of time is unknown: the lab neither resets nor misses its solve', (t) => {
  const g = labGame(
    shelves([
      [1, 2, 0],
      [2, 0, 0, 1],
      [1, 1, 0],
      [2, 2],
    ]),
  );
  // Every reading of the clock is past the search's deadline.
  let clock = 0;
  t.mock.method(performance, 'now', () => (clock += 1000));
  assert.equal(pourAs(g, { from: 'c', to: 'a' }), 'Your pour was recorded.');
  const { state, turn } = vigil(g);
  assert.deepEqual(layersOf(state.vials), [
    [1, 2, 0, 0],
    [2, 0, 0, 1],
    [1, 1],
    [2, 2],
  ]);
  assert.equal(state.distance, null);
  assert.equal(turn.ruined, undefined);
  const last = labGame(
    shelves([
      [0, 0, 0, 0],
      [1, 1],
      [1, 1],
    ]),
  );
  pourAs(last, { from: 'b', to: 'c' });
  assert.equal(vigil(last).state.solved, true);
});

void test('every small board that can be separated can also be gathered, and the solver agrees with an exhaustive search', () => {
  const separated = (vials: Vial[]) =>
    vials.every((vial) => new Set(vial.layers).size <= 1);
  /** Whether any run of legal pours reaches a board that passes. */
  const reaches = (vials: Vial[], passes: (vials: Vial[]) => boolean) => {
    const queue = [vials],
      known = new Set([JSON.stringify(layersOf(vials))]);
    for (const at of queue) {
      if (passes(at)) return true;
      for (const { id: from } of at)
        for (const { id: to } of at) {
          const next = pour(at, { from, to });
          if (!next) continue;
          const key = JSON.stringify(layersOf(next));
          if (known.has(key)) continue;
          known.add(key);
          queue.push(next);
        }
    }
    return false;
  };
  const outcomes = new Set<boolean>();
  for (let i = 0; i < 60; i++) {
    const liquid = shuffle(
      Array.from({ length: 9 }, (_, unit) => Math.floor(unit / 3)),
      rng(`small-${i}`),
    );
    const board = shelves(
      [liquid.slice(0, 3), liquid.slice(3, 6), liquid.slice(6), []],
      3,
    );
    const solvable = solveLab(board) !== null;
    outcomes.add(solvable);
    assert.equal(reaches(board, labSolved), solvable, `board ${i}`);
    assert.equal(reaches(board, separated), solvable, `board ${i}`);
  }
  assert.equal(outcomes.size, 2, 'both solvable and stuck boards were tried');
});

void test('a saved lab whose vials do not say their size plays on to its end, and a solved one stays solved', () => {
  const dealt = generateLab('saved-lab', 3);
  assert.ok(dealt.vials.every((vial) => !('units' in vial)));
  const solution = solveLab(dealt.vials)!;
  let g = labGame(dealt.vials);
  for (const move of solution.slice(0, 9)) pourAs(g, move);
  const mid = structuredClone(vigil(g).state);
  assert.equal(mid.history.length, 9);
  // The table is saved and loaded mid-play, with its history and nightStart.
  g = savedGame(JSON.stringify(g));
  assert.deepEqual(vigil(g).state, mid);
  act(g, 'ritePass');
  for (const move of solution.slice(9)) {
    assert.equal(vigil(g).state.solved, false);
    pourAs(g, move);
  }
  assert.equal(vigil(g).state.solved, true);
  resolveRite(g, 300, true);
  assert.equal(g.rite!.squads[0].completeNight, g.night);

  // Marked solved when it was saved, with a liquid still in two vials.
  const done = labGame(shelves([[0, 0, 0, 0], [1, 1], [1, 1], []]));
  vigil(done).state.solved = true;
  const loaded = savedGame(JSON.stringify(done));
  const { squad, state } = vigil(loaded);
  assert.equal(state.solved, true);
  assert.equal(seen(loaded, squad.members[0]).phase, 'done');
  assert.throws(() => pourAs(loaded, { from: 'b', to: 'c' }), /could not be/);
  resolveRite(loaded, 300, true);
  assert.equal(squad.completeNight, loaded.night);
});

void test('a tap picks, puts back, pours, or is refused on a locked vial', () => {
  const vials = shelves([[0, 0, 0, 0], [1, 1], [1, 2], []]);
  const [locked, reds, mixed, empty] = vials;
  assert.deepEqual(tapVial(vials, '', locked), { kind: 'locked' });
  assert.deepEqual(tapVial(vials, '', reds), { kind: 'pick' });
  assert.deepEqual(tapVial(vials, 'b', reds), { kind: 'drop' });
  assert.deepEqual(tapVial(vials, 'b', mixed), { kind: 'pour', after: null });
  // A locked vial is full, so it cannot receive a pour either.
  assert.deepEqual(tapVial(vials, 'b', locked), { kind: 'pour', after: null });
  const poured = tapVial(vials, 'b', empty);
  assert.ok(poured.kind === 'pour' && poured.after);
  assert.deepEqual(layersOf(poured.after), [[0, 0, 0, 0], [], [1, 2], [1, 1]]);
});

void test('a vial is named by its liquids from the bottom up, its room and its lock, at every size', () => {
  const name = (layers: number[], units?: number) =>
    vialName(shelves([layers], units)[0], 2);
  assert.equal(name([]), 'Vial 2: empty; room for 4 units');
  assert.equal(
    name([1, 0, 0]),
    'Vial 2, from the bottom: 1 unit of red with threads, 2 units of green with eyes; room for 1 more unit',
  );
  assert.equal(
    name([1, 1], 6),
    'Vial 2: 2 units of red with threads; room for 4 more units',
  );
  assert.equal(
    name([9, 9, 7], 3),
    'Vial 2, from the bottom: 2 units of silver with ripples, 1 unit of ink with stars; full',
  );
  assert.equal(
    name([0, 0, 0, 0, 0], 5),
    'Vial 2: 5 units of green with eyes; full and locked',
  );
  assert.equal(
    vialName(shelves([[3]])[0], 7, true),
    'Vial 7, selected source: 1 unit of purple with spirals; room for 3 more units',
  );
});

void test('a lock is announced for the pour that made it, and never for an undo or an unchanged board', () => {
  const before = shelves([[1, 0], [0, 0, 0], [2, 2, 2, 2], []]);
  const after = pour(before, { from: 'a', to: 'b' })!;
  assert.equal(
    lockNotice(before, after),
    'Vial 2 is full of green with eyes and locked.',
  );
  assert.equal(
    pourNotice({ from: 'a', to: 'b' }, before, after),
    'Poured vial 1 into vial 2. Vial 2 is full of green with eyes and locked.',
  );
  const next = pour(after, { from: 'a', to: 'd' })!;
  assert.equal(
    pourNotice({ from: 'a', to: 'd' }, after, next),
    'Poured vial 1 into vial 4.',
  );
  assert.equal(lockNotice(after, before), '');
  assert.equal(lockNotice(after, structuredClone(after)), '');
  assert.equal(lockNotice([], after), '');
  assert.equal(sameShelves(after, structuredClone(after)), true);
  assert.equal(sameShelves(before, after), false);
});
