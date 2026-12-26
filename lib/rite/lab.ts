import { UserError } from '../http/response.ts';
import { rng, shuffle } from './random.ts';
import type { Vial, LabState } from './types.ts';
import { generationInteger } from './generation-limits.ts';
export type Pour = { from: string; to: string };
/** The units a vial holds when its board does not say. */
export const LAB_UNITS = 4;
export const vialUnits = (vial: Pick<Vial, 'units'>) => vial.units ?? LAB_UNITS;
/** A vial full of one liquid is finished: nothing pours out of it. */
export const vialLocked = (vial: Vial) =>
  vial.layers.length >= vialUnits(vial) &&
  vial.layers.every((color) => color === vial.layers[0]);
export function pour(vials: Vial[], move: Pour): Vial[] | null {
  const from = vials.find((v) => v.id === move.from),
    to = vials.find((v) => v.id === move.to);
  if (!from || !to || from === to || !from.layers.length || vialLocked(from))
    return null;
  const room = vialUnits(to) - to.layers.length;
  if (room <= 0) return null;
  const color = from.layers.at(-1)!;
  if (to.layers.length && to.layers.at(-1) !== color) return null;
  let run = 0;
  for (let i = from.layers.length - 1; i >= 0 && from.layers[i] === color; i--)
    run++;
  const n = Math.min(run, room);
  return vials.map((v) =>
    v.id === from.id
      ? { ...v, layers: v.layers.slice(0, -n) }
      : v.id === to.id
        ? { ...v, layers: [...v.layers, ...Array(n).fill(color)] }
        : v,
  );
}
/** Solved once every liquid is gathered in a single vial of its own. */
export function labSolved(vials: Vial[]) {
  const gathered = new Set<number>();
  for (const { layers } of vials) {
    if (!layers.length) continue;
    if (gathered.has(layers[0]) || layers.some((c) => c !== layers[0]))
      return false;
    gathered.add(layers[0]);
  }
  return true;
}
// Liquids as letters: a vial is a string, bottom first.
const enc = (layers: number[]) =>
  layers.map((c) => String.fromCharCode(97 + c)).join('');
/**
 * A lower bound on the pours left, 0 exactly when the lab is solved. Every
 * liquid ends as one run at the bottom of its own vial. A pour joins at most
 * one run to another, and only a pour into an empty vial, which joins none,
 * gives a liquid its first run at a bottom. So each run beyond one per
 * liquid, and each liquid with no run at a bottom, costs a pour of its own.
 */
