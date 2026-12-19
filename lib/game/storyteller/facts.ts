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
   * one, with the role each was dealt. Empty when a real Horror was asked
   * about.
   */
  mistaken?: { seat: string; role: string }[];
};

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
    ...(answer === 'Yes' && {
      mistaken: horror
        ? []
        : pair
            .filter((q) => isSinful(g, q))
            .map((q) => ({ seat: q.id, role: q.role }))
            .sort((x, y) => (x.seat < y.seat ? -1 : 1)),
    }),
  };
}

/** The same facts whatever order or how many times they were supplied. */
export function canonicalFacts(facts: readonly DeliveredFact[]) {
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
      ? (f.mistaken ?? []).map(
          (m): Thread => ({ kind: 'false-positive', ...m, evidence: f.id }),
        )
      : [],
  );
}
