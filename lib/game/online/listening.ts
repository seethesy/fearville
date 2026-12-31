import { UserError } from '../../http/response.ts';
import type { Game, Listening } from '../types.ts';

// Whether the AI Storyteller may read what is said to everyone, kept apart
// from sending text and from playing. The organizer may offer it in the
// lobby; it is on for a game only when every player at the table agreed
// before the game started, and it ends for the whole game as soon as one of
// them takes that back or the table is no longer the one that agreed. A game
// where it is off is played exactly as if it did not exist.
//
// This is the table's own part, worked out from the game alone. What the
// table object knows beyond it (accounts, blocks, the switch) comes in as
// `Standing`.

/** What the table's records say about the seats behind the agreement. */
export type Standing = {
  /** The switch for it is on. Unknown counts as off. */
  open: boolean;
  /** Seats whose account may take part: signed in, and in the test. */
  eligible: readonly string[];
  /** A player at the table hides what another one says. */
  blocked: boolean;
};

export const LISTENING_LOBBY =
  'Letting the AI Storyteller read public claims is agreed in the lobby, before a game starts.';
export const LISTENING_NOT_OFFERED =
  'The organizer has not asked for that at this table.';
export const LISTENING_CLOSED =
  'The AI Storyteller cannot read public claims at this table right now.';
export const LISTENING_TEST =
  'This is a closed test for invited accounts, so there is nothing for you to agree to. The game plays the same without it.';
export const LISTENING_CHANGED =
  'What you are asked has changed. Refresh the table and read it again before you agree.';

/**
 * Names what the notice (`LISTENING_NOTICE`) says reading may do: change
 * nothing. Give it another name whenever the notice says something else.
 * An offer keeps the name it was made under, so an agreement is never used
 * for more than the players were told.
 */
export const LISTENING_TERMS = 'reads-1';
/**
 * The name of the notice (`INFLUENCE_NOTICE`) that says what players say may
 * break a near tie between true clues. A table asks under it only where that
 * is open (`influenceOf`).
 */
export const INFLUENCE_TERMS = 'may-influence-1';
/** Everybody is asked, and nobody has answered yet. */
export const askListening = (terms: string = LISTENING_TERMS): Listening => ({
  agreed: [],
  terms,
});
/** Off for the rest of the game. The next lobby asks under the same notice. */
const closed = ({ terms }: Listening): Listening => ({
  agreed: [],
  closed: true,
  ...(terms && { terms }),
});

const present = (g: Game) =>
  g.players.filter((p) => !p.departed).map((p) => p.id);
const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** The AI Storyteller may read this game's public claims, as far as the game knows. */
export function listens(g: Game): boolean {
  const l = g.online?.listening;
  return !!g.director && !!l?.seats && !l.closed;
}

/**
 * The organizer offers it for the next game, or takes the offer away. Every
 * agreement goes with the offer: asking again starts from nobody. The table
 * names the notice (`nameNotice`).
 */
export function offerListening(
  g: Game,
  offered: boolean,
  terms?: unknown,
): string {
  if (!g.online)
    throw new UserError('Public claims are read only in an Online Play game.');
  if (g.phase !== 'lobby') throw new UserError(LISTENING_LOBBY);
  if (offered)
    g.online.listening ??= askListening(
      terms === INFLUENCE_TERMS ? terms : undefined,
    );
  else delete g.online.listening;
  return offered
    ? 'Every player is asked. Nothing is read unless all of them agree.'
    : 'The AI Storyteller will not read what is said in the next game.';
}

/**
 * A yes names the notice it was given under, and counts for no other. One
 * that names none was given under the notice that promises no effect.
 */
export const answersNotice = (g: Game, terms: unknown): boolean => {
  const l = g.online?.listening;
  return !l || (terms ?? LISTENING_TERMS) === (l.terms ?? LISTENING_TERMS);
};

/**
 * In the lobby, asks everybody again when they were asked under another
 * notice than this one. Returns whether it did.
 */
export function askUnder(g: Game, terms: string): boolean {
  if (g.phase !== 'lobby' || answersNotice(g, terms)) return false;
  g.online!.listening = askListening(terms);
  return true;
}

/**
 * One player's own answer. They agree in the lobby alone, and take it back
 * at any time; during a game that ends it for the whole game.
 */
export function answerListening(g: Game, seat: string, agree: boolean): string {
  const l = g.online?.listening;
  if (!l) throw new UserError(LISTENING_NOT_OFFERED);
  if (agree) {
    if (g.phase !== 'lobby') throw new UserError(LISTENING_LOBBY);
    if (!l.agreed.includes(seat)) l.agreed.push(seat);
    return 'You agreed. The AI Storyteller reads public claims only if everyone does.';
  }
  withdrawListening(g, seat);
  return 'The AI Storyteller does not read what is said here. The game goes on as before.';
}

