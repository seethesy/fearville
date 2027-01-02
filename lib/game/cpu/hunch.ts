// A choice made on a feeling. Now and then a player does not take the best
// option they can see, for one of five reasons a person would give. Skill
// decides how large a mistake it can be, and the archetype which kinds are
// likely. No hunch works against the player's own side.
import { clamp, pickOne, settle } from './draw.ts';
import { heardBy, known } from './hearing.ts';
import { nameOfRole } from './lore.ts';
import { isDead, nameIn } from './record.ts';
import { tempered } from './style.ts';
import { suspects, think, type Thought } from './think.ts';
import type {
  Archetype,
  Decision,
  Draw,
  HunchKind,
  Mind,
  Option,
  Sight,
  Skill,
} from './types.ts';

/** The most a hunch can cost, in the score of the option it gives up. */
export const REACH: Record<Skill, number> = {
  New: 0.5,
  Casual: 0.36,
  Skilled: 0.24,
  Expert: 0.14,
};
/** How likely each kind is, against the others. */
const LIKELY: Record<Archetype, Record<HunchKind, number>> = {
  Sleuth: { near: 2, gut: 1, first: 5, follow: 0.3, slip: 1 },
  Leader: { near: 2, gut: 2, first: 2, follow: 0.4, slip: 1 },
  Follower: { near: 1, gut: 1, first: 0.5, follow: 6, slip: 1 },
  Quiet: { near: 2, gut: 1.5, first: 1, follow: 1, slip: 2 },
  Bluffer: { near: 3, gut: 1.5, first: 1, follow: 0.6, slip: 1 },
  Chaotic: { near: 1.5, gut: 6, first: 0.5, follow: 0.5, slip: 1 },
  Breaker: { near: 1, gut: 1, first: 1, follow: 1, slip: 1 },
};
/** A feeling about somebody lasts this many days. */
const FEELING = 3;

type Ranked<T> = Option<T> & { cost: number };
type Pick<T> = { option: Ranked<T>; why: string };
type Table<T> = {
  sight: Sight;
  thought: Thought;
  draw: Draw;
  best: Option<T>;
  /** What it may do instead, cheapest first. */
  others: Ranked<T>[];
  build: Build<T>;
  name: (id: string) => string;
};
export type Build<T> = (sight: Sight, thought: Thought) => Option<T>[];

/** Whether a player counts somebody as one of their own. */
export function ownSide({ mind }: Sight, thought: Thought, id: string) {
  if (id === mind.seat) return true;
  if (mind.side === 'evil')
    return (
      mind.mates.includes(id) ||
      id === mind.boss ||
      // One who was told of nobody spares whoever may be their Horror.
      (!mind.boss && (thought.horror[id] ?? 0) > 0.25)
    );
  if (mind.role === 'guardian' && id === mind.charge) return true;
  return mind.side === 'good' && (thought.evil[id] ?? 1) < 0.12;
}
const hurts = <T>(o: Option<T>) => o.tone === 'against' || o.tone === 'harm';
const about = <T>(o: Option<T>, id: string) => !!o.on?.includes(id);

// ----------------------------------------------------------- the five kinds

function near<T>({ others, draw, sight }: Table<T>): Pick<T> | null {
  // It has no reason for it, so it is a smaller mistake than the others can be.
  const reach = REACH[sight.mind.cpu.skill] / 2;
  const close = others.filter((o) => o.cost <= reach);
  if (!close.length) return null;
  // Every step further from the best is rarer than the one before.
  const odds = close.map((o) => Math.exp((-4 * o.cost) / reach));
  let at = draw('hunch near') * odds.reduce((a, b) => a + b, 0);
  const option = close.find((_, i) => (at -= odds[i]) < 0) ?? close[0];
  return { option, why: 'this looked almost as good to me.' };
}

