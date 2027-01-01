// The choice each role makes at night. The options are the ones the seat's
// own night card offers, never more; the scores come from what the seat
// knows. A role with a new night choice needs a line in SCORES.
import { curseScore, curseWait } from './curse.ts';
import { heardBy } from './hearing.ts';
import { decide } from './hunch.ts';
import {
  atLeast,
  goesOut,
  nameOfRole,
  teamOf,
  UNKNOWN_WORTH,
  WORTH,
} from './lore.ts';
import { actingRole } from './read.ts';
import { diedOn, isDead, nameIn, neighborsOf } from './record.ts';
import { topReason, type Thought } from './think.ts';
import type { Decision, Draw, Option, Sight } from './types.ts';

export type NightPick = {
  targets: string[];
  /** The curse a Voodoo Doctor picks. */
  pick?: string;
  /** A Wraith stays hidden. */
  flag?: boolean;
  /** It keeps the ability for another night. */
  pass?: boolean;
};
type Scored = { score: number; why: string };
type Ctx = Sight & {
  thought: Thought;
  draw: Draw;
  name: (id: string) => string;
};
type Score = (c: Ctx, id: string) => Scored;
type Legal = { value: NightPick; label: string }[];

const pct = (n: number) => `${Math.round(n * 100)}%`;
/** What a seat is worth to Good, by a role seen, claimed or not known. */
export function worthOf(
  { mind, thought }: Pick<Ctx, 'mind' | 'thought'>,
  id: string,
) {
  const role = mind.glimpsed[id] || thought.claims[id];
  return role ? (WORTH[role] ?? 0.2) : UNKNOWN_WORTH;
}
const roleNote = ({ mind, thought }: Ctx, id: string) =>
  mind.glimpsed[id]
    ? `is the ${nameOfRole(mind.glimpsed[id])}`
    : thought.claims[id]
      ? `claims the ${nameOfRole(thought.claims[id])}`
      : 'has claimed no role';
const lastVisit = (c: Ctx) => c.mind.visits.at(-1)?.seats ?? [];
/** How likely the Horror is to go for a seat tonight. */
const atRisk = (c: Ctx, id: string) =>
  0.65 * worthOf(c, id) + 0.35 * (1 - (c.thought.evil[id] ?? 0));

// ---------------------------------------------------------------- Good

const protect: Score = (c, id) => {
  if (!atLeast(c.mind.cpu.skill, 'Casual')) {
    const trust = 1 - (c.thought.evil[id] ?? 0);
    return { score: 0.3 + 0.4 * trust, why: `I trust ${c.name(id)} most.` };
  }
  return {
    score: atRisk(c, id),
    why: `${c.name(id)} ${roleNote(c, id)} and is the likeliest to be attacked.`,
  };
};
const follow: Score = (c, id) => {
  const p = c.thought.horror[id] ?? 0;
  const reason = topReason(c.thought, id);
  return {
    score: 0.25 + p,
    why: `${c.name(id)} may be the Horror (${pct(p)})${reason ? `: ${reason}` : ''}.`,
  };
};
const checkFear: Score = (c, id) => {
  const trust = 1 - (c.thought.evil[id] ?? 0);
  return {
    score: 0.2 + 0.7 * worthOf(c, id) * trust,
    why: `What ${c.name(id)} learns matters most, so I want to know if they are feared.`,
  };
};
const liftCurse: Score = (c, id) => {
  const trust = 1 - (c.thought.evil[id] ?? 0);
  return {
    score: 0.15 + 0.7 * worthOf(c, id) * trust,
    why: `${c.name(id)} ${roleNote(c, id)}, and a curse there would cost us most.`,
  };
};
const examine: Score = (c, id) => {
  const nights = c.open.deaths.find((d) => d.seat === id);
  const killed = nights?.cause === 'night';
  const seen = c.mind.visits.some((v) => v.seats.includes(id));
  return {
    score: (killed ? 0.8 : 0.4) - (seen ? 0.35 : 0) + (nights?.n ?? 0) / 100,
    why: killed
      ? `${c.name(id)} was killed at night, so the killer’s role visited them.`
      : `Every role that visited ${c.name(id)} narrows the rest.`,
  };
};
const wake: Score = (c, id) => {
  const claim = c.thought.claims[id] ?? '';
  const useful = goesOut(claim, 2) ? (WORTH[claim] ?? 0.2) : 0.1;
  return {
    score: 0.1 + 0.8 * useful,
    why:
      useful > 0.1
        ? `${c.name(id)} ${roleNote(c, id)} and can act again tonight.`
        : `Nobody who died has said they can act at night.`,
  };
};
// An Amnesiac is told only how many to choose.
const unsure: Score = (c, id) => {
  const evil = c.thought.evil[id] ?? 0;
  return {
    score: 0.4 + 0.4 * evil,
    why: `I do not know what I do, so I choose whoever I suspect: ${c.name(id)}.`,
  };
};

