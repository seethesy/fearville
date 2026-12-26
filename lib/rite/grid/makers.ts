import { shuffle } from '../random.ts';
import type { CaseScope, Ent, Logic } from '../types.ts';
import { type World, allAnswers, bits, compile, popcount } from './solver.ts';
import { type R, type Pair, pick, STREET } from './prose.ts';
import { KILLING } from './vocabulary.ts';
// ---------------------------------------------------------------------------
// Clue makers: each builds a clue that is true of a given world
// ---------------------------------------------------------------------------
export type Cat = Ent['cat'];
export const CATS: Cat[] = ['character', 'location', 'activity'];
export type Made = { logic: Logic; pattern: string; form?: string };
export function entOf(w: World, p: number, cat: Cat): Ent {
  return {
    cat,
    id: cat === 'character' ? p : cat === 'location' ? w.loc[p] : w.act[p],
  };
}
export const two = (r: R) => shuffle(CATS, r).slice(0, 2) as [Cat, Cat];
const among = (s: CaseScope, cat: Cat) =>
  cat === 'character'
    ? s.suspects
    : cat === 'location'
      ? s.places
      : s.activities;
export const people = (r: R, s: CaseScope, n: number) =>
  shuffle(s.suspects, r).slice(0, n);
export function others(r: R, s: CaseScope, cat: Cat, not: number, n: number) {
  return shuffle(
    among(s, cat).filter((x) => x !== not),
    r,
  )
    .slice(0, n)
    .map((id): Ent => ({ cat, id }));
}
export function isFact(r: R, w: World, s: CaseScope): Pair {
  const p = pick(r, s.suspects),
    [ca, cb] = two(r);
  return { t: 'is', a: entOf(w, p, ca), b: entOf(w, p, cb) };
}
export function notFact(r: R, w: World, s: CaseScope): Pair {
  const [p, q] = people(r, s, 2),
    [ca, cb] = two(r);
  return { t: 'not', a: entOf(w, p, ca), b: entOf(w, q, cb) };
}
export const MAKERS: Record<
  string,
  (r: R, w: World, s: CaseScope) => Made | null
