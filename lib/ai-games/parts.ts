// The seven parts of a player's enjoyment, measured from what a game's log
// holds. A saved game is measured the same way as one just played, so nothing
// here may ask for more than every log has.
import { role as roleOf } from '../game/types.ts';
import type { WinningSide } from '../game/winner.ts';
import type { LogSeat } from './entries.ts';
import type { Parts } from './enjoyment.ts';
import type { MatchEvent } from './events.ts';

const clamp = (share: number) => Math.min(1, Math.max(0, share));
const outOfTen = (share: number) => Math.round(clamp(share) * 100) / 10;
export const mean = (list: readonly number[]) =>
  list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;

export type Death = {
  /** Such as "night 3". */
  at: string;
  order: number;
  /** The event that says so. */
  n: number;
  how: 'killed' | 'executed';
};
/** Nights and days in the order they come: night 1, day 1, night 2. */
export const orderOf = (e: Pick<MatchEvent, 'phase' | 'cycle'>) =>
  e.phase === 'night' ? e.cycle * 2 - 1 : e.cycle * 2;
const when = (e: Pick<MatchEvent, 'phase' | 'cycle'>) =>
  `${e.phase === 'night' ? 'night' : 'day'} ${e.cycle}`;
/** The last event says how it ended; the phase after it is not a day more. */
const lastOrder = (events: readonly MatchEvent[]) =>
  Math.max(
    1,
    ...events.filter((e) => e.phase !== 'ended').map((e) => orderOf(e)),
  );

export function deathsIn(events: readonly MatchEvent[]): Map<string, Death> {
  const deaths = new Map<string, Death>();
  const dies = (seat: string, e: MatchEvent, how: Death['how']) => {
    if (!deaths.has(seat))
      deaths.set(seat, { at: when(e), order: orderOf(e), n: e.n, how });
  };
  for (const e of events) {
    if (e.type !== 'death') continue;
    if (e.died)
      dies(e.seat, e, e.cause === 'execution' ? 'executed' : 'killed');
    if (e.haunt) dies(e.haunt, e, 'killed');
  }
  return deaths;
}

/** Whether a yes or a no was what the voter's side needs, or null. */
export function helps(
  voter: LogSeat,
  target: LogSeat,
  yes: boolean,
): boolean | null {
  if (voter.side === 'neutral')
    // A Neutral player has a person to doom or to protect, or no side to take.
    return voter.charge === target.id
      ? yes === (voter.role === 'executioner')
      : null;
  // Both sides lose when the Jester is executed.
  if (target.role === 'jester') return !yes;
  return voter.side === 'evil'
    ? yes === (target.side !== 'evil')
    : yes === (target.side === 'evil');
}

// ------------------------------------------------- what a whole game was like

/** What everybody believed at the end of one day. */
type Dusk = {
  day: number;
  /** Who can still be the Horror. */
  living: string[];
  knows: Set<string>;
  /** Who each player suspects most, and next, with the chance of each. */
  top: Map<string, { seat: string; chance: number }[]>;
};
export type Story = {
  seats: readonly LogSeat[];
  events: readonly MatchEvent[];
  winner: WinningSide;
  deaths: Map<string, Death>;
  horrors: string[];
  dusks: Dusk[];
  /** The last night or day, counted as `orderOf` does. */
  last: number;
  days: number;
};
export function storyOf(
  seats: readonly LogSeat[],
  events: readonly MatchEvent[],
  winner: WinningSide,
): Story {
  const deaths = deathsIn(events);
  const last = lastOrder(events);
  return {
    seats,
    events,
    winner,
    deaths,
    last,
    days: Math.max(1, Math.floor(last / 2)),
    horrors: seats
      .filter((s) => roleOf(s.role)?.team === 'demon')
      .map((s) => s.id),
    dusks: events.flatMap((e) =>
      e.type === 'beliefs'
        ? [
            {
              day: e.cycle,
              living: seats
                .filter((s) => (deaths.get(s.id)?.n ?? Infinity) > e.n)
                .map((s) => s.id),
              knows: new Set(e.seats.filter((s) => s.knows).map((s) => s.seat)),
              top: new Map(e.seats.map((s) => [s.seat, s.top])),
            },
          ]
        : [],
    ),
  };
}

/**
 * The chance `by` gives a player of being the Horror. A log names only the
 * two each suspects most; the rest share what those two leave.
 */
function chanceOf(dusk: Dusk, by: string, suspect: string): number {
  const top = dusk.top.get(by) ?? [];
  const named = top.find((x) => x.seat === suspect);
  if (named) return named.chance;
  if (!dusk.living.includes(suspect)) return 0;
  const others = dusk.living.filter(
    (id) => id !== by && !top.some((x) => x.seat === id),
  ).length;
  const left = 1 - top.reduce((all, x) => all + x.chance, 0);
  return others ? clamp(left) / others : 0;
}
const onHorror = (s: Story, dusk: Dusk, by: string) =>
  clamp(s.horrors.reduce((all, id) => all + chanceOf(dusk, by, id), 0));