function heuristic(state: string[]) {
  let runs = 0,
    seen = 0,
    grounded = 0;
  for (const v of state)
    for (let i = 0; i < v.length; i++) {
      const bit = 1 << (v.charCodeAt(i) - 97);
      seen |= bit;
      if (!i) grounded |= bit;
      if (!i || v[i] !== v[i - 1]) runs++;
    }
  for (let missing = seen & ~grounded; missing; missing &= missing - 1) runs++;
  for (; seen; seen &= seen - 1) runs--;
  return runs;
}
export function solveLab(
  vials: Vial[],
  cap = 60000,
  deadline = Infinity,
): Pour[] | null | undefined {
  // A* with an admissible heuristic. Canonical keys (sorted vial
  // contents) remove shape and empty-vial permutations, while each node
  // records the real vial identifiers of the pour that reached it.
  const ids = vials.map((v) => v.id),
    units = vialUnits(vials[0] ?? {});
  const states: string[][] = [vials.map((v) => enc(v.layers))];
  const parent = [-1],
    moves: [number, number][] = [[-1, -1]],
    depth = [0];
  const f = [heuristic(states[0])];
  const heap: number[] = [];
  // Equal estimates favour the deeper path, which reaches a solution sooner.
  const before = (a: number, b: number) =>
    f[a] < f[b] || (f[a] === f[b] && depth[a] >= depth[b]);
  const push = (n: number) => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (before(heap[p], n)) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = n;
  };
  const pop = () => {
    const first = heap[0],
      last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let c = i * 2 + 1;
        if (c + 1 < heap.length && before(heap[c + 1], heap[c])) c++;
        if (!before(heap[c], last)) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return first;
  };
  const key = (state: string[]) => [...state].sort().join('|');
  const best = new Map([[key(states[0]), 0]]);
  push(0);
  while (heap.length) {
    if (performance.now() >= deadline) return undefined;
    const node = pop(),
      state = states[node],
      g = depth[node];
    if (best.get(key(state)) !== g) continue;
    if (f[node] === g) {
      // h = 0: every liquid has a vial of its own, so the lab is solved.
      const path: Pour[] = [];
      for (let n = node; parent[n] >= 0; n = parent[n])
        path.push({ from: ids[moves[n][0]], to: ids[moves[n][1]] });
      return path.reverse();
    }
    if (best.size > cap) return undefined;
    const firstEmpty = state.findIndex((v) => !v.length);
    for (let i = 0; i < state.length; i++) {
      const v = state[i];
      if (!v.length) continue;
      const top = v[v.length - 1];
      let run = 1;
      while (run < v.length && v[v.length - 1 - run] === top) run++;
      for (let j = 0; j < state.length; j++) {
        const w = state[j];
        if (j === i || w.length >= units) continue;
        if (!w.length) {
          // Moving a whole single-liquid vial into an empty one changes
          // nothing, and every empty vial is alike, so try only the first.
          if (run === v.length || j !== firstEmpty) continue;
        } else if (w[w.length - 1] !== top) continue;
        const n = Math.min(run, units - w.length);
        const next = state.slice();
        next[i] = v.slice(0, v.length - n);
        next[j] = w + top.repeat(n);
        const k = key(next),
          d = g + 1;
        if (d >= (best.get(k) ?? Infinity)) continue;
        best.set(k, d);
        const id = states.length;
        states.push(next);
        parent.push(node);
        moves.push([i, j]);
        depth.push(d);
        f.push(d + heuristic(next));
        push(id);
      }
    }
  }
  return null;
}
export type LabSize = {
  colors: number;
  units: number;
  minMoves: number;
  maxMoves: number;
};
/**
 * The ten sizes, easiest first: how many liquids, how many units a vial
 * holds, and the fewest pours a board of that size takes. This is the one
 * place a size is described; the stored boards, the difficulty defaults and
 * the settings limits all read it.
 */
export const LAB_SIZES: readonly LabSize[] = [
  { colors: 3, units: 3, minMoves: 3, maxMoves: 8 },
  { colors: 4, units: 3, minMoves: 5, maxMoves: 10 },
  { colors: 4, units: 4, minMoves: 9, maxMoves: 14 },
  { colors: 6, units: 4, minMoves: 14, maxMoves: 20 },
  { colors: 8, units: 4, minMoves: 22, maxMoves: 28 },
  { colors: 10, units: 4, minMoves: 28, maxMoves: 35 },
  { colors: 9, units: 5, minMoves: 32, maxMoves: 39 },
  { colors: 10, units: 5, minMoves: 37, maxMoves: 43 },
  { colors: 9, units: 6, minMoves: 40, maxMoves: 49 },
  { colors: 10, units: 6, minMoves: 45, maxMoves: 53 },
];
/**
 * Every size the stored boards cover. Published settings may also name 7
 * liquids of 4 units, up to 20 pours, which none of the ten levels uses.
 */
export const STORED_LAB_SIZES: readonly LabSize[] = [
  ...LAB_SIZES,
  { colors: 7, units: 4, minMoves: 14, maxMoves: 20 },
];
export const storedLabSize = (colors: number, units: number) =>
  STORED_LAB_SIZES.find(
    (size) => size.colors === colors && size.units === units,
  );
/** The stored sizes in words, for errors and the workshop's hint. */
export const labSizesText = () =>
  [...new Set(STORED_LAB_SIZES.map((size) => size.units))]
    .map((units) => {
      const counts = STORED_LAB_SIZES.filter((size) => size.units === units)
        .map((size) => size.colors)
        .sort((a, b) => a - b);
      return `${counts.slice(0, -1).join(', ')} or ${counts.at(-1)} liquids of ${units} units`;
    })
    .join('; ');
