import { UserError } from '../../http/response.ts';
import {
  fitsTable,
  HOF_RETIRED_ROLES,
  role,
  rolesWith,
  type Actor,
  type Game,
  type Phase,
} from '../types.ts';
import { isAmnesiac } from '../rules/identity.ts';
import { participant } from './access.ts';

// A deliberate public claim in the Village Square of a table the AI
// Storyteller runs: a player says which role they are, whom they suspect or
// whom they trust, and may take it back. The table writes the sentence, so
// what everybody reads and what was claimed are the same thing. A claim is a
// message: it changes nothing in the game, and it works the same whether or
// not anyone agreed to the AI Storyteller reading it.

/** What a player states on purpose. Seats and roles go by id. */
export type PublicClaim =
  | { kind: 'role'; role: string }
  | { kind: 'accuse'; about: string }
  | { kind: 'defend'; about: string }
  /** Takes back the speaker's own claim in the message `of`. */
  | { kind: 'retract'; of: string };

/** The phases of a game in which something can be claimed. */
const CLAIM_PHASES: readonly Phase[] = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];

export const CLAIMS_CLOSED =
  'Claims are for the Village Square of an AI Storyteller game, by day.';
export const CLAIM_GONE = 'That claim cannot be taken back.';

/** Whether this seat's player can make a claim at the table now. */
export const claimsOpen = (g: Game, actor: Actor): boolean =>
  !!g.automatic &&
  !actor.host &&
  participant(g, actor) &&
  CLAIM_PHASES.includes(g.phase);

/**
 * The roles a table of this size and script can hold, which anyone may claim,
 * and the speaker's `own`, which they always may.
 */
export const claimRoles = (
  script: string | undefined,
  players: number,
  own?: string,
) =>
  rolesWith(script, [own]).filter(
    (r) =>
      fitsTable(r, players) && !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
  );

const word = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64;

/** The claim in a value from a client or a stored row, or null. */
export function readClaim(value: unknown): PublicClaim | null {
  const c = (value ?? {}) as Record<string, unknown>;
  if (c.kind === 'role' && word(c.role)) return { kind: 'role', role: c.role };
  if ((c.kind === 'accuse' || c.kind === 'defend') && word(c.about))
    return { kind: c.kind, about: c.about };
  if (c.kind === 'retract' && word(c.of)) return { kind: 'retract', of: c.of };
  return null;
}

/** The claim kept with a message, or null for plain words. */
export function storedClaim(value: string | null): PublicClaim | null {
  if (!value) return null;
  try {
    return readClaim(JSON.parse(value));
  } catch {
    return null;
  }
}

/** Why this seat cannot claim that at this table now, or ''. */
export function claimIssue(g: Game, actor: Actor, claim: PublicClaim): string {
  if (!claimsOpen(g, actor)) return CLAIMS_CLOSED;
  const me = g.players.find((p) => p.id === actor.id);
  // An Amnesiac does not know their role, so nothing tells them it is listed.
  const own = isAmnesiac(me) ? undefined : me?.role;
  if (claim.kind === 'role')
    return claimRoles(g.script, g.players.length, own).some(
      (r) => r.id === claim.role,
    )
      ? ''
      : 'Choose a role of this game.';
  if (claim.kind === 'retract') return '';
  if (!g.players.some((p) => p.id === claim.about && !p.departed))
    return 'Choose a player at the table.';
  return claim.kind === 'accuse' && claim.about === actor.id
    ? 'Choose another player.'
    : '';
}

/**
 * The sentence everybody reads. `me` is the speaker's seat and `earlier` the
 * words a retraction takes back.
 */
export function claimText(
  claim: PublicClaim,
  me: string,
  nameOf: (seat: string) => string,
  earlier = '',
): string {
  switch (claim.kind) {
    case 'role':
      return `I am the ${role(claim.role)?.name ?? claim.role}.`;
    case 'accuse':
      return `I think ${nameOf(claim.about)} is Evil.`;
    case 'defend':
      return claim.about === me
        ? 'I am not Evil.'
        : `I do not think ${nameOf(claim.about)} is Evil.`;
    case 'retract':
      return `I take back what I said: “${earlier}”`;
  }
}

/** Throws the reason a claim cannot be made. */
export function requireClaim(g: Game, actor: Actor, claim: PublicClaim) {
  const issue = claimIssue(g, actor, claim);
  if (issue) throw new UserError(issue);
}

/** The claims among these messages that their own speaker took back. */
export function takenBack(
  messages: readonly { id: string; from: string; claim?: PublicClaim }[],
): Set<string> {
  const speaker = new Map(messages.map((m) => [m.id, m.from]));
  return new Set(
    messages.flatMap((m) =>
      m.claim?.kind === 'retract' && speaker.get(m.claim.of) === m.from
        ? [m.claim.of]
        : [],
    ),
  );
}
