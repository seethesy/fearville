// The story threads: questions that real effects have opened and that a
// later truthful clue can speak to. A thread is worked out from the facts
// the server delivered, in the order it delivered them, so the same facts
// always give the same threads however often or in whatever order they are
// supplied. Nothing here reads chat, names, notes or message text, decides
// what anyone believes, or changes the game.
//
// Three templates:
// - Red Herring: a working Detective was told Yes about a pair with no
//   Horror in it, because the Detective's designated Sinful Villager or a
//   Sinful curse registered as one. The misleading result has a real
//   mechanical cause.
// - Contradiction: two comparable results that cannot both be true, one of
//   them told to an impaired player. Comparable means the same kind of
//   claim about the same seats or the same role, on the same night, before
//   any of those seats changed role, with the answer about the seats the
//   player chose, and both held by one audience: the same player, or a
//   result made public. Results told privately to different players never
//   count as known together.
// - Revelation: a delivered clue that tells two earlier facts apart, so a
//   seat they both speak of is settled where it was not before.
import { team } from '../hms.ts';
import { isPlusScript } from '../types.ts';
import type { DeliveredFact, StoredFact } from './facts.ts';

export type ThreadSettings = {
  /** Names these settings. */
  version: string;
  /** Threads open at once at a Standard table. */
  standard: number;
  /** Threads open at once at a Plus table. */
  plus: number;
  /** How often one thread may be developed in one cycle (a night and its day). */
  perCycle: number;
  /** Cycles with nothing new before an open thread expires. */
  expiry: number;
  /** Threads kept at most, open and closed together. */
  limit: number;
};
export const THREAD_SETTINGS: ThreadSettings = {
  version: 'threads-1',
  standard: 2,
  plus: 3,
  perCycle: 1,
  expiry: 2,
  limit: 12,
};

export type ThreadKind = 'red-herring' | 'contradiction' | 'revelation';
/**
 * Open, developed by new evidence, or offered (a clue that speaks to it was
 * delivered); then resolved by a recorded event, expired with nothing new,
 * or abandoned once it cannot go anywhere.
 */
export type ThreadStage =
  | 'open'
  | 'developed'
  | 'offered'
  | 'resolved'
  | 'expired'
  | 'abandoned';
export type StoryThread = {
  /** The template and the facts that opened it. */
  id: string;
  kind: ThreadKind;
  /** The seats it concerns, sorted. */
  seats: string[];
  /** The facts that opened it, in delivery order. */
  sources: string[];
  /**
   * The seat whose real role settles it and that role: the seat a Detective
   * was wrongly answered for, the seat whose role two results disagree
   * about, or the seat a revelation settled.
   */
  subject: { seat: string; role: string };
  /** What makes a result mislead: a registration or an impaired player. */
  cause?: 'designated' | 'curse' | 'impairment';
  stage: ThreadStage;
  /** The cycle it opened in and the last cycle it changed in. */
  opened: number;
  active: number;
  /** Later results that matched it, each counted once. */
  developments: string[];
  /**
   * Delivered clues that speak to it and who received each. A delivery is
   * an opportunity offered, never a claim that anyone understood it.
   */
  offered: { fact: string; recipient: string; cycle: number }[];
  /** The recorded event that resolved it. */
  resolvedBy?: string;
  /** 1 while fresh, halved for every full cycle with nothing new. */
  salience: number;
};
export type ThreadBook = {
  settings: string;
  threads: StoryThread[];
  /** Threads that would have opened while the open limit was full. */
  declined: number;
  /** Deliveries recorded, corrected ones included. */
  delivered: number;
  /** Of those, deliveries a later correction withdrew. */
  corrected: number;
};
/** Where the book is read: the cycle (the night count) and who has left. */
export type BookContext = {
  cycle: number;
  departed?: readonly string[];
  plus?: boolean;
};

type Fact = DeliveredFact & Partial<StoredFact>;

