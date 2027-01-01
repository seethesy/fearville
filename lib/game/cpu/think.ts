// What a CPU makes of everybody else: the chance that each seat is the
// Horror and that it is Evil, with the reasons. Every piece of evidence is a
// weight for or against a seat. How able a CPU is decides which kinds of
// evidence it notices and how far it trusts them.
import { daysTogether, factKey, facts, known } from './hearing.ts';
import { jesterRead } from './jester.ts';
import { goesOut, isEvilRole, isVillager, nameOfRole, teamOf } from './lore.ts';
import {
  apart,
  claimedRoles,
  diedOn,
  isDead,
  nameIn,
  rolesHeard,
} from './record.ts';
import { accusations } from './reasons.ts';
import { noticed } from './tells.ts';
import { claimContradictions } from './truth.ts';
import type {
  Ground,
  Heard,
  Learned,
  PublicRecord,
  Result,
  Sight,
  Skill,
} from './types.ts';

export type Reason = {
  weight: number;
  text: string;
  /** Too little to act on by itself: a tell, or silence about their role. */
  slight?: true;
  /** What it rests on, in the words of an accusation. */
  ground?: Ground;
};
export type Thought = {
  /** The chance each other living player is the Horror; they add up to 1. */
  horror: Record<string, number>;
  /** The chance each other player is Evil, the Horror included. */
  evil: Record<string, number>;
  /** What speaks against each seat (above 0) or for it, strongest first. */
  why: Record<string, Reason[]>;
  /** The role each player last claimed. */
  claims: Record<string, string>;
  /**
   * The chance each other living player is the Horror from the evidence
   * alone. It differs from `horror` for an Evil player, who knows better: it
   * is how the table looks to somebody who does not.
   */
  seems: Record<string, number>;
  /** The chance each other player is the Jester, who wins if executed. */
  jester: Record<string, number>;
  /** The plainest sign of that, by seat. */
  jesterWhy: Record<string, string>;
};

/** How far each skill uses each kind of evidence. */
type Use = {
  /** What it was told itself. */
  own: number;
  /** How much somebody's hunch counts, or an accusation with no reason. */
  hunch: number;
  /** What it makes of a vote, a clash or a tell that it did not see by itself
   * and is told about. */
  notice: number;
  /** Two players claiming one role, and claims a result bears out. */
  claims: number;
  /** What others say they learned. */
  results: number;
  /** Who visited whom, and whether that fits their claim. */
  visits: number;
  /** Who voted for whom. */
  votes: number;
  /** It allows for false information, and for who is telling it. */
  doubt: boolean;
};
const USE: Record<Skill, Use> = {
  New: {
    own: 1,
    hunch: 0.1,
    notice: 0.25,
    claims: 0.2,
    results: 0.45,
    visits: 0,
    votes: 0,
    doubt: false,
  },
  Casual: {
    own: 1,
    hunch: 0.07,
    notice: 0.15,
    claims: 0.6,
    results: 0.7,
    visits: 0,
    votes: 0,
    doubt: false,
  },
  Skilled: {
    own: 0.95,
    hunch: 0.05,
    notice: 0,
    claims: 1,
    results: 0.95,
    visits: 0.6,
    votes: 0.4,
    doubt: true,
  },
  Expert: {
    own: 0.9,
    hunch: 0.03,
    notice: 0,
    claims: 1.1,
    results: 1.1,
    visits: 1,
    votes: 1,
    doubt: true,
  },
};

/** How far each skill allows for who is telling it something. */
const TRUSTS: Record<Skill, number> = {
  New: 0.4,
  Casual: 0.7,
  Skilled: 1,
  Expert: 1,
};

/** What is left of a statement that was passed on by somebody else. */
export const HEARSAY = 0.6;
/** How much each skill makes of a first impression, and of somebody who told
 * it in private what they are. The able know that Evil does so, too. */
const WARMS: Record<Skill, { looks: number; confides: number }> = {
  New: { looks: 0.5, confides: 0.6 },
  Casual: { looks: 0.3, confides: 0.4 },
  Skilled: { looks: 0.12, confides: 0.15 },
  Expert: { looks: 0.06, confides: 0.05 },
};