// ---------------------------------------------------------------- Evil

const kill: Score = (c, id) => {
  const { mind, thought } = c;
  if (mind.mates.includes(id) || thought.evil[id] === 1)
    return { score: 0, why: `${c.name(id)} is on my side.` };
  const role = mind.glimpsed[id] || thought.claims[id] || '';
  let score = 0.15 + 0.6 * worthOf(c, id);
  let why = `${c.name(id)} ${roleNote(c, id)}`;
  const against = heardBy(c).filter(
    ({ by, claim }) =>
      by === id &&
      claim.kind === 'accuse' &&
      (claim.target === mind.seat || mind.mates.includes(claim.target)),
  ).length;
  if (against) {
    score += 0.2;
    why += ' and accuses one of us';
  }
  if (atLeast(mind.cpu.skill, 'Skilled')) {
    // A Hunter takes a Haunt along.
    if (role === 'hunter') score -= 0.45;
    // The town may well execute a player it distrusts without our help.
    const doubted = accusers(c, id);
    if (doubted) score -= Math.min(0.3, 0.1 * doubted);
  }
  if (atLeast(mind.cpu.skill, 'Expert') && role === 'doctor') score += 0.08;
  // A Monster's kill also frightens somebody beside the victim.
  if (mind.role === 'monster' && atLeast(mind.cpu.skill, 'Skilled')) {
    const near = neighborsOf(c.open, id).filter(
      (n) => n !== mind.seat && !mind.mates.includes(n) && !isDead(c.open, n),
    );
    const best = near.sort((a, b) => worthOf(c, b) - worthOf(c, a))[0];
    if (best) {
      score += 0.1 * worthOf(c, best);
      why += `, and ${c.name(best)} beside them may be feared`;
    }
  }
  const { plot } = mind;
  if (plot?.kill === id && plot.day === c.view.night - 1) {
    score += 0.2;
    why += ', and we agreed on them';
  }
  // However little they are worth, they come before anybody on my side.
  return { score: Math.max(0.02, score), why: why + '.' };
};
/** How much the Horror would like to kill somebody, for Evil's plans. */
export const killWish = (
  sight: Sight,
  thought: Thought,
  draw: Draw,
  id: string,
): number =>
  kill({ ...sight, thought, draw, name: nameIn(sight.open) }, id).score;
const accusers = (c: Ctx, id: string) =>
  new Set(
    heardBy(c).flatMap(({ by, claim }) =>
      claim.kind === 'accuse' && claim.target === id && by !== c.mind.seat
        ? [by]
        : [],
    ),
  ).size;
const frighten: Score = (c, id) => {
  if (c.mind.mates.includes(id) || c.thought.evil[id] === 1)
    return { score: 0, why: `${c.name(id)} is on my side.` };
  const role = c.mind.glimpsed[id] || c.thought.claims[id] || '';
  const night = c.view.night;
  const acts = role ? goesOut(role, night) : true;
  return {
    score: 0.1 + worthOf(c, id) * (acts ? 0.75 : 0.25),
    why: acts
      ? `${c.name(id)} ${roleNote(c, id)}, and fear spoils it.`
      : `${c.name(id)} has nothing to spoil tonight.`,
  };
};
const takeVote: Score = (c, id) => {
  if (c.mind.mates.includes(id) || c.thought.evil[id] === 1)
    return { score: 0.05, why: `${c.name(id)} votes with us already.` };
  const against = c.open.ballots.filter((b) => b.votes[id] === true).length;
  return {
    score: 0.35 + Math.min(0.3, 0.08 * against) + 0.2 * worthOf(c, id),
    why: `${c.name(id)} votes yes often, and tomorrow that vote is ours.`,
  };
};
const SCORES: Record<string, Score> = {
  doctor: protect,
  bodydouble: protect,
  watchman: protect,
  tracker: follow,
  apothecary: checkFear,
  exorcist: liftCurse,
  mortician: examine,
  hofmedium: wake,
  monster: kill,
  wraith: kill,
  ghoul: kill,
  basilisk: frighten,
  succubus: takeVote,
};
const HELPS = ['doctor', 'bodydouble', 'watchman', 'exorcist', 'apothecary'];
/** What a visit by this role does to whoever it is about. */
const toneOf = (role: string): Option<unknown>['tone'] =>
  teamOf(role) === 'minion' || teamOf(role) === 'demon'
    ? 'harm'
    : HELPS.includes(role)
      ? 'for'
      : 'probe';
