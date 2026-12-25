// What the app's routes answer, typed with the app's own types, so a field a
// suite reads from a view cannot be renamed without the type check noticing.
import type { GameView } from '../lib/game/view.ts';
import type { Command } from '../lib/game/types.ts';
import type { TextAck, TextDelivery } from '../lib/game/online/text.ts';
import type {
  ActionAck,
  DeltaEnvelope,
  ViewEnvelope,
} from '../lib/game/socket-protocol.ts';
import type { RiteView } from '../lib/rite/view.ts';

export type { Command, GameView };

/** Parsed JSON the app has no exported type for: rows, admin lists, records. */
export type Json = ReturnType<JSON['parse']>;

/** What a request sends. Table actions are `Command`s. */
export type Body = Command | Record<string, unknown>;

/** `POST /api/game`: a preview or an action's result. */
export type ActionAnswer = {
  summary: string;
  version: number;
  game: GameView;
};
type HostRite = Extract<RiteView, { host: true }>;
/** A player's own view of the Night Rite. */
export type SeatRite = Exclude<NonNullable<RiteView>, { host: true }>;
/**
 * `/api/rite`: the Storyteller's view of the Night Rite and a player's in
 * one, since a suite knows whose credential it sent.
 */
export type RiteAnswer = {
  code: string;
  me: string;
  rite: Omit<HostRite, 'host'> &
    Omit<SeatRite, keyof HostRite> & { host: boolean };
  version: number;
  serverNow: number;
  summary?: string;
};
/** `/api/session`: a created, joined or returning seat. */
export type SessionAnswer = {
  code: string;
  token: string;
  resumed?: boolean;
  host?: boolean;
  name?: string;
  hostName?: string;
  phase?: GameView['phase'];
  /** What a joining player is told about the table, before they take a seat. */
  notice?: string;
};

type On<Path extends string> = Path | `${Path}?${string}`;

/** What a route answers when it accepts a request with this body, or none. */
export type Answer<Path extends string, Sent = undefined> =
  Path extends On<'/api/game'>
    ? Sent extends undefined
      ? GameView
      : ActionAnswer
    : Path extends On<'/api/rite'>
      ? RiteAnswer
      : Path extends On<'/api/session'>
        ? SessionAnswer
        : Json;

/**
 * An answer and its status, with the fields of an accepted and of a refused
 * request: a suite looks at the status before it reads either.
 */
export type Reply<Path extends string, Sent = undefined> = {
  status: number;
  data: Answer<Path, Sent> & { error: string; reason?: string };
};

/**
 * A frame from the table's socket, with the fields of every kind: a suite
 * looks at `type` before it reads the rest.
 */
export type Frame = {
  type: string;
  /** On `hello`: the connection's id, and what the server runs. */
  session: string;
  apiVersion: number;
  buildId: string;
  /** A view, or on `ack` an action's result, which holds one. */
  data: GameView & Pick<ActionAnswer, 'game'>;
  error: string;
} & Omit<ActionAck, 'type' | 'data' | 'error'> &
  Omit<ViewEnvelope, 'type' | 'data'> &
  Omit<DeltaEnvelope, 'type'> &
  Omit<TextAck, 'type' | 'message' | 'error'> &
  Omit<TextDelivery, 'type'>;