const chance = (logit: number) => 1 / (1 + Math.exp(-logit));
type Add = (
  seat: string,
  horror: number,
  evil: number,
  text: string,
  more?: Pick<Reason, 'slight' | 'ground'>,
) => void;
export type Scales = {
  me: string;
  record: PublicRecord;
  /** Everything heard, from whoever it is about. */
  facts: readonly Heard[];
  /** What it heard from that player themselves, by `factKey`. */
  direct: Set<string>;
  use: Use;
  horror: Record<string, number>;
  evil: Record<string, number>;
  claims: Record<string, string>;
  add: Add;
  name: (id: string) => string;
  /** How far what somebody tells is believed, from 0 to 1. */
  trust: (id: string) => number;
  /** Whether it has found claims by somebody that cannot all be true. `any`
   * counts those that only clash with another player's. */
  clashing: (id: string, any?: boolean) => boolean;
};
/** The same scales, for evidence that all rests on one thing. */
const resting = (s: Scales, ground: Ground): Scales => ({
  ...s,
  add: (seat, horror, evil, text) =>
    s.add(seat, horror, evil, text, { ground }),
});

// ------------------------------------------------------------- what is said

function roleClaims(s: Scales, mine: string[]) {
  const { claims, name, use, record } = s;
  const told = claimedRoles(record);
  // What is only known from somebody else counts for less.
  const add: Add = (seat, horror, evil, ...rest) => {
    const part = told[seat] ? 1 : HEARSAY;
    s.add(seat, horror * part, evil * part, ...rest);
  };
  const by = new Map<string, string[]>();
  for (const [seat, role] of Object.entries(claims))
    by.set(role, [...(by.get(role) ?? []), seat]);
  for (const [role, seats] of by) {
    if (mine.includes(role))
      for (const seat of seats)
        add(
          seat,
          0.6 + 1.6 * use.claims,
          0.9 + 2 * use.claims,
          `claims my role, the ${nameOfRole(role)}`,
          { ground: { kind: 'clash', with: s.me } },
        );
    if (seats.length < 2) continue;
    // One of them lies. The Horror kills Good players, so a player killed
    // at night told the truth more often than not.
    const killed = seats.filter((id) =>
      record.deaths.some((d) => d.seat === id && d.cause === 'night'),
    );
    for (const seat of seats) {
      const others = seats.filter((x) => x !== seat);
      const worse = killed.length && !killed.includes(seat) ? 1.8 : 1;
      if (!killed.includes(seat))
        add(
          seat,
          (0.25 + 0.6 * use.claims) * worse,
          (0.3 + 0.8 * use.claims) * worse,
          `claims the ${nameOfRole(role)}, as ${others.map(name).join(' and ')} does`,
          { ground: { kind: 'clash', with: others[0] } },
        );
    }
  }
}

// Things one player said that cannot all be true, or that clash with what
// another said. Two players with one role are weighed above.
function clashes(s: Scales) {
  for (const c of claimContradictions(s.facts, s.record)) {
    if (c.kind === 'same-role') continue;
    // Somebody else's word for either of the two: they may be the one who lies.
    const second = c.claims
      .map((n) => s.facts.find((f) => f.n === n)!)
      .filter((f) => f.via && !s.direct.has(factKey(f)));
    const part = second.length ? HEARSAY : 1;
    const weigh = (seat: string, of: number, reason: string, other?: string) =>
      s.add(
        seat,
        (0.2 + 0.5 * s.use.claims) * of,
        (0.3 + 0.9 * s.use.claims) * of,
        reason,
        { ground: { kind: 'clash', with: other } },
      );
    for (const seat of c.speakers)
      weigh(
        seat,
        part / c.speakers.length,
        c.reason,
        c.speakers.find((id) => id !== seat),
      );
    for (const { via, by } of second)
      if (via !== s.me && via !== by)
        weigh(
          via!,
          0.2,
          `passed on what ${s.name(by)} may never have said`,
          by,
        );
  }
}

// ----------------------------------------------------------------- results

const died = (s: Scales, seat: string, night: number) =>
  diedOn(s.record, night).includes(seat);

