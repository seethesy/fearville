// What a player tells of themselves, and of what others told them in private.
// A Good player weighs three things: how far they trust whoever would hear
// it, what Evil would gain from it, and how much it matters right now.
import { lies } from './bluff.ts';
import { facts, factKey, shared } from './hearing.ts';
import { atLeast, nameOfRole, OPENS, WORTH } from './lore.ts';
import { clears } from './reasons.ts';
import { claimedRoles, isDead, nameIn } from './record.ts';
import { STYLES } from './style.ts';
import { exposed, otherTale, toldThem } from './tales.ts';
import { claimKey, sentence } from './talk-text.ts';
import { topReason, type Thought } from './think.ts';
import { claimContradictions, clashesWith } from './truth.ts';
import type {
  Claim,
  Draw,
  Fact,
  Ground,
  Learned,
  Option,
  PublicRecord,
  Sight,
  Skill,
} from './types.ts';

/** When a turn to speak comes. */
export type Moment = 'day' | 'defense';
export type Ctx = Sight & {
  thought: Thought;
  draw: Draw;
  name: (id: string) => string;
  moment: Moment;
  /** The others in the conversation, or null at the open table. */
  others: string[] | null;
  /** The table with everything this seat heard. */
  record: PublicRecord;
  /** The table with what everybody who listens now has heard, too. */
  common: PublicRecord;
  dead: boolean;
  /** Said that somebody accused them, or asked them, today. */
  accused: boolean;
  /** How many of them today. */
  accusers: number;
  asked: { role: boolean; result: boolean };
};
export type Say = Option<Claim | null>;

export const list = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : names[0];
const pct = (n: number) => `${Math.round(n * 100)}%`;

// ------------------------------------------------------- whom and how much

/** How much each skill minds that Evil may hear something. */
const CARE: Record<Skill, number> = {
  New: 0.15,
  Casual: 0.4,
  Skilled: 0.6,
  Expert: 0.7,
};
/** The chance that any other player is Evil, before anything is known. */
const unknown = ({ seats, counts }: PublicRecord) =>
  (counts.haunts + counts.horrors) / Math.max(1, seats.length - 1);
/** Somebody is trusted who is this much less likely to be Evil than that. */
const TRUSTED = 0.8;
/** Whom a player trusts, most of all first. */
export const trusted = (
  { open }: Pick<Sight, 'open'>,
  { evil }: Thought,
): string[] =>
  Object.keys(evil)
    .filter((id) => evil[id] < TRUSTED * unknown(open))
    .sort((a, b) => evil[a] - evil[b]);

/** How sure a player is that nobody Evil hears what they say to `others`. */
function safety(
  { mind, thought }: Pick<Ctx, 'mind' | 'thought'>,
  others: readonly string[] | null,
): number {
  if (!others) return 0;
  // Whoever lies acts as an honest player would, who does not know them.
  if (lies({ mind })) return 0.7 ** others.length;
  return others.reduce((p, id) => p * (1 - (thought.evil[id] ?? 0.5)), 1);
}
const livingOf = ({ view }: Pick<Sight, 'view'>) =>
  view.players.filter((p) => p.publicAlive).length;
/**
 * Whether the vote of this day can be the last. After a wrong execution and a
 * night, a player who sees it coming has nobody left to tell.
 */
export const decisive = (sight: Sight) =>
  livingOf(sight) <= 4 && atLeast(sight.mind.cpu.skill, 'Casual');

/** How much it matters that it is said now, from 0 to 1, and why. */
function urgency(c: Ctx): { level: number; why: string } {
  if (c.dead)
    return { level: 1, why: 'I am dead and have nothing left to hide.' };
  if (c.view.active?.target === c.mind.seat)
    return { level: 1, why: 'They vote on me, so I say what I am.' };
  if (decisive(c))
    return {
      level: atLeast(c.mind.cpu.skill, 'Skilled') ? 1 : 0.5,
      why: 'This vote can end the game, so I keep nothing back.',
    };
  // One voice is no danger yet to somebody who knows the game.
  const level = atLeast(c.mind.cpu.skill, 'Casual')
    ? Math.min(0.7, 0.2 * c.accusers)
    : c.accusers && 0.6;
  return level
    ? { level, why: 'I am accused, so I say what I am.' }
    : { level: 0, why: '' };
}
/** What is lost when Evil learns who holds `role`, for all a player knows. */
function price(c: Ctx, role: string, urgent: number): number {
  return (
    CARE[c.mind.cpu.skill] *
    (WORTH[role] ?? 0.3) *
    (1 - safety(c, c.others)) *
    (1 - urgent)
  );
}
/**
 * The reason for an accusation as it is said to these listeners. A player who
 * keeps their own role, or one they were told in private, to themselves does
 * not point to it here, unless they are sure enough of the target.
 */
