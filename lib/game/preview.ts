// What a table says of itself before anyone sits down at it, and the facts
// the home page's rejoin frame shows. Built field by field from the game, so
// a player's name, a role or a setting never gets in.
import {
  SCRIPTS,
  seatLimit,
  tableFull,
  tableFullText,
  type Game,
  type RoleScript,
} from './types.ts';
import { hostBackdrop, hostPicture } from './avatars.ts';
import { tableNotice, type TableNotice } from './storyteller/table.ts';

/**
 * One answer for a code nobody uses, a lobby its Storyteller closed and a
 * finished game. Only a table that everyone had left says so (`closures.ts`).
 */
export const NO_TABLE = 'No open table has that code. Check it and try again.';
export const STARTED = 'This game has already started.';

const CODE = /^(?:[0-9]{6}|[A-Z]{6})$/;
/** A table code as typed, tidied; '' when it cannot be one. */
export function tableCode(value: unknown) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return CODE.test(code) ? code : '';
}

export type TableFacts = {
  script: RoleScript;
  scriptName: string;
  /** How many players are at the table. Never who. */
  players: number;
};
export type TablePreview = TableFacts & {
  code: string;
  hostName: string;
  /** The Storyteller's picture at this table. */
  hostAvatar: string;
  hostBackdrop?: string;
  /** The most players the table seats. */
  seats: number;
  /** Still gathering. False once the game has started. */
  lobby: boolean;
  /** What to say before a seat is taken; only when the AI Storyteller runs it. */
  notice?: TableNotice;
  /** Why no new player can sit down now: started, or full. */
  refusal?: string;
  /** Only for someone who already has a seat here: they go straight back. */
  seated?: true;
};

/** A credential or a saved seat of the person who asks. */
export type HeldSeat = { player: string; host: number };

export function tableFacts(g: Game): TableFacts {
  const script = g.script ?? 'horrors';
  return {
    script,
    scriptName: SCRIPTS[script] ?? SCRIPTS.horrors,
    players: g.players.filter((p) => !p.departed).length,
  };
}

/** Whether one of these seats still opens the table. */
export function holdsSeat(g: Game, held: HeldSeat[]) {
  return held.some((seat) =>
    seat.host
      ? !g.automatic
      : g.players.some((p) => p.id === seat.player && !p.departed),
  );
}

/**
 * The table as a person with its code may see it, or null when they are to be
 * told that there is none: a finished game, and a sandbox, which takes no
 * players. Whoever already has a seat is let back in to both.
 */
export function previewTable(
  g: Game,
  held: HeldSeat[] = [],
): TablePreview | null {
  const seated = holdsSeat(g, held);
  if (!seated && (g.sandbox || g.phase === 'ended')) return null;
  const lobby = g.phase === 'lobby';
  const notice = tableNotice(g);
  const refusal = !lobby ? STARTED : tableFull(g) ? tableFullText(g) : '';
  return {
    code: g.code,
    hostName: g.hostName,
    hostAvatar: hostPicture(g),
    ...(hostBackdrop(g) && { hostBackdrop: hostBackdrop(g) }),
    ...tableFacts(g),
    seats: seatLimit(g),
    lobby,
    ...(notice ? { notice } : {}),
    ...(refusal && !seated ? { refusal } : {}),
    ...(seated ? { seated: true as const } : {}),
  };
}
