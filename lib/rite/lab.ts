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
// These remain the legacy defaults for existing callers and saved games.
export const LAB_COLORS = 10;
export const LAB_EMPTY = 2;
export const LAB_PAR = [28, 32] as const;
export type LabGenerationOptions = {
  minMoves?: number;
  maxMoves?: number;
  colors?: number;
  emptyVials?: number;
  candidateLimit?: number;
  searchLimit?: number;
};
export function labGenerationOptions(options: LabGenerationOptions = {}) {
  const minMoves = generationInteger(
    options.minMoves,
    LAB_PAR[0],
    1,
    40,
    'Minimum pours',
  );
  return {
    minMoves,
    maxMoves: generationInteger(
      options.maxMoves,
      Math.max(minMoves, LAB_PAR[1]),
      minMoves,
      40,
      'Maximum pours',
    ),
    colors: generationInteger(options.colors, LAB_COLORS, 3, 10, 'Liquids'),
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
export function labCandidate(
  seed: string,
  _members: number,
  attempt: number,
  options: LabGenerationOptions = {},
): LabState | null {
  const settings = labGenerationOptions(options);
  const random = rng(`${seed}:${attempt}`);
  const units = shuffle(
    Array.from({ length: settings.colors * 4 }, (_, i) => i >> 2),
    random,
  );
  let vials: Vial[] = Array.from(
    { length: settings.colors + settings.emptyVials },
    (_, i) => ({
      id: `v${i}`,
      shape: Math.floor(random() * 7),
      layers: i < settings.colors ? units.slice(i * 4, i * 4 + 4) : [],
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
  return {
    type: 'lab',
    vials,
    original: structuredClone(vials),
    nightStart: structuredClone(vials),
    par: target,
    distance: target,
    solved: false,
    history: [],
  };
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