export function covered(c: Ctx, target: string, g: Ground): Ground {
  if (g.kind !== 'result') return g;
  const about = facts(c.common.spoken);
  const open = about.some(
    ({ by, claim }) =>
      by === g.by &&
      (g.by === c.mind.seat || claim.kind === 'result') &&
      (claim.kind === 'role' ||
        (claim.kind === 'result' && claim.night === g.night)),
  );
  if (open || (c.thought.horror[target] ?? 0) >= 0.5) return g;
  const role =
    g.by === c.mind.seat
      ? story(c, c.others).role
      : (c.thought.claims[g.by] ?? '');
  return price(c, role, urgency(c).level) > 0.12 ? { kind: 'hunch' } : g;
}
/** Added to the wish to share something in private: what trust is worth. */
const warmth = (c: Ctx) => (c.others ? 0.5 * (safety(c, c.others) - 0.65) : 0);
/** Why these listeners may know it. */
function confides(c: Ctx): string {
  const { others, thought, name } = c;
  if (!others) return '';
  const risk = 1 - safety(c, others);
  const who = list(others.map(name));
  if (!others.every((id) => trusted(c, thought).includes(id)))
    return ` I am not sure of ${who}: Evil hears it with a chance of ${pct(risk)}.`;
  const reason = topReason(thought, others[0], false);
  return ` I trust ${who}${reason && others.length === 1 ? `: ${reason}` : ''}.`;
}

// ----------------------------------------------------------- of themselves

/**
 * The role this seat tells these listeners it has, and what it says it
 * learned. Null stands for the whole table.
 */
export function story(
  { mind, open }: Pick<Sight, 'mind' | 'open'>,
  others: readonly string[] | null = null,
): {
  role: string;
  learned: Learned[];
} {
  const tale = toldThem({ mind, open }, others);
  if (tale) return { role: tale, learned: mind.tales![tale] };
  if (mind.bluff) return { role: mind.bluff, learned: mind.made };
  // A Fractured player keeps to one of their two roles, the one that has
  // told them something.
  const role =
    mind.curse === 'fractured'
      ? (mind.results[0]?.result.ability ?? mind.roles[0] ?? '')
      : mind.role;
  return {
    role,
    learned: mind.results.filter((l) => l.result.ability === role),
  };
}
export const saidBefore = (c: Ctx, claim: Claim) =>
  c.common.spoken.some(
    (s) => s.by === c.mind.seat && claimKey(s.claim) === claimKey(claim),
  );
export function say(c: Ctx, claim: Claim, score: number, why: string): Say {
  return {
    value: claim,
    label: sentence(plain(claim), c.mind.seat, c.name),
    score,
    why,
    ...('target' in claim && {
      on: [claim.target],
      tone: toneOf(claim),
    }),
  };
}
/** A claim without the reason given for it. */
const plain = (claim: Claim): Claim =>
  claim.kind === 'accuse' ? { ...claim, ground: undefined } : claim;
const toneOf = (claim: Claim): Say['tone'] =>
  claim.kind === 'defend' || (claim.kind === 'vote' && !claim.yes)
    ? 'for'
    : claim.kind === 'ask'
      ? 'probe'
      : 'against';