const OPEN: readonly ThreadStage[] = ['open', 'developed', 'offered'];
export const isOpen = (t: StoryThread) => OPEN.includes(t.stage);
/** Evidence: a result told to a working player and never withdrawn. */
export const isEvidence = (f: Fact) => f.sound && f.corrected === undefined;
const isClue = (f: Fact) => f.ability !== 'detective' && !!f.role;
const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort();
const overlaps = (a: readonly string[], b: readonly string[]) =>
  a.some((id) => b.includes(id));
const within = (a: readonly string[], b: readonly string[]) =>
  a.every((id) => b.includes(id));
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Facts in the order they were delivered: by night, then by the revision
 * that delivered them, then by id. Supplied twice, one copy counts: one
 * never withdrawn if there is one, else the last supplied. A fact a reload
 * withdrew and the server then delivered again is evidence again.
 */
export function deliveryOrder<F extends Fact>(facts: readonly F[]): F[] {
  const byId = new Map<string, F>();
  for (const f of facts) {
    const seen = byId.get(f.id);
    if (!seen || seen.corrected !== undefined || f.corrected === undefined)
      byId.set(f.id, f);
  }
  return [...byId.values()].sort(
    (a, b) =>
      a.night - b.night ||
      (a.rev ?? Infinity) - (b.rev ?? Infinity) ||
      byText(a.id, b.id),
  );
}
/** `later` was delivered after `earlier`: a later night, or a later revision. */
const after = (later: Fact, earlier: Fact) =>
  later.night > earlier.night ||
  (later.night === earlier.night &&
    later.rev !== undefined &&
    earlier.rev !== undefined &&
    later.rev > earlier.rev);

// ---------------------------------------------------------------- templates

/** The seats a Detective's result was about differ from those chosen. */
const redirected = (f: Fact) =>
  !!f.asked && !(f.asked.length === f.seats.length && within(f.asked, f.seats));
/** No seat both facts speak of changed role between them. */
const sameRoles = (a: Fact, b: Fact) =>
  Object.entries(a.truth ?? {}).every(
    ([seat, role]) => b.truth?.[seat] === undefined || b.truth[seat] === role,
  );
const isHorror = (role: string | undefined) => !!role && team(role) === 'demon';

/**
 * Two results are comparable when they are the same kind of claim about
 * the same subject (the same seats, or the holder of the same role), on the
 * same night, with no role change between them and no redirection, and one
 * audience holds both. A result explained by a registration is a Red
 * Herring, never a contradiction.
 */
export function comparable(a: Fact, b: Fact): boolean {
  if (a.id === b.id || a.night !== b.night) return false;
  if (!(a.recipient === b.recipient || a.shared || b.shared)) return false;
  if (redirected(a) || redirected(b) || !sameRoles(a, b)) return false;
  if ([a, b].some((f) => f.mistaken?.length)) return false;
  const clueA = isClue(a);
  const clueB = isClue(b);
  if (clueA && clueB) return a.role === b.role;
  if (!clueA && !clueB) return overlaps(a.seats, b.seats);
  const clue = clueA ? a : b;
  const answer = clueA ? b : a;
  return isHorror(clue.role) && overlaps(clue.seats, answer.seats);
}
/** Comparable results that cannot both be true. */
export function incompatible(a: Fact, b: Fact): boolean {
  if (!comparable(a, b)) return false;
  const clueA = isClue(a);
  const clueB = isClue(b);
  // One holder of a role: two clues placing it in pairs with no seat in
  // common cannot both hold.
  if (clueA && clueB) return !overlaps(a.seats, b.seats);
  if (!clueA && !clueB) {
    if (a.answer === b.answer) return false;
    const yes = a.answer === 'Yes' ? a : b;
    const no = a.answer === 'Yes' ? b : a;
    return within(yes.seats, no.seats);
  }
  const clue = clueA ? a : b;
  const answer = clueA ? b : a;
  return answer.answer === 'No' && within(clue.seats, answer.seats);
}