> = {
  direct: (r, w, s) => ({ logic: isFact(r, w, s), pattern: 'direct' }),
  negative: (r, w, s) => ({ logic: notFact(r, w, s), pattern: 'negative' }),
  eitherOr: (r, w, s) => {
    const p = pick(r, s.suspects),
      [ca, cb] = two(r),
      b = entOf(w, p, cb);
    return {
      logic: {
        t: 'oneOf',
        a: entOf(w, p, ca),
        bs: shuffle([b, ...others(r, s, cb, b.id, 1)], r),
      },
      pattern: 'either-or',
    };
  },
  oneOfThree: (r, w, s) => {
    const p = pick(r, s.suspects),
      [ca, cb] = two(r),
      b = entOf(w, p, cb);
    return {
      logic: {
        t: 'oneOf',
        a: entOf(w, p, ca),
        bs: shuffle([b, ...others(r, s, cb, b.id, 2)], r),
      },
      pattern: 'one-of-three',
    };
  },
  neitherNor: (r, w, s) => {
    const p = pick(r, s.suspects),
      [ca, cb] = two(r);
    return {
      logic: {
        t: 'none',
        a: entOf(w, p, ca),
        bs: others(r, s, cb, entOf(w, p, cb).id, 2),
      },
      pattern: 'neither-nor',
    };
  },
  exclusivePair: (r, w, s) => {
    // "Of A and B, one was X and the other was Y" (X, Y in different categories)
    const [p, q] = people(r, s, 2),
      cats = shuffle(CATS, r);
    const [ca, c1, c2] = cats;
    return {
      logic: {
        t: 'set',
        as: [entOf(w, p, ca), entOf(w, q, ca)],
        bs: shuffle([entOf(w, p, c1), entOf(w, q, c2)], r),
      },
      pattern: 'exclusive-pairing',
    };
  },
  setMembership: (r, w, s) => {
    const n = r() < 0.5 ? 2 : 3,
      ps = people(r, s, n),
      [ca, cb] = two(r);
    return {
      logic: {
        t: 'set',
        as: ps.map((p) => entOf(w, p, ca)),
        bs: shuffle(
          ps.map((p) => entOf(w, p, cb)),
          r,
        ),
      },
      pattern: 'set-membership',
    };
  },
  threeWay: (r, w, s) => {
    const [p, q, t] = people(r, s, 3),
      cats = shuffle(CATS, r);
    return {
      logic: {
        t: 'distinct',
        es: [entOf(w, p, cats[0]), entOf(w, q, cats[1]), entOf(w, t, cats[2])],
      },
      pattern: 'three-way',
    };
  },
  crossCategory: (r, w, s) => {
    // Someone was <act> <in place>, but it wasn't the <character>, and kin.
    const [p, q] = people(r, s, 2),
      form = pick(r, ['someone', 'but-not-act', 'but-not-loc']);
    const c = { cat: 'character', id: p } as Ent;
    if (form === 'someone')
      return {
        logic: {
          t: 'and',
          p: {
            t: 'is',
            a: entOf(w, p, 'location'),
            b: entOf(w, p, 'activity'),
          },
          q: {
            t: 'not',
            a: { cat: 'character', id: q },
            b: entOf(w, p, 'location'),
          },
        },
        pattern: 'cross-category',
        form,
      };
    if (form === 'but-not-act')
      return {
        logic: {
          t: 'and',
          p: { t: 'is', a: c, b: entOf(w, p, 'location') },
          q: { t: 'not', a: c, b: entOf(w, q, 'activity') },
        },
        pattern: 'cross-category',
        form,
      };
    return {
      logic: {
        t: 'and',
        p: { t: 'is', a: c, b: entOf(w, p, 'activity') },
        q: { t: 'not', a: c, b: entOf(w, q, 'location') },
      },
      pattern: 'cross-category',
      form,
    };
  },
  compound: (r, w, s) => {
    const p = r() < 0.4 ? isFact(r, w, s) : notFact(r, w, s);
    const q = notFact(r, w, s);
    return { logic: { t: 'and', p, q }, pattern: 'compound' };
  },
  exclusiveOr: (r, w, s) => {
    const yes = isFact(r, w, s),
      [p, q] = people(r, s, 2),
      [ca, cb] = two(r);
    const no: Logic = { t: 'is', a: entOf(w, p, ca), b: entOf(w, q, cb) };
    const ents = (l: Logic) => (l.t === 'is' ? [l.a, l.b] : []);
    // The two halves must be about different people and things.
    if (
      ents(no).some((e) =>
        ents(yes).some((f) => f.cat === e.cat && f.id === e.id),
      )
    )
      return null;
    return {
      logic:
        r() < 0.5 ? { t: 'xor', p: yes, q: no } : { t: 'xor', p: no, q: yes },
      pattern: 'either-or-not-both',
    };
  },
  conditional: (r, w, s) => {
    const truth = r() < 0.5;
    const p: Logic = truth
      ? isFact(r, w, s)
      : (() => {
          const [x, y] = people(r, s, 2),
            [ca, cb] = two(r);
          return { t: 'is', a: entOf(w, x, ca), b: entOf(w, y, cb) } as Logic;
        })();
    const q: Logic = truth || r() < 0.5 ? isFact(r, w, s) : notFact(r, w, s);
    return { logic: { t: 'if', p, q }, pattern: 'conditional' };
  },
  relational: (r, w, s) => {
    const [p, q] = people(r, s, 2);
    const a = entOf(w, p, pick(r, ['character', 'activity'] as Cat[])),
      b = entOf(w, q, pick(r, CATS));
    const pa = w.loc[p],
      pb = w.loc[q],
      d = Math.abs(pa - pb);
    const [west, east] = pa < pb ? [a, b] : [b, a];
    const options: Logic[] = [{ t: 'rel', a: west, b: east, r: 'west' }];
    if (d === 1)
      options.push(
        { t: 'rel', a, b, r: 'next' },
        { t: 'rel', a: west, b: east, r: 'westBy', n: 1 },
      );
    else {
      options.push(
        { t: 'rel', a, b, r: 'apart' },
        { t: 'rel', a, b, r: 'gap', n: d },
      );
      if (d === 2)
        options.push({ t: 'rel', a: west, b: east, r: 'westBy', n: 2 });
    }
    return { logic: pick(r, options), pattern: 'relational' };
  },
  street: (r, w, s) => {
    const p = pick(r, s.suspects),
      a = entOf(w, p, pick(r, ['character', 'activity'] as Cat[]));
    const sets = Object.keys(STREET)
      .map((k) => k.split(',').map(Number))
      .filter((ps) => ps.includes(w.loc[p]) && ps.length > 1);
    return {
      logic: { t: 'at', a, ps: pick(r, sets) },
      pattern: 'street-position',
    };
  },
};
// Relative frequency of each clue pattern in hard riddles.
export const WEIGHTS: Record<string, number> = {
  direct: 0.25,
  negative: 0.8,
  eitherOr: 1,
  oneOfThree: 0.8,
  neitherNor: 0.9,
  exclusivePair: 1.1,
  setMembership: 1,
  threeWay: 0.8,
  crossCategory: 0.9,
  compound: 0.6,
  exclusiveOr: 0.8,
  conditional: 0.55,
  relational: 2,
  street: 0.6,
};
export const TOTAL = Object.values(WEIGHTS).reduce((a, b) => a + b);
export function randomMaker(r: R) {
  let x = r() * TOTAL;
  for (const [k, v] of Object.entries(WEIGHTS)) if ((x -= v) < 0) return k;
  return 'relational';
}
/** A clue maker drawn by its weight from the ones named. */
export function drawMaker(r: R, kinds: readonly string[]) {
  let x = r() * kinds.reduce((sum, kind) => sum + WEIGHTS[kind], 0);
  return kinds.find((kind) => (x -= WEIGHTS[kind]) < 0) ?? kinds[0];
}
export type Card = Made & { key: string; bits: Uint32Array; count: number };
// Every pair of things a clue sets against each other.
function pairs(l: Logic): [Ent, Ent][] {
  switch (l.t) {
    case 'is':
    case 'not':
    case 'rel':
      return [[l.a, l.b]];
    case 'oneOf':
    case 'none':
      return l.bs.map((b) => [l.a, b]);
    case 'set':
      return l.as.flatMap((a) => l.bs.map((b): [Ent, Ent] => [a, b]));
    case 'distinct':
      return l.es.flatMap((a, i) =>
        l.es.slice(i + 1).map((b): [Ent, Ent] => [a, b]),
      );
    case 'and':
    case 'xor':
    case 'if':
      return [...pairs(l.p), ...pairs(l.q)];
    case 'at':
      return [];
  }
}
const isKilling = (e: Ent) => e.cat === 'activity' && e.id === KILLING;
// The place of the killing is shown from the start, so no clue goes over who
// was or was not there on that account.
const atScene = (a: Ent, b: Ent) =>
  (isKilling(a) && b.cat === 'location') ||
  (isKilling(b) && a.cat === 'location');