function pairResult(s: Scales, r: Result, w: number, src: string) {
  if (r.ability === 'detective') {
    const [a, b] = r.seats;
    if (!r.yes) {
      for (const id of r.seats)
        s.add(id, -2.6 * w, -0.9 * w, `${src}: neither is the Horror`);
      return;
    }
    // One of the two. Whoever already looks worse takes more of it, once a
    // player allows for how much they know of each.
    const odds = r.seats.map((id) =>
      isDead(s.record, id) ? 0 : Math.exp(s.horror[id] ?? 0),
    );
    const total = odds[0] + odds[1] || 1;
    [a, b].forEach((id, i) => {
      const share = s.use.doubt ? odds[i] / total : 0.5;
      s.add(id, 2.6 * w * share, 1.4 * w * share, `${src}: one is the Horror`);
    });
  } else if (r.ability === 'judge' && s.use.doubt) {
    const lean = r.seats.map((id) => Math.tanh((s.evil[id] ?? 0) + 0.8));
    r.seats.forEach((id, i) => {
      const other = lean[1 - i] * (r.same ? 1 : -1);
      s.add(
        id,
        0.7 * w * other,
        1.3 * w * other,
        `${src}: ${r.same ? 'the same alignment as' : 'not the alignment of'} ${s.name(r.seats[1 - i])}`,
      );
    });
  } else if (r.ability === 'hoflibrarian' || r.ability === 'teacher')
    oneOf(s, r, w, src);
}

function oneOf(
  s: Scales,
  r: Extract<Result, { ability: 'hoflibrarian' | 'teacher' }>,
  w: number,
  src: string,
) {
  const role = nameOfRole(r.role);
  if (isEvilRole(r.role)) {
    const horror = teamOf(r.role) === 'demon';
    for (const id of r.seats)
      s.add(id, horror ? 1.7 * w : 0.1, 1.7 * w, `${src}: one is the ${role}`);
    return;
  }
  const holds = r.seats.filter((id) => s.claims[id] === r.role);
  const elsewhere = Object.keys(s.claims).filter(
    (id) => s.claims[id] === r.role && !r.seats.includes(id),
  );
  if (holds.length === 1)
    s.add(holds[0], -1.9 * w, -2 * w, `${src}: bears out the ${role} claim`);
  else for (const id of r.seats) s.add(id, -0.5 * w, -0.5 * w, src);
  for (const id of elsewhere)
    s.add(id, 1 * w, 1.6 * w, `${src}: so ${s.name(id)} is not the ${role}`);
}

function visitResult(s: Scales, l: Learned, w: number, src: string) {
  const r = l.result;
  const claims = (id: string) => s.claims[id] ?? '';
  if (r.ability === 'watchman')
    for (const v of r.visitors) {
      const fits = goesOut(claims(v), l.night);
      if (died(s, r.seat, l.night))
        s.add(
          v,
          (fits ? 0.5 : 2.2) * w,
          (fits ? 0.4 : 1.8) * w,
          `${src}: was with ${s.name(r.seat)} the night they died`,
        );
      else if (claims(v) && !fits)
        s.add(v, 0.6 * w, 1.1 * w, `${src}: went out, against their claim`);
    }
  if (r.ability !== 'tracker') return;
  const killed = r.visited.filter((id) => died(s, id, l.night));
  if (killed.length)
    s.add(
      r.seat,
      2.8 * w,
      2.2 * w,
      `${src}: visited ${killed.map(s.name).join(' and ')} the night they died`,
    );
  else if (
    r.visited.length &&
    claims(r.seat) &&
    !goesOut(claims(r.seat), l.night)
  )
    s.add(r.seat, 0.8 * w, 1.2 * w, `${src}: went out, against their claim`);
  else if (!r.visited.length && l.night > 1)
    s.add(r.seat, -0.7 * w, -0.4 * w, `${src}: stayed in`);
  else if (r.visited.length)
    s.add(r.seat, -0.5 * w, -0.4 * w, `${src}: visited somebody who lived`);
}