/** The roles with a night choice this file plays. */
export const NIGHT_ROLES = [
  ...Object.keys(SCORES),
  'hexer',
  'detective',
  'judge',
];

// ---------------------------------------------------------------- pairs

const bits = (p: number) =>
  p <= 0 || p >= 1 ? 0 : -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
/** Two players for one answer: how much it can tell. */
function pairScore(c: Ctx, role: string, a: string, b: string): Scored {
  const { thought, mind } = c;
  const both = `${c.name(a)} and ${c.name(b)}`;
  const asked = mind.visits.some(
    (v) => v.seats.includes(a) && v.seats.includes(b),
  );
  const again = asked ? 0.4 : 0;
  if (role === 'judge') {
    // One player whose side is all but known measures the other.
    const [p, q] = [thought.evil[a] ?? 0, thought.evil[b] ?? 0];
    const sure = Math.max(Math.abs(p - 0.5), Math.abs(q - 0.5)) * 2;
    const open = Math.max(bits(p), bits(q));
    return {
      score: 0.2 + 0.6 * sure * open + 0.15 * Math.max(p, q) - again,
      why: `One of ${both} is easy to place, so the answer places the other.`,
    };
  }
  const p = Math.min(1, (thought.horror[a] ?? 0) + (thought.horror[b] ?? 0));
  if (!atLeast(mind.cpu.skill, 'Skilled'))
    return {
      score: 0.2 + 0.7 * p - again,
      why: `I suspect ${both} most (${pct(p)} together).`,
    };
  return {
    score: 0.15 + 0.75 * bits(p) - again,
    why: `${both} hold the Horror with a chance of ${pct(p)}, so either answer tells a lot.`,
  };
}
function twoTargets(c: Ctx, role: string, ids: string[]) {
  const kills = role === 'ghoul';
  const one = (id: string) => (kills ? kill(c, id).score : 0);
  // Only the likeliest few are weighed as pairs.
  const rank = kills
    ? [...ids].sort((a, b) => one(b) - one(a)).slice(0, 5)
    : shortlist(c, ids);
  const options: Option<NightPick>[] = [];
  rank.forEach((a, i) => {
    for (const b of rank.slice(i + 1)) {
      const s = kills
        ? {
            score: (one(a) + one(b)) / 2,
            why: `${kill(c, a).why} ${kill(c, b).why}`,
          }
        : pairScore(c, role, a, b);
      options.push({
        value: { targets: [a, b] },
        label: `${c.name(a)} and ${c.name(b)}`,
        ...s,
      });
    }
  });
  return options;
}
// The four likeliest Horrors and the player placed most surely.
function shortlist(c: Ctx, ids: string[]) {
  const { horror, evil } = c.thought;
  const list = [...ids]
    .sort((a, b) => (horror[b] ?? 0) - (horror[a] ?? 0))
    .slice(0, 4);
  const surest = ids
    .filter((id) => !list.includes(id))
    .sort((a, b) => (evil[a] ?? 1) - (evil[b] ?? 1))[0];
  return surest ? [...list, surest] : list;
}

// ---------------------------------------------------------------- the choice