const givenAway = (l: Logic) => pairs(l).some(([a, b]) => atScene(a, b));
// "If the Doctor was eating, then the Doctor was reading" and its kin, and
// "The Doctor was at the House but wasn’t the killer".
const sameSubject = (l: Logic) => {
  if (l.t !== 'and' && l.t !== 'if') return false;
  const [[a, b]] = pairs(l.p),
    [[c, d]] = pairs(l.q);
  const same = (x: Ent, y: Ent) => x.cat === y.cat && x.id === y.id;
  return [
    [a, b, c, d],
    [a, b, d, c],
    [b, a, c, d],
    [b, a, d, c],
  ].some(([x, y, z, w]) => same(x, z) && (y.cat === w.cat || atScene(y, w)));
};
export function makeCard(
  r: R,
  w: World,
  kind = randomMaker(r),
  within = allAnswers(),
): Card | null {
  const made = MAKERS[kind](r, w, within.scope);
  if (!made) return null;
  const pred = compile(made.logic);
  if (!pred(w)) return null;
  const { worlds, scope } = within;
  if (
    scope.scene !== undefined &&
    (givenAway(made.logic) || sameSubject(made.logic))
  )
    return null;
  const b = bits(pred, within),
    count = popcount(b);
  // Skip clues that say (almost) nothing or that give away a whole row.
  if (count > worlds.length * 0.9 || count < worlds.length * 0.04) return null;
  return { ...made, key: JSON.stringify(made.logic), bits: b, count };
}