/** The size every Night Rite board has: twelve vials of four units. */
export const NIGHT_LAB_SIZE = LAB_SIZES[5];
export const LAB_COLORS = NIGHT_LAB_SIZE.colors;
export const LAB_EMPTY = 2;
export const LAB_PAR = [
  NIGHT_LAB_SIZE.minMoves,
  NIGHT_LAB_SIZE.maxMoves,
] as const;
const MOST_POURS = Math.max(...LAB_SIZES.map((size) => size.maxMoves));
export type LabGenerationOptions = {
  minMoves?: number;
  maxMoves?: number;
  colors?: number;
  units?: number;
  emptyVials?: number;
  candidateLimit?: number;
  searchLimit?: number;
};
export function labGenerationOptions(options: LabGenerationOptions = {}) {
  const minMoves = generationInteger(
    options.minMoves,
    LAB_PAR[0],
    1,
    MOST_POURS,
    'Minimum pours',
  );
  return {
    minMoves,
    maxMoves: generationInteger(
      options.maxMoves,
      Math.max(minMoves, LAB_PAR[1]),
      minMoves,
      MOST_POURS,
      'Maximum pours',
    ),
    colors: generationInteger(options.colors, LAB_COLORS, 3, 10, 'Liquids'),
    units: generationInteger(options.units, LAB_UNITS, 3, 6, 'Units per vial'),
    emptyVials: generationInteger(
      options.emptyVials,
      LAB_EMPTY,
      1,
      3,
      'Spare vials',
    ),
    candidateLimit: generationInteger(
      options.candidateLimit,
      64,
      1,
      128,
      'Laboratory candidates',
    ),
    searchLimit: generationInteger(
      options.searchLimit,
      120000,
      100,
      200000,
      'Laboratory search states',
    ),
  };
}
/** A board as dealt, nothing poured yet. */
export function labState(vials: Vial[], par: number): LabState {
  return {
    type: 'lab',
    vials,
    original: structuredClone(vials),
    nightStart: structuredClone(vials),
    par,
    distance: par,
    solved: false,
    history: [],
  };
}
export function labCandidate(
  seed: string,
  _members: number,
  attempt: number,
  options: LabGenerationOptions = {},
): LabState | null {
  const settings = labGenerationOptions(options);
  const random = rng(`${seed}:${attempt}`);
  const { colors, units } = settings;
  const layers = shuffle(
    Array.from({ length: colors * units }, (_, i) => Math.floor(i / units)),
    random,
  );
  let vials: Vial[] = Array.from(
    { length: colors + settings.emptyVials },
    (_, i) => ({
      id: `v${i}`,
      shape: Math.floor(random() * 7),
      layers: i < colors ? layers.slice(i * units, (i + 1) * units) : [],
      ...(units === LAB_UNITS ? {} : { units }),
    }),
  );
  const solution = solveLab(vials, settings.searchLimit);
  if (!solution || solution.length < settings.minMoves) return null;
  // Playing the first optimal pours leaves a position exactly `target` away.
  const target =
    settings.minMoves +
    Math.floor(
      random() *
        (Math.min(solution.length, settings.maxMoves) - settings.minMoves + 1),
    );
  for (const move of solution.slice(0, solution.length - target))
    vials = pour(vials, move)!;
  const palette = shuffle(
    Array.from({ length: LAB_COLORS }, (_, i) => i),
    rng(`${seed}:palette`),
  );
  vials = shuffle(vials, random).map((v, i) => ({
    ...v,
    id: `v${i}`,
    layers: v.layers.map((c) => palette[c]),
  }));
  return labState(vials, target);
}
export function generateLab(
  seed: string,
  members: number,
  options: LabGenerationOptions = {},
): LabState {
  const settings = labGenerationOptions(options);
  for (let attempt = 0; attempt < settings.candidateLimit; attempt++) {
    const candidate = labCandidate(seed, members, attempt, settings);
    if (candidate) return candidate;
  }
  throw new UserError(
    'Could not certify a Laboratory puzzle within the generation budget. Adjust the difficulty or try another seed.',
  );
}