/** The feeling a player has now, made when the last one has passed. */
export function feelingOf(
  sight: Sight,
  thought: Thought,
  draw: Draw,
): NonNullable<Mind['gut']> | null {
  const { mind, open, view } = sight;
  const { gut } = mind;
  if (gut && view.day <= gut.until && !isDead(open, gut.seat)) return gut;
  const others = open.seats
    .map((s) => s.id)
    .filter((id) => !isDead(open, id) && !ownSide(sight, thought, id));
  if (!others.length) return null;
  mind.gut = {
    seat: pickOne(others, draw('hunch feeling')),
    good: draw('hunch feeling good') < 0.35,
    until: view.day + FEELING - 1,
  };
  return mind.gut;
}
function gut<T>(t: Table<T>): Pick<T> | null {
  const feeling = feelingOf(t.sight, t.thought, t.draw);
  if (!feeling) return null;
  const { seat, good } = feeling;
  const option = t.others.find(
    (o) => about(o, seat) && o.tone && (o.tone === 'for') === good,
  );
  return (
    (option && {
      option,
      why: `I have a ${good ? 'good' : 'bad'} feeling about ${t.name(seat)}.`,
    }) ??
    null
  );
}

/** Keeps who a player suspected first, for as long as that player lives. */
export function remember({ mind, open }: Sight, thought: Thought): void {
  if (mind.first && !isDead(open, mind.first)) return;
  const [first] = suspects(thought.horror);
  if (first && first !== mind.boss) mind.first = first;
}
function first<T>(t: Table<T>): Pick<T> | null {
  const { mind, open } = t.sight;
  const id = mind.first;
  if (!id || isDead(open, id) || ownSide(t.sight, t.thought, id)) return null;
  // Only once the evidence points elsewhere.
  if (suspects(t.thought.horror)[0] === id) return null;
  const option = t.others.find(
    (o) => about(o, id) && (o.tone === 'against' || o.tone === 'probe'),
  );
  return option
    ? { option, why: `it was ${t.name(id)} I suspected first, and I still do.` }
    : null;
}

/** Whom the loudest player of the day is after. */
export function loudest(sight: Sight) {
  const { mind, view } = sight;
  const today = heardBy(sight).filter(
    (s) => s.day === view.day && s.by !== mind.seat,
  );
  const said: Record<string, number> = {};
  for (const s of today) said[s.by] = (said[s.by] ?? 0) + 1;
  const [by] = Object.keys(said).sort((a, b) => said[b] - said[a]);
  const call = today.findLast(
    (s) => s.by === by && s.claim.kind === 'accuse' && s.claim.target !== by,
  );
  return call?.claim.kind === 'accuse'
    ? { by, target: call.claim.target }
    : null;
}
function follow<T>(t: Table<T>): Pick<T> | null {
  const { active } = t.sight.view;
  const votes = Object.values(active?.votes ?? {}).filter((v) => v !== null);
  const yes = votes.filter(Boolean).length;
  if (active && votes.length > 1 && yes * 2 !== votes.length) {
    const most = yes * 2 > votes.length;
    const option = t.others.find(
      (o) => about(o, active.target) && o.tone === (most ? 'against' : 'for'),
    );
    return option
      ? { option, why: `most of the table is voting ${most ? 'yes' : 'no'}.` }
      : null;
  }
  const call = loudest(t.sight);
  const option =
    call &&
    t.others.find(
      (o) =>
        about(o, call.target) && (o.tone === 'against' || o.tone === 'probe'),
    );
  return option
    ? {
        option,
        why: `${t.name(call.by)} sounds so sure about ${t.name(call.target)}.`,
      }
    : null;
}