function otherResult(s: Scales, l: Learned, w: number, src: string) {
  const r = l.result;
  if (r.ability === 'exorcist' && r.curse)
    // Only Villagers carry a curse.
    s.add(r.seat, -2.8 * w, -2.6 * w, `${src}: was a cursed Villager`);
  else if (r.ability === 'doctor' && l.night > 1) {
    const quiet = !diedOn(s.record, l.night).length;
    if (quiet) s.add(r.seat, -0.7 * w, -0.7 * w, `${src}: saved that night`);
  } else if (r.ability === 'mayor') {
    // Two of the three roles belong to Good players and one is a lie ready
    // to be told. With all three claimed, one of the three claims is it.
    const holders = r.roles.flatMap((role) =>
      Object.keys(s.claims).filter((id) => s.claims[id] === role),
    );
    const caught = holders.length >= 3;
    for (const id of holders)
      s.add(
        id,
        (caught ? 0.7 : -0.3) * w,
        (caught ? 0.7 : -0.4) * w,
        caught
          ? `${src}: one of three claims is a mask`
          : `${src}: names the role they claim`,
      );
  } else if (r.ability === 'mortician') {
    for (const role of r.roles)
      for (const id of Object.keys(s.claims).filter(
        (x) => s.claims[x] === role,
      ))
        s.add(
          id,
          -0.6 * w,
          -0.8 * w,
          `${src}: the ${nameOfRole(role)} visited ${s.name(r.seat)}`,
        );
  } else if (r.ability === 'carpenter' && s.use.votes >= 1) {
    // Seats from the likeliest Evil player: nobody closer is Evil too.
    const worst = Object.keys(s.evil).sort((a, b) => s.evil[b] - s.evil[a])[0];
    if (!worst || chance(s.evil[worst]) < 0.6) return;
    for (const { id } of s.record.seats) {
      if (id === worst || id === s.me) continue;
      const d = apart(s.record, worst, id);
      if (d === r.gap)
        s.add(id, 0.4 * w, 0.6 * w, `${src}: that far from ${s.name(worst)}`);
      else if (d < r.gap)
        s.add(id, -0.6 * w, -0.8 * w, `${src}: too near ${s.name(worst)}`);
    }
  }
}

const isPair = (r: Result) =>
  ['detective', 'judge', 'hoflibrarian', 'teacher'].includes(r.ability);
function applyResult(s: Scales, l: Learned, w: number, src: string) {
  if (!w) return;
  if (isPair(l.result)) pairResult(s, l.result, w, src);
  else if (['watchman', 'tracker'].includes(l.result.ability))
    visitResult(s, l, w * s.use.visits, src);
  else otherResult(s, l, w, src);
}
// Clear answers first, so that a "one of them" can lean on them.
const order = (l: Learned) =>
  l.result.ability === 'detective' && l.result.yes
    ? 2
    : l.result.ability === 'judge' || l.result.ability === 'carpenter'
      ? 3
      : 1;

function results(s: Scales, sight: Sight) {
  type Told = Learned & { by: string; via?: string };
  const passed = new Set<string>();
  const said = s.facts.flatMap((f): Told[] => {
    const { by, claim, via } = f;
    if (claim.kind !== 'result' || by === s.me) return [];
    const key = factKey(f);
    // Who heard it from them, or from two others, heard it once.
    if (via && (s.direct.has(key) || passed.has(key))) return [];
    if (via) passed.add(key);
    return [{ by, night: claim.night, result: claim.result, via }];
  });
  const own: Told[] = sight.mind.results.map((l) => ({ by: s.me, ...l }));
  // Nights on which somebody is known to have been given false answers.
  const spoiled = new Set(
    [...said, ...own].flatMap(({ night, result }) =>
      result.ability === 'apothecary' && result.yes
        ? [`${result.seat} ${night}`]
        : [],
    ),
  );
  const cursed = s.record.counts.cursed / Math.max(1, s.record.counts.good);
  // One in five curses is the Drunk's; a Fractured player's answers are
  // their own only about half the time.
  const sober = 1 - cursed / 5;
  const half = sight.mind.curse === 'fractured' ? 0.5 : 1;
  for (const l of [...said, ...own].sort((a, b) => order(a) - order(b))) {
    let w = l.by === s.me ? s.use.own : s.use.results * s.trust(l.by);
    if (l.via) w *= HEARSAY * s.trust(l.via);
    if (s.use.doubt) {
      if (spoiled.has(`${l.by} ${l.night}`)) w *= 0.15;
      w *= l.by === s.me ? sober * half : sober;
    }
    applyResult(
      resting(s, { kind: 'result', by: l.by, night: l.night }),
      l,
      w,
      l.by === s.me
        ? 'what I learned'
        : `${s.name(l.by)}’s result${l.via ? `, as ${s.name(l.via)} tells it` : ''}`,
    );
  }
}

// ------------------------------------------------------- deaths and votes

function deaths(s: Scales) {
  for (const d of s.record.deaths)
    if (d.seat !== s.me)
      s.add(
        d.seat,
        0,
        d.cause === 'night' ? -2.4 : -0.4,
        d.cause === 'night'
          ? 'was killed at night'
          : 'died, and the game went on',
      );
}