export function ownRole(c: Ctx): Say[] {
  const { role } = story(c, c.others);
  if (!role || saidBefore(c, { kind: 'role', role })) return [];
  const { mind, view } = c;
  const style = STYLES[mind.cpu.archetype];
  const able = atLeast(mind.cpu.skill, 'Skilled');
  // Whoever knows the game waits for as long as their role is worth hiding,
  // but not from somebody they trust.
  const [wait, reason] = OPENS[role] ?? [
    0,
    'The town should know who holds what.',
  ];
  const urgent = urgency(c);
  let score =
    0.4 +
    0.12 *
      (view.day - style.opens - (able ? wait * (1 - safety(c, c.others)) : 0)) -
    price(c, role, urgent.level) -
    exposed(c, c.others, role) +
    warmth(c);
  let why = c.others
    ? 'They should know what I am.'
    : able
      ? reason
      : 'The town should know who holds what.';
  if (mind.cpu.archetype === 'Bluffer' && !lies(c) && view.day < 3) {
    score -= 0.2;
    why = 'I have hidden my role long enough.';
  }
  if (c.others && mind.side === 'evil') {
    score += 0.15;
    why = 'They will trust me sooner if I tell them something.';
  }
  if (c.asked.role) {
    score += 0.3;
    why = 'I was asked.';
  }
  if (urgent.level) {
    score += 0.4 * urgent.level;
    if (urgent.level > 0.3) ({ why } = urgent);
  }
  if (lies(c))
    why += ` That is not my role.${
      role !== mind.bluff
        ? ' It is what I told them before.'
        : mind.pact
          ? ` ${mind.strayed ?? 'It is what we agreed on.'}`
          : ''
    }`;
  else why += confides(c);
  const usual = say(c, { kind: 'role', role }, score, why);
  const tale = otherTale(c, c.others, c.draw);
  return tale
    ? [
        usual,
        say(
          c,
          { kind: 'role', role: tale.role },
          score + tale.gain,
          `${tale.why} That is not my role either.`,
        ),
      ]
    : [usual];
}

/** What a result does for the town: whom it speaks against or clears. */
function weightOf(c: Ctx, { result: r }: Learned): number {
  switch (r.ability) {
    case 'detective':
      return r.yes ? 0.4 : 0.25;
    case 'judge':
      return r.same ? 0.15 : 0.25;
    case 'watchman':
      return r.visitors.length && isDead(c.open, r.seat) ? 0.45 : 0.12;
    case 'tracker':
      return r.visited.some((id) => isDead(c.open, id)) ? 0.45 : 0.1;
    case 'exorcist':
      return r.curse ? 0.3 : 0.05;
    case 'apothecary':
      return r.yes ? 0.25 : 0.05;
    case 'doctor':
    case 'bodydouble':
    case 'hofmedium':
      return 0;
    default:
      return 0.2;
  }
}
/**
 * Whether a result settles the vote that is on, or the one that is coming: it
 * clears whoever is up, or speaks against the likeliest Horror.
 */
function settles(c: Ctx, { result: r }: Learned): boolean {
  if (!atLeast(c.mind.cpu.skill, 'Casual')) return false;
  const up = c.view.active?.target;
  if (up && r.ability === 'detective' && r.seats.includes(up)) return true;
  const { horror } = c.thought;
  return Object.keys(horror).some(
    (id) => (id === up || horror[id] >= 0.5) && !clears(r, id) && names(r, id),
  );
}
/** Whether a result is about that player. */
const names = (r: Learned['result'], id: string) =>
  ('seats' in r && r.seats.includes(id)) ||
  ('seat' in r && r.seat === id) ||
  (r.ability === 'watchman' && r.visitors.includes(id));

export function results(c: Ctx): Say[] {
  const { role, learned } = story(c, c.others);
  const claimed = claimedRoles(c.common)[c.mind.seat] === role;
  const told = (night: number) =>
    c.common.spoken.some(
      ({ by, claim }) =>
        by === c.mind.seat && claim.kind === 'result' && claim.night === night,
    );
  const now = urgency(c);
  return learned.flatMap((l): Say[] => {
    const claim: Claim = { kind: 'result', night: l.night, result: l.result };
    if (told(l.night)) return [];
    const settling = settles(c, l);
    const urgent = Math.max(now.level, settling ? 0.8 : 0);
    let score =
      0.3 +
      weightOf(c, l) +
      (claimed ? 0.15 : 0) +
      (settling ? 0.2 : 0) +
      warmth(c) -
      (claimed ? 0 : exposed(c, c.others, role)) -
      // What somebody learned tells what they are.
      (claimed ? 0 : price(c, role, urgent));
    let why = settling
      ? 'It settles whom we should vote for.'
      : 'This helps the town to place somebody.';
    if (c.asked.result) {
      score += 0.2;
      why = 'I was asked what I learned.';
    }
    if (c.dead) score += 0.25;
    else if (now.level) {
      score += decisive(c) ? 0.3 : 0.15 * now.level;
      if (decisive(c)) ({ why } = now);
    }
    if (lies(c)) {
      why =
        'I made this up. ' +
        (c.asked.result ? 'I was asked.' : 'It leads the town away from us.');
      if (c.mind.side === 'neutral')
        why = 'I made this up, so that nobody asks what I am.';
      // A story grows doubtful with every clash.
      if (atLeast(c.mind.cpu.skill, 'Skilled'))
        score -= 0.25 * clashesWith(claim, c.mind.seat, c.record);
    } else why += confides(c);
    return [say(c, claim, score, why)];
  });
}