/**
 * The seat a role clue settles: with every clue naming one role in pairs
 * that share a single seat, that seat holds it. Map of seat to role.
 */
export function settled(clues: readonly Fact[]): Map<string, string> {
  const seatsFor = new Map<string, string[]>();
  for (const f of clues) {
    if (!isClue(f)) continue;
    const prior = seatsFor.get(f.role!);
    seatsFor.set(
      f.role!,
      prior ? prior.filter((id) => f.seats.includes(id)) : [...f.seats],
    );
  }
  const out = new Map<string, string>();
  for (const [role, seats] of seatsFor)
    if (seats.length === 1) out.set(seats[0], role);
  return out;
}

/**
 * The two earlier facts a clue tells apart: both evidence, about at least
 * one seat in common that they leave unsettled and that the clue, with
 * everything already told, settles. Null when it tells none apart.
 */
export function revealing(
  clue: Pick<Fact, 'seats' | 'role' | 'ability'> & { id?: string },
  earlier: readonly Fact[],
): { pair: [Fact, Fact]; seat: string; role: string } | null {
  if (!clue.role || clue.ability === 'detective') return null;
  const known = earlier.filter((f) => isEvidence(f) && isClue(f));
  const before = settled(known);
  const now = settled([...known, clue as Fact]);
  for (const [i, a] of known.entries())
    for (const b of known.slice(i + 1)) {
      const shared = a.seats.filter((id) => b.seats.includes(id));
      const seat = shared.find((id) => now.has(id) && !before.has(id));
      if (seat) return { pair: [a, b], seat, role: now.get(seat)! };
    }
  return null;
}

/** A clue places `seat`'s real role: it names that role in a pair with it. */
const places = (
  f: { seats: readonly string[]; role?: string },
  subject: StoryThread['subject'],
) => !!f.role && f.role === subject.role && f.seats.includes(subject.seat);

// ---------------------------------------------------------------- the book

/** One cycle's age: how long a thread has had nothing new. */
const idle = (t: StoryThread, cycle: number) =>
  Math.max(0, cycle - t.active - 1);

function age(
  threads: StoryThread[],
  cycle: number,
  settings: ThreadSettings,
  departed: readonly string[],
) {
  for (const t of threads) {
    if (!isOpen(t)) continue;
    const gone =
      departed.includes(t.subject.seat) ||
      [...t.seats].every((id) => departed.includes(id));
    if (gone) t.stage = 'abandoned';
    else if (idle(t, cycle) >= settings.expiry) t.stage = 'expired';
    else t.salience = 0.5 ** idle(t, cycle);
    if (!isOpen(t)) t.salience = 0;
  }
}

function openThread(
  book: ThreadBook,
  t: Omit<
    StoryThread,
    'stage' | 'active' | 'developments' | 'offered' | 'salience'
  >,
  limit: number,
): StoryThread | null {
  if (book.threads.some((x) => x.id === t.id)) return null;
  if (book.threads.filter(isOpen).length >= limit) {
    book.declined++;
    return null;
  }
  const thread: StoryThread = {
    ...t,
    stage: 'open',
    active: t.opened,
    developments: [],
    offered: [],
    salience: 1,
  };
  book.threads.push(thread);
  return thread;
}
const advance = (
  t: StoryThread,
  stage: 'developed' | 'offered',
  cycle: number,
) => {
  if (stage === 'offered' || t.stage === 'open') t.stage = stage;
  t.active = cycle;
  t.salience = 1;
};
/** A thread already moved on in this cycle by something the server chose. */
export const spentIn = (
  t: StoryThread,
  cycle: number,
  settings = THREAD_SETTINGS,
) => t.offered.filter((o) => o.cycle === cycle).length >= settings.perCycle;

/**
 * The threads the delivered facts make, as they stand in `at.cycle`.
 * Facts are taken in delivery order; each one can open, develop or offer
 * a thread once. A corrected fact counts as delivered and nothing more.
 */