/** The same memory with one thing gone from it or turned around. */
function slipped({ sight, draw, name }: Table<unknown>) {
  const { mind } = sight;
  const open = known(sight);
  const heard = open.spoken.flatMap((s, i) =>
    s.by !== mind.seat && (s.claim.kind === 'role' || s.claim.kind === 'result')
      ? [i]
      : [],
  );
  const total = mind.results.length + heard.length;
  if (!total) return null;
  const at = Math.floor(draw('hunch slip') * total);
  const own = mind.results[at];
  if (own) {
    const r = own.result;
    const turned =
      'yes' in r
        ? { ...r, yes: !r.yes }
        : 'same' in r
          ? { ...r, same: !r.same }
          : null;
    const results = mind.results.flatMap((l, i) =>
      i !== at ? [l] : turned ? [{ ...l, result: turned }] : [],
    );
    return {
      sight: { ...sight, mind: { ...mind, results } },
      why: `I ${turned ? 'mixed up' : 'forgot'} what I learned on night ${own.night}.`,
    };
  }
  const i = heard[at - mind.results.length];
  const { by, claim } = open.spoken[i];
  return {
    sight: {
      ...sight,
      open: { ...open, spoken: open.spoken.filter((_, k) => k !== i) },
      // What it heard in private is among the rest.
      mind: { ...mind, heard: [] },
    },
    why:
      claim.kind === 'role'
        ? `I forgot that ${name(by)} claims the ${nameOfRole(claim.role)}.`
        : `I forgot what ${name(by)} told us about their night.`,
  };
}
function slip<T>(t: Table<T>): Pick<T> | null {
  const other = slipped(t as Table<unknown>);
  if (!other) return null;
  const best = t
    .build(other.sight, think(other.sight))
    .toSorted((a, b) => b.score - a.score)[0];
  const option = t.others.find((o) => o.label === best?.label);
  return option ? { option, why: other.why } : null;
}

const KINDS = { near, gut, first, follow, slip };
/** The kinds in the order this player would feel them, by their odds. */
function order(kinds: Record<HunchKind, number>, draw: Draw): HunchKind[] {
  const key = (k: HunchKind) => Math.pow(draw('hunch kind ' + k), 1 / kinds[k]);
  return (Object.keys(kinds) as HunchKind[]).sort((a, b) => key(b) - key(a));
}

// ------------------------------------------------------------- the decision

/**
 * Settles a choice as this player would: the best option as their archetype
 * sees them, or now and then a hunch. `build` weighs the options from what a
 * player knows, so that a slip of memory can weigh them again.
 */
export function decide<T>(
  sight: Sight,
  thought: Thought,
  draw: Draw,
  build: Build<T>,
  more: {
    /** How odd each option is, for a Breaker. */
    odd?: (o: Option<T>) => number;
    /** Every legal value, when that is more than was weighed. */
    legal?: { value: T; label: string }[];
  } = {},
): Decision<T> {
  const { cpu } = sight.mind;
  if (cpu.hunches) feelingOf(sight, thought, draw);
  const seen: Build<T> = (s, t) => tempered(build(s, t), s, draw, more.odd);
  const options = seen(sight, thought);
  const plain = settle(options, cpu.randomness, draw, more.legal);
  if (plain.random || draw('hunch') * 100 >= (cpu.hunches ?? 0)) return plain;
  const top = clamp(plain.score ?? 0);
  const others = options
    .map((o) => ({ ...o, cost: top - clamp(o.score) }))
    .filter(
      (o) =>
        o.label !== plain.label &&
        o.cost <= REACH[cpu.skill] &&
        !(hurts(o) && o.on?.some((id) => ownSide(sight, thought, id))),
    )
    .sort((a, b) => a.cost - b.cost);
  const table: Table<T> = {
    sight,
    thought,
    draw,
    best: options.find((o) => o.label === plain.label)!,
    others,
    build: seen,
    name: nameIn(sight.open),
  };
  for (const kind of order(LIKELY[cpu.archetype], draw)) {
    const found = KINDS[kind](table);
    if (!found) continue;
    const { option, why } = found;
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      ...plain,
      value: option.value,
      label: option.label,
      why: `Hunch: ${why}`,
      score: round(clamp(option.score)),
      hunch: { kind, cost: round(Math.max(0, option.cost)) },
      considered: [
        { label: plain.label, score: plain.score ?? 0 },
        ...plain.considered.filter((o) => o.label !== option.label),
      ],
    };
  }
  return plain;
}