// -------------------------------------------------------------- of others

/** How keen each skill is to compare what one player told different people. */
const COMPARES: Record<Skill, number> = {
  New: 0.05,
  Casual: 0.12,
  Skilled: 0.22,
  Expert: 0.25,
};
/**
 * What somebody told this player in private and those who listen now have not
 * heard. Players compare notes by it: whoever told two of them two stories is
 * found out.
 */
export function passingOn(c: Ctx): Say[] {
  const { mind, others, thought } = c;
  if (!mind.heard.length || lies(c)) return [];
  const known = new Set(facts(c.common.spoken).map(factKey));
  const first = new Set<string>();
  const { level, why: now } = urgency(c);
  const skill = COMPARES[mind.cpu.skill];
  const doubtful = new Set(
    claimContradictions(facts(c.record.spoken), c.record)
      .filter((x) => x.kind === 'own-words')
      .map((x) => x.speakers[0]),
  );
  return mind.heard.flatMap((s): Say[] => {
    const { by, claim } = s;
    if (by === mind.seat || others?.includes(by)) return [];
    if (claim.kind !== 'role' && claim.kind !== 'result') return [];
    const key = factKey(s);
    if (known.has(key) || first.has(key)) return [];
    first.add(key);
    const evil = thought.evil[by] ?? 0;
    const caught = doubtful.has(by);
    const role = claim.kind === 'role' ? claim.role : claim.result.ability;
    // To tell on somebody is no harm to the town, and a friend's secret is.
    const cost = caught ? 0 : price(c, role, level) * (1 - evil) * 1.3;
    const use =
      claim.kind === 'role' ? 0.2 + 0.5 * evil : 0.15 + weightOf(c, claim);
    const score =
      use + skill + warmth(c) - cost + (caught ? 0.3 : 0) + 0.2 * level;
    const why = caught
      ? `${c.name(by)} told two people two different things.`
      : level && !others
        ? now
        : claim.kind === 'role'
          ? `I want to know whether ${c.name(by)} told others the same.`
          : `They should know what ${c.name(by)} learned.`;
    return [
      say(
        c,
        { kind: 'told', by, fact: claim as Fact },
        score,
        why + confides(c),
      ),
    ];
  });
}

// ----------------------------------------------------------- what is kept

/** What a player has not told `others` yet: their role, or a night. */
export function untold(
  sight: Sight,
  others: readonly string[] | null,
): { role: boolean; results: boolean } {
  const { role, learned } = story(sight, others);
  const mine = shared(sight, others).filter((s) => s.by === sight.mind.seat);
  const nights = new Set(
    mine.flatMap(({ claim }) => (claim.kind === 'result' ? [claim.night] : [])),
  );
  return {
    role:
      !!role &&
      !nights.size &&
      !mine.some(({ claim }) => claim.kind === 'role'),
    results: learned.some((l) => !nights.has(l.night)),
  };
}
/**
 * Why a player says nothing of what they are or know to whoever listens, for
 * the log. Empty when they have told it or have nothing to tell.
 */
export function keeps(
  sight: Sight,
  thought: Thought,
  others: readonly string[] | null,
): string {
  const { mind, open } = sight;
  if (lies(sight) || isDead(open, mind.seat)) return '';
  const left = untold(sight, others);
  if (!left.role) return '';
  const name = nameIn(open);
  const friends = trusted(sight, thought).filter((id) => !isDead(open, id));
  const what = `I am the ${nameOfRole(story(sight).role)}${left.results ? ' and have learned something' : ''}`;
  return `${what}, and I keep it from ${others ? list(others.map(name)) : 'the table'}. ${
    friends.length
      ? `I trust ${list(friends.slice(0, 3).map(name))}.`
      : 'I trust nobody yet.'
  }`;
}