/** What the living who are not Evil make of the real Horror, on average. */
const townOn = (s: Story, dusk: Dusk) =>
  mean(
    s.seats
      .filter((x) => x.side !== 'evil' && dusk.living.includes(x.id))
      .map((x) => onHorror(s, dusk, x.id)),
  );

/**
 * How near the loser came, from 0 to 1. A Good win is closer the fewer are
 * left alive; an Evil win, the nearer the Horror once came to execution. A
 * Jester beats both sides: the closer the nearer of them was.
 */
function closeness(s: Story): number {
  const alive = s.seats.length - s.deaths.size;
  const few = 1 - Math.max(0, alive - 2) / Math.max(1, s.seats.length - 3);
  if (s.winner === 'good') return few;
  const share = s.events.flatMap((e) =>
    e.type === 'ballot' && s.horrors.includes(e.target) && e.needed
      ? [Math.min(1, e.count / e.needed)]
      : [],
  );
  const caught = 0.2 + 0.8 * Math.max(0, ...share);
  return s.winner === 'evil' ? caught : Math.max(few, caught);
}

/**
 * Whether both sides had a real chance late in the game. Half of it is how
 * near the loser came. The other half is the later half of the evenings: a
 * town that has no idea leaves Good none, one that is certain leaves Evil
 * none, and even chances leave both one.
 */
function fairness(s: Story): number {
  const late = s.dusks.slice(Math.floor(s.dusks.length / 2));
  const open = late.map((d) => 1 - Math.abs(2 * townOn(s, d) - 1));
  return (closeness(s) + Math.max(0, ...open)) / 2;
}

// ---------------------------------------------------- what it was like for one

/** With fewer evenings than this there was no time for suspense to build. */
const EVENINGS = 3;
/**
 * How open the question was as each day ended. The likeliest suspect at even
 * chances is the most the next night or vote can still settle; near none or
 * near certain, little is left to come. An Evil player who knows the Horror
 * is measured by whom the table suspects.
 */
function suspense(s: Story, me: string): number {
  const open = s.dusks.map((d) => {
    const chance = d.top.get(me)?.[0]?.chance ?? 0;
    return 4 * chance * (1 - chance);
  });
  return open.reduce((a, b) => a + b, 0) / Math.max(EVENINGS, s.dusks.length);
}

/**
 * The two largest turns their suspicion took, on average: from one evening
 * to the next, and from the last one to the truth for a player who did not
 * know it. A turn from certain of one player to certain of another is 1.
 */
function surprise(s: Story, me: string): number {
  const everybody = s.seats.map((x) => x.id);
  // Before the first evening anybody else can be the Horror.
  const before: Dusk = {
    day: 0,
    living: everybody,
    knows: new Set(),
    top: new Map(),
  };
  const line = [before, ...s.dusks];
  const turns = s.dusks.map((dusk, i) =>
    Math.max(
      0,
      ...everybody
        .filter((id) => id !== me)
        .map((id) =>
          Math.abs(chanceOf(dusk, me, id) - chanceOf(line[i], me, id)),
        ),
    ),
  );
  const knew = s.horrors.includes(me) || line.some((d) => d.knows.has(me));
  if (!knew) turns.push(1 - onHorror(s, line.at(-1)!, me));
  const [first = 0, second = 0] = turns.toSorted((a, b) => b - a);
  return (first + second) / 2;
}

/** The nights and days on which a choice of theirs changed the game. */
function changes(s: Story, me: string): { nights: Set<number>; all: number } {
  const nights = new Set<number>();
  const days = new Set<number>();
  // Whom they went to this night, and as what.
  let out: { targets: string[]; as: string } | null = null;
  // Whom they nominated or voted for since the last night.
  let wanted = new Set<string>();
  for (const e of s.events) {
    const order = orderOf(e);
    if (e.type === 'phase') {
      out = null;
      if (e.phase === 'night') wanted = new Set();
    } else if (e.type === 'visit' && e.seat === me)
      out = { targets: e.targets, as: roleOf(e.role)?.name ?? '' };
    // An answer, a curse, a fear: the ability did something.
    else if (e.type === 'tell' && e.seat === me && out?.targets.length) {
      if (e.effects.length || e.true !== undefined) nights.add(order);
    } else if (e.type === 'death' && e.phase === 'night') {
      // They killed that player, or were with one somebody failed to kill.
      const killer = !!out && e.cause.split(', ')[0] === out.as;
      if (out?.targets.includes(e.seat) && killer === e.died) nights.add(order);
    } else if (e.type === 'ballot') {
      if (e.by === me || e.yes.includes(me)) wanted.add(e.target);
      // One vote short, with their no among those that stopped it.
      if (!e.passed && e.count === e.needed - 1 && e.no.includes(me))
        days.add(order);
    } else if (e.type === 'execution' && wanted.has(e.seat)) days.add(order);
    else if (e.type === 'ruling' && e.seat === me && e.works) days.add(order);
    else if (e.type === 'declare' && e.seat === me && e.what === 'death')
      if (e.target) days.add(order);
  }
  return { nights, all: nights.size + days.size };
}
/** Two of three nights and days are as much as anybody can hope for. */
const agency = (s: Story, me: string) =>
  changes(s, me).all / ((s.last * 2) / 3);