/**
 * What came of the nights on which this player, a Monster, feared somebody.
 * A feared Horror kills nobody, so a quiet night points at whom they feared
 * and a death clears them. For a Monster who was not told who the Horror is.
 */
function ownFears(s: Scales, { mind, view }: Sight) {
  if (mind.boss) return;
  for (const { night, seats, role } of mind.visits) {
    if (role !== 'basilisk' || night < 2) continue;
    if (view.phase === 'night' && night >= view.night) continue;
    const quiet = !diedOn(s.record, night).length;
    for (const id of seats)
      s.add(
        id,
        (quiet ? 0.9 : -2.5) * s.use.own,
        0,
        quiet
          ? `nobody died on night ${night}, when I feared them`
          : `somebody died on night ${night}, though I feared them`,
      );
  }
}

function votes(s: Scales, sight: Sight) {
  const w = s.use.votes;
  if (!w) return;
  const good = new Set(
    s.record.deaths.filter((d) => d.cause === 'night').map((d) => d.seat),
  );
  if (sight.mind.side === 'good') good.add(s.me);
  for (const b of s.record.ballots) {
    const bad = good.has(b.target);
    const evil = (s.evil[b.target] ?? 0) > 1.5;
    if (!bad && !evil) continue;
    for (const [id, yes] of Object.entries(b.votes)) {
      if (id === s.me || yes === null) continue;
      if (yes === bad)
        s.add(
          id,
          0.18 * w,
          0.25 * w,
          bad
            ? `voted against ${s.name(b.target)}, who was Good`
            : `voted to spare ${s.name(b.target)}`,
          { ground: { kind: 'vote', on: b.target } },
        );
      else
        s.add(
          id,
          -0.12 * w,
          -0.18 * w,
          `voted the right way on ${s.name(b.target)}`,
        );
    }
    if (bad && b.by !== s.me)
      s.add(b.by, 0.25 * w, 0.35 * w, `nominated ${s.name(b.target)}`, {
        ground: { kind: 'vote', on: b.target },
      });
  }
}

// --------------------------------------------------------------- together

/**
 * Who spends their time with whoever looks Evil. Everybody can see it and
 * nobody knows what was said, so it is a slight hint and counts once.
 */
function companions(s: Scales) {
  if (!s.use.doubt) return;
  const suspected = Object.keys(s.evil).filter((id) => s.evil[id] > 0.8);
  for (const id of Object.keys(s.evil)) {
    const friend = suspected.find(
      (x) => x !== id && daysTogether(s.record, id, x) > 1,
    );
    if (friend)
      s.add(id, 0.06, 0.15, `often talks to ${s.name(friend)} alone`, {
        slight: true,
        ground: { kind: 'close', to: friend },
      });
  }
}

/** The most a first impression weighs against the Horror: it settles what
 * nothing else does. */
const IMPRESSION = 0.12;
function impressions(s: Scales, { leans = {}, cpu, heard }: Sight['mind']) {
  const { looks, confides } = WARMS[cpu.skill];
  for (const [id, lean] of Object.entries(leans))
    s.add(
      id,
      IMPRESSION * lean,
      looks * lean,
      lean > 0 ? 'struck me as odd from the start' : 'seemed honest to me',
      { slight: true, ground: { kind: 'hunch' } },
    );
  const open = new Set(
    heard.flatMap(({ by, claim }) =>
      by !== s.me && (claim.kind === 'role' || claim.kind === 'result')
        ? [by]
        : [],
    ),
  );
  for (const id of open)
    // Not once what they say has been found not to fit.
    if (!s.clashing(id, true))
      s.add(id, -confides / 2, -confides, 'told me in private what they know', {
        slight: true,
      });
}