function oneTarget(c: Ctx, role: string, ids: string[]): Option<NightPick>[] {
  const card = c.view.nightChoice!;
  const score = SCORES[role] ?? unsure;
  const skilled = atLeast(c.mind.cpu.skill, 'Casual');
  return ids.flatMap((id): Option<NightPick>[] => {
    if (card.pick)
      return card.pick.options.map((o) => ({
        value: { targets: [id], pick: o.value },
        label: `${c.name(id)}, ${o.label.replace(/ \(.*/, '')}`,
        ...curseScore(c, id, o.value),
      }));
    const base = { ...score(c, id), label: c.name(id) };
    if (card.flag)
      return [true, false].map((flag) => ({
        value: { targets: [id], flag },
        label: `${c.name(id)}, ${flag ? 'hidden' : 'in the open'}`,
        score: base.score - (flag || !skilled ? 0 : 0.2),
        why: base.why + (flag ? ' Nobody can see me do it.' : ''),
      }));
    return [{ value: { targets: [id] }, ...base }];
  });
}
// Keeping a once-per-game ability is worth less every night: a player who
// dies with it never used it.
function passing(c: Ctx, role: string): Option<NightPick> {
  if (role === 'hexer')
    return {
      value: { targets: [], pass: true },
      label: 'pass',
      ...curseWait(c),
    };
  const n = c.view.night;
  const kept = role === 'mortician' ? 0.05 : Math.max(0.1, 0.72 - 0.17 * n);
  return {
    value: { targets: [], pass: true },
    label: 'pass',
    score: atLeast(c.mind.cpu.skill, 'Skilled') ? kept : 0.3,
    why: 'I keep it until I know more.',
  };
}

/** The answer to the seat's open night card, or null when it has none. */
export function nightDecision(
  sight: Sight,
  thought: Thought,
  draw: Draw,
): Decision<NightPick> | null {
  const { view, mind, open } = sight;
  const card = view.nightChoice;
  if (!card || card.choice) return null;
  const c: Ctx = { ...sight, thought, draw, name: nameIn(open) };
  const ids = card.options.filter((o) => o.eligible).map((o) => o.id);
  const role = actingRole(mind);
  if (!ids.length && !card.optional) return null;
  // More pairs can be chosen than are weighed.
  const legal: Legal | undefined =
    card.count > 1
      ? [...pairsOf(c, ids), ...(card.optional ? [passing(c, role)] : [])]
      : undefined;
  return decide(
    sight,
    thought,
    draw,
    (s, t) => visits({ ...c, ...s, thought: t }, role, ids),
    { odd: (o) => oddity(c, role, o.value), legal },
  );
}
const pairsOf = (c: Ctx, ids: string[]): Legal =>
  ids.flatMap((a, i) =>
    ids.slice(i + 1).map((b) => ({
      value: { targets: [a, b] },
      label: `${c.name(a)} and ${c.name(b)}`,
    })),
  );
function visits(c: Ctx, role: string, ids: string[]): Option<NightPick>[] {
  const card = c.view.nightChoice!;
  let options: Option<NightPick>[];
  if (card.count > 1) {
    // Two players and one word back: an Amnesiac cannot tell which role it is.
    options = twoTargets(c, role || 'detective', ids);
    if (!options.length)
      options = pairsOf(c, ids).map((o) => ({ ...o, score: 0.5, why: '' }));
  } else options = oneTarget(c, role, ids);
  if (card.optional) options.push(passing(c, role));
  // The same player again is worth less, unless they are the one to save.
  const last = lastVisit(c);
  for (const o of options)
    if (
      o.value.targets.length === 1 &&
      last.includes(o.value.targets[0]) &&
      !['doctor', 'monster', 'wraith', 'ghoul'].includes(role)
    )
      o.score -= 0.12;
  const tone = toneOf(role);
  return options.map((o) =>
    o.value.targets.length ? { ...o, on: o.value.targets, tone } : o,
  );
}

/** How odd a choice is, from 0 to 1, for the CPUs that look for odd play. */
function oddity(c: Ctx, role: string, pick: NightPick): number {
  const [id] = pick.targets;
  if (!id) return 0.2;
  const again = lastVisit(c).includes(id) ? 0.6 : 0;
  const mate = c.mind.mates.includes(id) ? 0.8 : 0;
  const cancels =
    role === 'doctor' && (c.thought.horror[id] ?? 0) > 0.3 ? 0.6 : 0;
  const dead = isDead(c.open, id) && teamOf(role) === 'townsfolk' ? 0.3 : 0;
  const justDied = diedOn(c.open, c.view.night - 1).includes(id) ? 0.1 : 0;
  return Math.min(1, again + mate + cancels + dead + justDied);
}