/** The share of the others who suspect a player most as a day ends. */
function suspected(dusk: Dusk, seat: string): number {
  const others = [...dusk.top].filter(
    ([id, top]) => id !== seat && !dusk.knows.has(id) && top.length,
  );
  return mean(others.map(([, top]) => Number(top[0].seat === seat)));
}
/** Believed by so many that no more than this share suspects them most. */
const BELIEVED = 0.2;
const LANDED = 1 / 3;
/** So many sparks a day make it a lively game for a player. */
const SPARKS = 2.5;
/**
 * What they said about themselves that was believed (a lie or not), whom
 * they accused with effect, and that somebody else spoke up for them: each
 * once a day at most.
 */
function social(s: Story, me: string): number {
  let sparks = 0;
  for (let day = 1; day <= s.days; day++) {
    const today = s.events.filter(
      (e) => e.phase !== 'night' && e.cycle === day,
    );
    const dusk = s.dusks.find((d) => d.day === day);
    const said = today.flatMap((e) =>
      e.type === 'say' && e.claim ? [{ by: e.seat, claim: e.claim }] : [],
    );
    const condemned = new Set(
      today.flatMap((e) => (e.type === 'ballot' && e.passed ? [e.target] : [])),
    );
    const spoke = said.some(
      ({ by, claim }) =>
        by === me && (claim.kind === 'role' || claim.kind === 'result'),
    );
    if (spoke && !condemned.has(me) && dusk && suspected(dusk, me) <= BELIEVED)
      sparks++;
    const landed = said.some(
      ({ by, claim }) =>
        by === me &&
        claim.kind === 'accuse' &&
        (condemned.has(claim.target) ||
          (!!dusk && suspected(dusk, claim.target) >= LANDED)),
    );
    if (landed) sparks++;
    const defended = said.some(
      ({ by, claim }) =>
        by !== me && claim.kind === 'defend' && claim.target === me,
    );
    if (defended) sparks++;
  }
  return sparks / (s.days * SPARKS);
}

/** Whether a choice is something done, and not a chance let go by. */
const acts = (e: MatchEvent): boolean =>
  (e.type === 'visit' && e.targets.length > 0) ||
  (e.type === 'say' && !!e.claim) ||
  (e.type === 'nominate' && !!e.target) ||
  (e.type === 'vote' && e.yes !== null) ||
  (e.type === 'declare' && !!e.target);
/** A night or day alive counts in full, one dead but taking part for half. */
function presence(s: Story, me: string): number {
  const alive = s.deaths.get(me)?.order ?? s.last;
  const after = new Set(
    s.events
      .filter(
        (e) => 'seat' in e && e.seat === me && orderOf(e) > alive && acts(e),
      )
      .map(orderOf),
  );
  return (alive + after.size / 2) / s.last;
}

/**
 * How well they played: the average of whichever of these they had the
 * chance to show. Votes and accusations their side needed; nights on which
 * their ability did something; and a good read of the Horror, or for an Evil
 * player how far the others were kept from one.
 */
function mastery(s: Story, seat: LogSeat): number {
  const known = new Map(s.seats.map((x) => [x.id, x]));
  const share = (list: readonly (boolean | null)[]) => {
    const counted = list.filter((x) => x !== null);
    return counted.length ? [mean(counted.map(Number))] : [];
  };
  const votes = s.events.flatMap((e) =>
    e.type === 'ballot' && [...e.yes, ...e.no].includes(seat.id)
      ? [helps(seat, known.get(e.target)!, e.yes.includes(seat.id))]
      : [],
  );
  // An accusation asks for a yes.
  const accused = s.events.flatMap((e) =>
    e.type === 'say' && e.seat === seat.id && e.claim?.kind === 'accuse'
      ? [helps(seat, known.get(e.claim.target)!, true)]
      : [],
  );
  const { nights } = changes(s, seat.id);
  const visits = new Set(
    s.events.flatMap((e) =>
      e.type === 'visit' && e.seat === seat.id && e.targets.length
        ? [orderOf(e)]
        : [],
    ),
  );
  const last = s.dusks.at(-1);
  const read = !last
    ? []
    : seat.side === 'evil'
      ? [1 - townOn(s, last)]
      : [Math.max(...s.dusks.map((d) => onHorror(s, d, seat.id)))];
  return mean([
    ...share(votes),
    ...share(accused),
    ...share([...visits].map((order) => nights.has(order))),
    ...read,
  ]);
}

/** What the game was like for each seat, seat 1 first. */
export function partsOf(s: Story): Parts[] {
  const fair = outOfTen(fairness(s));
  return s.seats.map((seat) => ({
    suspense: outOfTen(suspense(s, seat.id)),
    surprise: outOfTen(surprise(s, seat.id)),
    agency: outOfTen(agency(s, seat.id)),
    social: outOfTen(social(s, seat.id)),
    presence: outOfTen(presence(s, seat.id)),
    mastery: outOfTen(mastery(s, seat)),
    fairness: fair,
  }));
}