export function threadBook(
  facts: readonly Fact[],
  at: BookContext,
  settings: ThreadSettings = THREAD_SETTINGS,
): ThreadBook {
  const book: ThreadBook = {
    settings: settings.version,
    threads: [],
    declined: 0,
    delivered: 0,
    corrected: 0,
  };
  const limit = at.plus ? settings.plus : settings.standard;
  const departed = at.departed ?? [];
  const seen: Fact[] = [];
  for (const f of deliveryOrder(facts)) {
    book.delivered++;
    if (f.corrected !== undefined) {
      book.corrected++;
      continue;
    }
    age(book.threads, f.night, settings, []);
    const cycle = f.night;
    // What this result does to the threads already open.
    for (const t of book.threads.filter(isOpen)) {
      const source = seen.find((x) => x.id === t.sources[0]);
      if (!source || !after(f, source)) continue;
      if (
        t.kind === 'red-herring' &&
        isEvidence(f) &&
        f.ability === 'detective' &&
        f.mistaken?.some((m) => m.seat === t.subject.seat)
      ) {
        t.developments.push(f.id);
        advance(t, 'developed', cycle);
      } else if (
        t.kind === 'contradiction' &&
        t.sources.some((id) => {
          const s = seen.find((x) => x.id === id);
          return s && incompatible(s, f);
        })
      ) {
        t.developments.push(f.id);
        advance(t, 'developed', cycle);
      } else if (
        t.kind !== 'revelation' &&
        isEvidence(f) &&
        isClue(f) &&
        places(f, t.subject)
      ) {
        t.offered.push({ fact: f.id, recipient: f.recipient, cycle });
        advance(t, 'offered', cycle);
      }
    }
    // New threads this result opens.
    if (isEvidence(f) && f.ability === 'detective' && f.answer === 'Yes')
      for (const m of f.mistaken ?? []) {
        const existing = book.threads.find(
          (t) =>
            t.kind === 'red-herring' && isOpen(t) && t.subject.seat === m.seat,
        );
        if (existing) continue;
        openThread(
          book,
          {
            id: `red-herring:${f.id}:${m.seat}`,
            kind: 'red-herring',
            seats: sorted([f.recipient, ...f.seats]),
            sources: [f.id],
            subject: { seat: m.seat, role: m.role },
            ...(m.via && { cause: m.via }),
            opened: cycle,
          },
          limit,
        );
      }
    for (const prior of seen) {
      if (!incompatible(prior, f)) continue;
      // Results already in one contradiction make one thread, whatever
      // else they disagree with.
      if (
        book.threads.some(
          (t) =>
            t.kind === 'contradiction' &&
            [...t.sources, ...t.developments].includes(prior.id) &&
            [...t.sources, ...t.developments].includes(f.id),
        )
      )
        continue;
      // A contradiction needs a real cause: a result told to an impaired
      // player. Two working results never disagree, so one that seems to
      // is left alone rather than explained by guesswork.
      const unsound = [prior, f].find((x) => !x.sound);
      if (!unsound) continue;
      const sound = unsound === f ? prior : f;
      const seat =
        sound.seats.find((id) => unsound.seats.includes(id)) ?? sound.seats[0];
      openThread(
        book,
        {
          id: `contradiction:${[prior.id, f.id].sort().join('|')}`,
          kind: 'contradiction',
          seats: sorted([
            prior.recipient,
            f.recipient,
            ...prior.seats,
            ...f.seats,
          ]),
          sources: [prior.id, f.id],
          subject: { seat, role: sound.truth?.[seat] ?? '' },
          cause: 'impairment',
          opened: cycle,
        },
        limit,
      );
    }
    if (isEvidence(f) && isClue(f)) {
      const reveal = revealing(f, seen);
      if (reveal) {
        const [a, b] = reveal.pair;
        const t = openThread(
          book,
          {
            id: `revelation:${[a.id, b.id].sort().join('|')}`,
            kind: 'revelation',
            seats: sorted([
              a.recipient,
              b.recipient,
              f.recipient,
              ...a.seats,
              ...b.seats,
            ]),
            sources: [a.id, b.id],
            subject: { seat: reveal.seat, role: reveal.role },
            opened: cycle,
          },
          limit,
        );
        if (t) {
          t.offered.push({ fact: f.id, recipient: f.recipient, cycle });
          advance(t, 'offered', cycle);
        }
      }
    }
    seen.push(f);
  }
  // A recorded public act resolves a thread whose offered clue it shared.
  // A death, a vote or a nomination never does: none shows that anyone
  // understood anything.
  for (const t of book.threads) {
    if (!isOpen(t)) continue;
    const shared = t.offered.find(
      (o) => facts.find((x) => x.id === o.fact)?.shared,
    );
    if (shared) {
      t.stage = 'resolved';
      t.resolvedBy = `shared:${shared.fact}`;
      t.salience = 0;
    }
  }
  age(book.threads, at.cycle, settings, departed);
  // Bounded: closed threads go first, oldest first.
  while (book.threads.length > settings.limit) {
    const closed = book.threads.findIndex((t) => !isOpen(t));
    book.threads.splice(closed >= 0 ? closed : 0, 1);
  }
  return book;
}

