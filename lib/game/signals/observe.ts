// What was said to everyone, as small typed observations: who stated what
// about whom, on which day and to which seats. An observation holds no words
// of the message and says nothing about whether the statement is true. It
// is worked out only while every player agreed to it, from a message that
// every one of them could read (`lib/game/table-object/signals.ts`).
import type { PublicClaim } from '../online/claims.ts';
import { claimRoles } from '../online/claims.ts';
import type { Game } from '../types.ts';
import { readMessage } from './parse.ts';
import {
  MIN_CONFIDENCE,
  PARSER_VERSION,
  type Parsed,
  type Statement,
  type StatementClass,
} from './types.ts';

/** Names the reading of a claim made with the Claim button. */
export const CLAIM_VERSION = 'claims-1';

/** The table a statement was made at: a change in any part ends its use. */
export type Scope = {
  /** The round of the server's own state, new for every game. */
  round: string;
  transcript: string;
  /** Raised whenever somebody takes their agreement back. */
  consent: number;
};
/** The moment a statement was made in. */
export type Hearing = Scope & {
  phase: string;
  day: number;
  /** The seats that agreed to be listened to, in seating order. */
  seats: string[];
  /** Those of them that could read it, in the same order. */
  audience: string[];
};
export type Observation = {
  /** The message and which statement of it, so nothing counts twice. */
  event: string;
  /** The message. */
  source: string;
  /** Its place among the messages heard this round. */
  seq: number;
  speaker: string;
  audience: string[];
  /** The day it was said: the interval it belongs to. */
  day: number;
  class: StatementClass;
  /** The seat it is about; the speaker for what they say of themselves. */
  subject: string;
  /**
   * What it says of the subject: `role`, `evil`, `horror`, `checked` (a pair
   * and the answer), `one-of` (a pair and a role), `vote`, `said` or
   * `take-back`.
   */
  predicate: string;
  /** The role, answer or vote it names. */
  value?: string;
  targets: string[];
  /** The night a result is of, when it says. */
  night?: number;
  polarity: 'affirm' | 'deny';
  /** Claimed with the button, stated, stated with doubt, or passed on. */
  modality: 'claimed' | 'stated' | 'hedged' | 'reported';
  /** How sure the reading is, never how likely the statement is. */
  confidence: number;
  parser: string;
  /** Events of the same speaker that no longer stand after this one. */
  supersedes?: string[];
};

/** Statements of one player that are kept before their oldest are dropped. */
export const MOST_PER_SPEAKER = 64;

type Said = Pick<
  Observation,
  'class' | 'subject' | 'predicate' | 'value' | 'targets' | 'night' | 'polarity'
>;

function said(s: Statement, speaker: string, lastNight: number): Said {
  const base = { class: s.kind, subject: speaker, targets: [] as string[] };
  switch (s.kind) {
    case 'self-claim':
      return { ...base, predicate: 'role', value: s.role, polarity: 'affirm' };
    case 'accusation': {
      const side = s.of === 'evil' || s.of === 'horror';
      return {
        ...base,
        subject: s.about,
        predicate: side ? s.of : 'role',
        ...(!side && { value: s.of }),
        polarity: 'affirm',
      };
    }
    case 'defense':
      return { ...base, subject: s.about, predicate: s.of, polarity: 'deny' };
    case 'result': {
      const night = s.night === 'last' ? lastNight : s.night;
      return {
        ...base,
        predicate: s.role ? 'one-of' : 'checked',
        value: s.role ?? s.answer,
        targets: [...s.targets].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
        ...(night && { night }),
        polarity: s.answer === 'no' ? 'deny' : 'affirm',
      };
    }
    case 'vote-intent':
      return {
        ...base,
        subject: s.about,
        predicate: 'vote',
        value: s.vote,
        polarity: s.vote === 'yes' ? 'affirm' : 'deny',
      };
    case 'hearsay':
      return { ...base, subject: s.by, predicate: 'said', polarity: 'affirm' };
    case 'retraction':
      return {
        ...base,
        subject: s.about ?? speaker,
        predicate: 'take-back',
        polarity: 'deny',
      };
  }
}

/** The statement a deliberate claim makes, except taking one back. */
function claimed(claim: Exclude<PublicClaim, { kind: 'retract' }>): Statement {
  switch (claim.kind) {
    case 'role':
      return { kind: 'self-claim', role: claim.role };
    case 'accuse':
      return { kind: 'accusation', about: claim.about, of: 'evil' };
    case 'defend':
      return { kind: 'defense', about: claim.about, of: 'evil' };
  }
}

/** The observations that still stand: not taken back by their speaker. */
export function standing(all: readonly Observation[]): Observation[] {
  const gone = new Set(all.flatMap((o) => o.supersedes ?? []));
  return all.filter((o) => o.class !== 'retraction' && !gone.has(o.event));
}

const alike = (a: Observation, b: Observation) =>
  a.subject === b.subject &&
  a.predicate === b.predicate &&
  a.value === b.value &&
  a.polarity === b.polarity &&
  a.targets.join() === b.targets.join();