/** What the seat makes of the table as it now stands. */
export function think(sight: Sight): Thought {
  const { mind } = sight;
  const open = known(sight);
  const others = open.seats.filter((p) => p.id !== mind.seat);
  const why: Record<string, Reason[]> = {};
  const evilCount = open.counts.haunts + open.counts.horrors;
  const share = Math.min(0.9, evilCount / Math.max(1, others.length));
  const prior = Math.log(share / (1 - share));
  const list = facts(open.spoken);
  const s: Scales = {
    me: mind.seat,
    record: open,
    facts: list,
    direct: new Set(list.flatMap((f) => (f.via ? [] : [factKey(f)]))),
    use: USE[mind.cpu.skill],
    horror: Object.fromEntries(others.map((p) => [p.id, 0])),
    evil: Object.fromEntries(others.map((p) => [p.id, prior])),
    claims: rolesHeard(open),
    name: nameIn(open),
    trust: (id) =>
      id === mind.seat
        ? 1
        : 1 - TRUSTS[mind.cpu.skill] * chance(s.evil[id] ?? 0),
    clashing: (id, any) =>
      !!why[id]?.some(
        ({ ground: g }) => g?.kind === 'clash' && (any || !g.with),
      ),
    add(seat, horror, evil, text, more) {
      if (!(seat in s.horror)) return;
      s.horror[seat] += horror;
      s.evil[seat] += evil;
      const weight = Math.abs(horror) > Math.abs(evil) ? horror : evil;
      if (Math.abs(weight) >= 0.05)
        (why[seat] ??= []).push({ weight, text, ...more });
    },
  };
  deaths(s);
  roleClaims(s, mind.curse === 'fractured' ? mind.roles : [mind.role]);
  clashes(s);
  accusations(s);
  results(s, sight);
  ownFears(s, sight);
  votes(s, sight);
  // Whoever stays silent about their role looks a little worse, once most of
  // the others have said theirs.
  const living = others.filter(({ id }) => !isDead(open, id));
  const spoke = living.filter(({ id }) => s.claims[id]).length;
  if (s.use.doubt && sight.view.day > 1 && spoke > living.length / 2)
    for (const { id } of living)
      if (!s.claims[id])
        s.add(id, 0.2, 0.3, 'has not said what their role is', {
          slight: true,
          ground: { kind: 'silent' },
        });
  for (const t of noticed(open.spoken, mind.seat, mind.cpu.skill))
    s.add(t.seat, 0.6 * t.weight, t.weight, t.text, {
      slight: true,
      ground: { kind: 'tell', tell: t.tell },
    });
  companions(s);
  impressions(s, mind);
  return settled(s, sight, why);
}

// An Evil player who was told their team knows it; everybody else weighs.
function settled(s: Scales, sight: Sight, why: Thought['why']): Thought {
  const { mind, open } = sight;
  const living = Object.keys(s.horror).filter((id) => !isDead(open, id));
  const knows = mind.side === 'evil' && (mind.horror || !!mind.boss);
  const horror: Record<string, number> = {};
  const evil: Record<string, number> = {};
  const seems: Record<string, number> = {};
  const glimpsed = (id: string) => mind.glimpsed[id];
  const total = living.reduce((sum, id) => sum + Math.exp(s.horror[id]), 0);
  for (const id of Object.keys(s.horror)) {
    const lives = living.includes(id);
    seems[id] = lives && total ? Math.exp(s.horror[id]) / total : 0;
    if (knows) {
      horror[id] = id === mind.boss ? 1 : 0;
      evil[id] = id === mind.boss || mind.mates.includes(id) ? 1 : 0;
    } else {
      horror[id] = seems[id];
      evil[id] = Math.max(horror[id], chance(s.evil[id]));
    }
    // A Villager's or a Traveler's role seen in a glimpse settles it.
    if (glimpsed(id) && isVillager(glimpsed(id))) evil[id] = 0;
    why[id]?.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  }
  const jester = jesterRead(sight);
  // Nobody is both, so the surer they are the Horror the less they can be the
  // Jester.
  for (const [id, j] of Object.entries(jester.chance)) {
    const p = horror[id] ?? 0;
    jester.chance[id] = j && (j * (1 - p)) / Math.max(0.001, 1 - j * p);
  }
  return {
    horror,
    evil,
    why,
    claims: s.claims,
    seems,
    jester: jester.chance,
    jesterWhy: jester.why,
  };
}

/** The strongest thing that speaks for a judgement, or ''. */
export const topReason = (t: Thought, seat: string, against = true) =>
  t.why[seat]?.find((r) => (against ? r.weight > 0 : r.weight < 0))?.text ?? '';
/** Whether anything but a tell or a silence speaks against a seat. */
export const grounds = (t: Thought, seat: string) =>
  !!t.why[seat]?.some((r) => r.weight > 0 && !r.slight);
/** Other living players, likeliest Horror first. Ties keep seat order. */
export const suspects = (chances: Record<string, number>) =>
  Object.keys(chances)
    .filter((id) => chances[id] > 0)
    .sort((a, b) => chances[b] - chances[a]);