/** The book for a game, from the facts kept beside it. */
export const bookFor = (
  g: {
    night: number;
    script?: string;
    players: { id: string; departed?: boolean }[];
  },
  facts: readonly Fact[],
  settings: ThreadSettings = THREAD_SETTINGS,
) =>
  threadBook(
    facts,
    {
      cycle: g.night,
      plus: isPlusScript(g.script),
      departed: g.players.filter((p) => p.departed).map((p) => p.id),
    },
    settings,
  );

// ---------------------------------------------------------------- candidates

/** What a candidate clue would do to the story, for scoring it. */
export type Relation =
  /** It places the real role of an open thread's subject. */
  | { how: 'develops'; thread: string; salience: number }
  /** That thread was already offered a clue this cycle. */
  | { how: 'spent'; thread: string }
  /** It tells two earlier facts apart (a revelation the open limit allows). */
  | { how: 'reveals'; thread: string; pair: [string, string]; seat: string }
  /** It would reveal, but the open limit is full. */
  | { how: 'capped' }
  | { how: 'none' };

/**
 * How a truthful candidate relates to the book: whether delivering it
 * would develop an open thread, reveal a new one, or neither.
 */
export function relate(
  c: { seats: readonly string[]; role: string; recipient: string },
  facts: readonly Fact[],
  book: ThreadBook,
  at: BookContext,
  settings: ThreadSettings = THREAD_SETTINGS,
): Relation {
  const open = book.threads
    .filter((t) => isOpen(t) && t.kind !== 'revelation' && places(c, t.subject))
    .sort((a, b) => b.salience - a.salience || byText(a.id, b.id));
  const fresh = open.find((t) => !spentIn(t, at.cycle, settings));
  if (fresh)
    return { how: 'develops', thread: fresh.id, salience: fresh.salience };
  if (open.length) return { how: 'spent', thread: open[0].id };
  const reveal = revealing(
    { seats: [...c.seats], role: c.role, ability: 'hoflibrarian' },
    deliveryOrder(facts),
  );
  if (!reveal) return { how: 'none' };
  const id = `revelation:${reveal.pair
    .map((f) => f.id)
    .sort()
    .join('|')}`;
  if (book.threads.some((t) => t.id === id)) return { how: 'none' };
  const limit = at.plus ? settings.plus : settings.standard;
  if (book.threads.filter(isOpen).length >= limit) return { how: 'capped' };
  return {
    how: 'reveals',
    thread: id,
    pair: [reveal.pair[0].id, reveal.pair[1].id],
    seat: reveal.seat,
  };
}
