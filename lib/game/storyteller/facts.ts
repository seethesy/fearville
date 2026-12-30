// What players have been told so far, as structured facts. A fact is
// written from the engine's own inputs when a clue or an answer is
// delivered. Nothing here reads chat, names, notes or message text.
import type { Game, Player } from '../types.ts';
import { healthy } from '../engine.ts';
import { team } from '../hms.ts';
import { isSinful } from '../hof.ts';
import type { ClueCandidate } from './clues.ts';

export type DeliveredFact = {
  /** Stable for the same night, task and content. */
  id: string;
  night: number;
  ability: 'hoflibrarian' | 'teacher' | 'detective';
  /** The seat that was told. */
  recipient: string;
  /** The seats it is about, in sorted order. */
  seats: string[];
  /** A clue: the role one of the seats was dealt. */
  role?: string;
  /** A Detective's answer. */
  answer?: 'Yes' | 'No';
  /** The recipient's ability was working, so the fact is true. */
  sound: boolean;
  /** The Storyteller chose it among truthful options. */
  chosen: boolean;
  /** The recipient has made it public. Never assumed: only a recorded
   * public act sets it. */
  shared?: boolean;
  /**
   * A Detective's Yes only: seats that answered for a Horror without being
   * one, with the role each was dealt and what made it register: the
   * Detective's designated Sinful Villager, or a Sinful curse. Empty when a
   * real Horror was asked about.
   */
  mistaken?: { seat: string; role: string; via?: 'designated' | 'curse' }[];
  /**
   * What each seat it is about was dealt when it was delivered. A later
   * fact about a seat whose role has changed since is not comparable with
   * it. Hidden: it is kept beside the game only.
   */
  truth?: Record<string, string>;
  /**
   * The seats the player chose, when the engine answered about other seats
   * (a redirected ability). Absent when the answer is about the seats chosen.
   */
  asked?: string[];
};

/**
 * Where a delivered fact came from, recorded with it when the server's step
 * is applied: the epoch it was applied in, the obligation it answered (the
 * original action, and the player's choice it read), the receipt of the
 * applied step and, after a correction, the revision that withdrew it. A
 * corrected fact is no longer evidence, but its delivery happened and stays
 * recorded.
 */
export type Provenance = {
  /** The table revision that delivered it. */
  rev: number;
  epoch?: number;
  /** The obligation key of the step that delivered it. */
  source?: string;
  /** The id of the player's choice the step read. */
  choice?: string;
  /** The receipt id of the applied step. */
  receipt?: string;
  /** The revision of the correction that withdrew it. */
  corrected?: number;
};
/** A delivered fact as the server keeps it. */
export type StoredFact = DeliveredFact & Provenance;

/** What each of `seats` was dealt as the game stands. */
const truthOf = (g: Game, seats: readonly string[]) =>
  Object.fromEntries(
    seats.map((id) => [id, g.players.find((p) => p.id === id)?.role ?? '']),
  );

/** The fact a delivered clue leaves behind. */
export function clueFact(g: Game, c: ClueCandidate): DeliveredFact {
  const recipient = g.players.find((p) => p.id === c.recipient);
  return {
    id: `${g.night}:${c.id}`,
    night: g.night,
    ability: c.ability,
    recipient: c.recipient,
    seats: [...c.proposition.seats].sort(),
    role: c.proposition.role,
    sound: !!recipient && healthy(recipient),
    chosen: true,
    truth: truthOf(g, c.proposition.seats),
  };
}

/**
 * The fact a Detective's answer leaves behind. What the answer rests on is
 * read from the deal as it stands when the answer is given.
 */
export function detectiveFact(
  g: Game,
  recipient: Player,
  a: Player,
  b: Player,
  answer: 'Yes' | 'No',
): DeliveredFact {
  const pair = [a, b];
  const horror = pair.some((q) => team(q.role) === 'demon');
  const seats = pair.map((q) => q.id).sort();
  return {
    id: `${g.night}:detective:${recipient.id}/${seats.join('+')}/${answer}`,
    night: g.night,
    ability: 'detective',
    recipient: recipient.id,
    seats,
    answer,
    sound: healthy(recipient),
    chosen: false,
    truth: truthOf(g, seats),
    ...(answer === 'Yes' && {
      mistaken: horror
        ? []
        : pair
            .filter((q) => isSinful(g, q))
            .map((q) => ({
              seat: q.id,
              role: q.role,
              via:
                q.curse === 'sinful'
                  ? ('curse' as const)
                  : ('designated' as const),
            }))
            .sort((x, y) => (x.seat < y.seat ? -1 : 1)),
    }),
  };
}

/** The same facts whatever order or how many times they were supplied. */
export function canonicalFacts<F extends DeliveredFact>(
  facts: readonly F[],
): F[] {
  const byId = new Map(facts.map((f) => [f.id, f]));
  return [...byId.values()].sort(
    (a, b) => a.night - b.night || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/**
 * A question the table is working on that a later clue can speak to. The
 * only kind so far: a working Detective was answered Yes about a pair with
 * no Horror in it, so a seat is wrongly under suspicion. It exists only
 * once that answer has been given.
 */
export type Thread = {
  kind: 'false-positive';
  seat: string;
  role: string;
  /** The fact it rests on. */
  evidence: string;
};
export function deriveThreads(facts: readonly DeliveredFact[]): Thread[] {
  return canonicalFacts(facts).flatMap((f) =>
    f.ability === 'detective' && f.sound && f.answer === 'Yes'
      ? (f.mistaken ?? []).map((m): Thread => ({
          kind: 'false-positive',
          ...m,
          evidence: f.id,
        }))
      : [],
  );
}