/**
 * One player's agreement is gone. In the lobby only theirs is; during a game
 * that ends it for everybody, and nothing says whose it was. Returns whether
 * anything changed.
 */
export function withdrawListening(g: Game, seat: string): boolean {
  const l = g.online?.listening;
  if (!l?.agreed.includes(seat)) return false;
  if (g.phase !== 'lobby') return closeListening(g);
  l.agreed = l.agreed.filter((id) => id !== seat);
  return true;
}

/** Whether the table's records still allow the agreement of these seats. */
const stands = (seats: readonly string[], standing: Standing) =>
  standing.open &&
  !standing.blocked &&
  seats.every((id) => standing.eligible.includes(id));
/** It is on in this game, and the table's records still allow it. */
export const mayListen = (g: Game, standing: Standing): boolean =>
  listens(g) && stands(g.online!.listening!.seats!, standing);

/**
 * At the start of a game: on when every player agreed and may take part,
 * and otherwise off for the whole game. Nobody is told who was missing.
 */
export function beginListening(g: Game, standing: Standing) {
  const l = g.online?.listening;
  if (!l) return;
  const seats = present(g);
  if (
    seats.length &&
    same(
      seats,
      l.agreed.filter((id) => seats.includes(id)),
    ) &&
    stands(seats, standing)
  )
    g.online!.listening = {
      agreed: [...seats],
      seats,
      ...(l.terms && { terms: l.terms }),
    };
  else g.online!.listening = closed(l);
}

/** End it for the rest of the game. In the lobby, ask everyone again. */
export function closeListening(g: Game): boolean {
  const l = g.online?.listening;
  if (!l) return false;
  if (g.phase === 'lobby') {
    if (!l.agreed.length && !l.closed) return false;
    g.online!.listening = askListening(l.terms);
    return true;
  }
  if (l.closed) return false;
  g.online!.listening = closed(l);
  return true;
}

/**
 * What the game alone can tell after any change: a seat that came or went
 * is not the table that agreed, and in the lobby a player who left takes
 * their agreement with them. Returns whether anything changed.
 */
export function settleListening(g: Game): boolean {
  const l = g.online?.listening;
  if (!l) return false;
  if (g.phase === 'lobby') {
    const here = present(g);
    const agreed = l.agreed.filter((id) => here.includes(id));
    if (agreed.length === l.agreed.length) return false;
    l.agreed = agreed;
    return true;
  }
  if (l.closed) return false;
  // A seat keeps its agreement for the game; one missing took it back.
  return l.seats &&
    same(present(g), l.seats) &&
    l.seats.every((id) => l.agreed.includes(id))
    ? false
    : closeListening(g);
}

/**
 * What the table's records say about it now, during a game: an account that
 * is gone or no longer in the test, a block between two players or the switch
 * turned off ends it. Returns whether anything changed.
 */
export function enforceListening(g: Game, standing: Standing): boolean {
  return listens(g) && !mayListen(g, standing) ? closeListening(g) : false;
}

/** What one player sees of it. Nobody is told who has not agreed, or why. */
export type ListeningView = {
  /** Lobby: being asked for the next game. In a game: on, or off for all of it. */
  state: 'asking' | 'on' | 'off';
  /** The viewer's own answer. */
  agreed: boolean;
  /** Lobby: how many of the players here have agreed. */
  count?: number;
  players?: number;
  /**
   * The notice it is asked or agreed under, when that is not
   * `LISTENING_TERMS`: what is read may then break a near tie.
   */
  terms?: string;
};
export function listeningView(
  g: Game,
  seat: string,
): ListeningView | undefined {
  const l: Listening | undefined = g.online?.listening;
  if (!l || !g.automatic || g.phase === 'ended') return undefined;
  const terms = l.terms && l.terms !== LISTENING_TERMS && { terms: l.terms };
  if (g.phase !== 'lobby')
    return listens(g)
      ? {
          state: 'on',
          agreed: l.agreed.includes(seat),
          // Nothing that is said weighs in a rated game.
          ...(!g.ranked && terms),
        }
      : { state: 'off', agreed: false };
  const here = present(g);
  return {
    state: 'asking',
    agreed: l.agreed.includes(seat),
    count: l.agreed.filter((id) => here.includes(id)).length,
    players: here.length,
    ...terms,
  };
}