/**
 * What a speaker takes back: everything their latest standing message said,
 * or all it said about `about`, and every time they said the same before.
 * Taking something back only ever removes, so reading too much into it can
 * lower what the table's talk counts for and never raise it.
 */
function takenBack(
  mine: readonly Observation[],
  of: (o: Observation) => boolean,
): string[] {
  const last = mine.findLast(of);
  if (!last) return [];
  const source = mine.filter((o) => o.source === last.source && of(o));
  return mine
    .filter((o) => source.some((s) => alike(s, o)))
    .map((o) => o.event);
}

export type Heard = {
  id: string;
  from: string;
  text: string;
  claim?: PublicClaim;
};

/**
 * The observations of one message, given the ones already made this round.
 * A claim made with the button is what it says; its sentence is not read as
 * text as well. Anything read with too little certainty is left out. When a
 * player could not read the message, only what it takes back counts: that
 * needs no witness, and what somebody withdrew must not be used against them.
 */
export function observe(
  g: Pick<Game, 'players' | 'script' | 'night'>,
  at: Hearing,
  m: Heard,
  earlier: readonly Observation[],
): Observation[] {
  if (earlier.some((o) => o.source === m.id)) return [];
  const mine = standing(earlier).filter((o) => o.speaker === m.from);
  const seq = Math.max(0, ...earlier.map((o) => o.seq)) + 1;
  const everyone = at.audience.length === at.seats.length;
  const kept = (
    n: number,
    s: Said,
    how: Pick<Observation, 'modality' | 'confidence' | 'parser'>,
    supersedes?: string[],
  ): Observation => ({
    event: `${m.id}#${n}`,
    source: m.id,
    seq,
    speaker: m.from,
    audience: [...at.audience],
    day: at.day,
    ...s,
    ...how,
    ...(supersedes && { supersedes }),
  });
  if (m.claim) {
    const how = {
      modality: 'claimed' as const,
      confidence: 1,
      parser: CLAIM_VERSION,
    };
    if (m.claim.kind !== 'retract')
      return everyone
        ? [kept(0, said(claimed(m.claim), m.from, g.night), how)]
        : [];
    const { of } = m.claim;
    return [
      kept(
        0,
        said({ kind: 'retraction' }, m.from, g.night),
        how,
        takenBack(mine, (o) => o.source === of),
      ),
    ];
  }
  const { statements } = readMessage(m.text, {
    speaker: m.from,
    players: g.players
      .filter((p) => at.seats.includes(p.id))
      .map(({ id, name }) => ({ id, name })),
    roles: claimRoles(g.script, g.players.length),
  });
  const out: Observation[] = [];
  for (const [n, p] of statements.entries()) {
    if (p.confidence < MIN_CONFIDENCE) continue;
    if (!everyone && p.statement.kind !== 'retraction') continue;
    const s = said(p.statement, m.from, g.night);
    const about = p.statement.kind === 'retraction' && p.statement.about;
    out.push(
      kept(
        n,
        s,
        {
          modality: modalityOf(p),
          confidence: p.confidence,
          parser: PARSER_VERSION,
        },
        p.statement.kind === 'retraction'
          ? takenBack(
              mine,
              (o) => !about || o.subject === about || o.targets.includes(about),
            )
          : undefined,
      ),
    );
  }
  return out;
}
const modalityOf = (p: Parsed): Observation['modality'] =>
  p.statement.kind === 'hearsay'
    ? 'reported'
    : p.strength === 'hedged'
      ? 'hedged'
      : 'stated';

/** One name for one agreement in one round. */
export const nameOf = (s: Scope) =>
  JSON.stringify([s.round, s.transcript, s.consent]);

/**
 * The observations of the game being played, in the table object's memory
 * and nowhere else. They are not stored, so a table that sleeps or restarts
 * forgets them and plays on by its mechanics alone; and they answer only to
 * the round and the agreement they were made under.
 */
export class SignalMemory {
  private scope = '';
  private kept: Observation[] = [];

  /** What was observed at this table under this agreement. */
  of(scope: Scope): readonly Observation[] {
    return this.scope === nameOf(scope) ? this.kept : [];
  }
  add(scope: Scope, observations: readonly Observation[]) {
    const name = nameOf(scope);
    if (this.scope !== name) this.clear();
    this.scope = name;
    for (const o of observations) {
      if (this.kept.some((k) => k.event === o.event)) continue;
      this.kept.push(o);
      const theirs = this.kept.filter((k) => k.speaker === o.speaker);
      if (theirs.length > MOST_PER_SPEAKER)
        this.kept.splice(this.kept.indexOf(theirs[0]), 1);
    }
  }
  /** Forgets everything one player said. */
  forget(speaker: string) {
    this.kept = this.kept.filter((o) => o.speaker !== speaker);
  }
  /** Forgets everything that was observed under another agreement. */
  settle(scope: Scope | null) {
    if (!scope || this.scope !== nameOf(scope)) this.clear();
  }
  clear() {
    this.scope = '';
    this.kept = [];
  }
}
