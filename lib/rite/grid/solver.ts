import type { CaseScope, Triple, Clue, Ent, Logic } from '../types.ts';
import { satisfies, KILLING } from './vocabulary.ts';
// ---------------------------------------------------------------------------
// Logic: every clue is a small formula over "who is who" and street positions
// ---------------------------------------------------------------------------
// A world lists, per character, their location and activity, plus inverses.
export type World = {
  loc: number[];
  act: number[];
  atLoc: number[];
  atAct: number[];
};
export function worldOf(solution: Triple[]): World {
  const w: World = { loc: [], act: [], atLoc: [], atAct: [] };
  for (const t of solution) {
    w.loc[t.character] = t.location;
    w.act[t.character] = t.activity;
    w.atLoc[t.location] = t.character;
    w.atAct[t.activity] = t.character;
  }
  return w;
}
export type Pred = (w: World) => boolean;
export type Num = (w: World) => number;
// Whose row an entity belongs to (characters index the rows).
export function person(e: Ent): Num {
  const id = e.id;
  return e.cat === 'character'
    ? () => id
    : e.cat === 'location'
      ? (w) => w.atLoc[id]
      : (w) => w.atAct[id];
}
// Street position (0 = west end) of the entity's person, or of the place.
export function position(e: Ent): Num {
  if (e.cat === 'location') {
    const id = e.id;
    return () => id;
  }
  const p = person(e);
  return (w) => w.loc[p(w)];
}
export function compile(l: Logic): Pred {
  switch (l.t) {
    case 'is':
    case 'not': {
      const a = person(l.a),
        b = person(l.b),
        want = l.t === 'is';
      return (w) => (a(w) === b(w)) === want;
    }
    case 'oneOf':
    case 'none': {
      const a = person(l.a),
        bs = l.bs.map(person),
        want = l.t === 'oneOf';
      return (w) => {
        const p = a(w);
        return bs.some((b) => b(w) === p) === want;
      };
    }
    case 'set': {
      // Same people on both sides, and the right-hand side names distinct people.
      const as = l.as.map(person),
        bs = l.bs.map(person),
        n = bs.length;
      return (w) => {
        let x = 0,
          y = 0,
          k = 0;
        for (const f of as) x |= 1 << f(w);
        for (const f of bs) {
          const bit = 1 << f(w);
          if (!(y & bit)) k++;
          y |= bit;
        }
        return k === n && x === y;
      };
    }
    case 'distinct': {
      const es = l.es.map(person),
        n = es.length;
      return (w) => {
        let y = 0,
          k = 0;
        for (const f of es) {
          const bit = 1 << f(w);
          if (!(y & bit)) k++;
          y |= bit;
        }
        return k === n;
      };
    }
    case 'and': {
      const p = compile(l.p),
        q = compile(l.q);
      return (w) => p(w) && q(w);
    }
    case 'xor': {
      const p = compile(l.p),
        q = compile(l.q);
      return (w) => p(w) !== q(w);
    }
    case 'if': {
      const p = compile(l.p),
        q = compile(l.q);
      return (w) => !p(w) || q(w);
    }
    case 'rel': {
      const a = position(l.a),
        b = position(l.b),
        n = l.n ?? 1;
      if (l.r === 'next') return (w) => Math.abs(a(w) - b(w)) === 1;
      if (l.r === 'apart') return (w) => Math.abs(a(w) - b(w)) >= 2;
      if (l.r === 'west') return (w) => a(w) < b(w);
      if (l.r === 'westBy') return (w) => b(w) - a(w) === n;
      return (w) => Math.abs(a(w) - b(w)) === n;
    }
    case 'at': {
      const a = position(l.a),
        ps = l.ps;
      return (w) => ps.includes(a(w));
    }
  }
}
export function clueHolds(
  solution: Triple[],
  clue: Pick<Clue, 'facts' | 'logic'>,
) {
  return clue.logic
    ? compile(clue.logic)(worldOf(solution))
    : satisfies(solution, clue.facts ?? []);
}
export function permutations(items: number[]): number[][] {
  return items.length
    ? items.flatMap((x, i) =>
        permutations(items.filter((_, j) => i !== j)).map((p) => [x, ...p]),
      )
    : [[]];
}
// ---------------------------------------------------------------------------
// The answers a riddle allows before anyone reads a clue
// ---------------------------------------------------------------------------
const FIVE = [0, 1, 2, 3, 4];
/** Five suspects at five places, busy with the first five activities. */
export const EVERYTHING: CaseScope = {
  suspects: FIVE,
  places: FIVE,
  activities: FIVE,
};
export type Space = {
  scope: CaseScope;
  worlds: World[];
  /** 32-bit words in a set of its worlds. */
  words: number;
  /**
   * The cells each world uses in the three cross-off grids (suspect and place,
   * suspect and activity, place and activity): three a suspect.
   */
  cells: Uint8Array;
};
export function space(scope: CaseScope): Space {
  const { suspects, places, activities, scene } = scope;
  const n = suspects.length;
  const free = activities.filter(
    (id) => scene === undefined || id !== KILLING,
  );
  const acts = permutations(free);
  const worlds: World[] = [];
  for (const order of permutations(places))
    for (const rest of acts) {
      let next = 0;
      worlds.push(
        worldOf(
          order.map((location, i) => ({
            character: suspects[i],
            location,
            activity: location === scene ? KILLING : rest[next++],
          })),
        ),
      );
    }
  const cells = new Uint8Array(worlds.length * n * 3);
  let k = 0;
  for (const w of worlds)
    for (let i = 0; i < n; i++) {
      const place = places.indexOf(w.loc[suspects[i]]),
        activity = activities.indexOf(w.act[suspects[i]]);
      cells[k++] = i * n + place;
      cells[k++] = n * n + i * n + activity;
      cells[k++] = 2 * n * n + place * n + activity;
    }
  return { scope, worlds, words: Math.ceil(worlds.length / 32), cells };
}
let everything: Space | undefined;
/** 120 orders of the places by 120 of the activities. */
export const allAnswers = () => (everything ??= space(EVERYTHING));
export function bits(pred: Pred, { worlds, words }: Space) {
  const out = new Uint32Array(words);
  for (let i = 0; i < worlds.length; i++)
    if (pred(worlds[i])) out[i >>> 5] |= 1 << (i & 31);
  return out;
}
export function popcount(a: Uint32Array) {
  let n = 0;
  for (let v of a) {
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    n += (((v + (v >>> 4)) & 0xf0f0f0f) * 0x1010101) >>> 24;
  }
  return n;
}
export function and(a: Uint32Array, b: Uint32Array) {
  const out = new Uint32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] & b[i];
  return out;
}
export const every = (space: Space) => bits(() => true, space);
export const toTriples = (w: World): Triple[] =>
  w.loc.map((location, character) => ({
    character,
    location,
    activity: w.act[character],
  }));
/** The answers that fit every clue, up to `stopAfter` of them. */
export function solveGrid(
  clues: Pick<Clue, 'facts' | 'logic'>[],
  stopAfter = 2,
  within = allAnswers(),
) {
  const preds = clues.map((c) =>
    c.logic
      ? compile(c.logic)
      : (w: World) => satisfies(toTriples(w), c.facts ?? []),
  );
  const out: Triple[][] = [];
  for (const w of within.worlds)
    if (preds.every((p) => p(w))) {
      // A suspect who is not in the case leaves a gap in the list.
      out.push(toTriples(w).filter(Boolean));
      if (out.length >= stopAfter) return out;
    }
  return out;
}
