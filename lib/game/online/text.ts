import { UserError } from '../../http/response.ts';
import { SQUARE } from './access.ts';
import { readClaim, type PublicClaim } from './claims.ts';

// Text in an Online Play conversation. A connection sends a `text` frame
// that names its channel and the game's transcript; the table answers the
// sender with a `textAck` and passes the message, as another `text` frame,
// to every connection that hears the channel. Text is never a game command:
// it changes nothing but the conversation. The Village Square keeps what
// was said; a house only passes it on.

/** The longest message a conversation takes. */
export const TEXT_LIMIT = 1000;
/**
 * Messages one seat credential may send in a minute, in every conversation
 * together. The table's object counts them in memory, apart from actions.
 */
export const TEXT_SEND_LIMIT = 60;
/** Messages in one page of what was said before. */
export const TEXT_PAGE = 50;

/** A message as its readers get it. `from` is the author's seat. */
export type TextMessage = {
  /** The sender's own id for it, the same on every retry. */
  id: string;
  /** The server's order within the conversation; higher was said later. */
  seq: number;
  from: string;
  text: string;
  at: number;
  /**
   * What the author claimed on purpose, when the message is a claim: the
   * table wrote `text` from it.
   */
  claim?: PublicClaim;
  /**
   * In a house, on a copy the table passed on: the reader's own visit the
   * copy was made for. A copy for another visit is not for this reader.
   */
  visit?: string;
  /**
   * In a house, on a copy the table passed on: the table's proof that it
   * delivered exactly this message to this reader on this visit.
   */
  proof?: string;
};

/** What a seat asks to say. The seat itself is never part of it. */
export type TextRequest = {
  channel: string;
  transcript: string;
  id: string;
  /** The words to say; empty when the message is a claim. */
  text: string;
  /** A deliberate claim, which the table puts into words itself. */
  claim?: PublicClaim;
  /**
   * In a house: the sender's visit the message was written in. The table
   * refuses it once the seat's visit is another one.
   */
  visit?: string;
};
/** Client to table. */
export type TextSend = { type: 'text' } & TextRequest;
/** Table to the sender: kept and passed on, or why not. */
export type TextAck = {
  type: 'textAck';
  id: string;
  ok: boolean;
  message?: TextMessage;
  error?: string;
  status?: number;
  /** The refusal is the account's mute. */
  muted?: boolean;
};
/** Table to every connection that hears the channel. */
export type TextDelivery = {
  type: 'text';
  channel: string;
  transcript: string;
  message: TextMessage;
};
/** How a screen says and hears text over the table's connection. */
export type TextTransport = {
  /**
   * Resolves with the table's answer. A refusal, also for a lost
   * connection, changes nothing; saying it again with the same id is safe.
   */
  say(request: TextRequest): Promise<TextAck>;
  /** Hear what the table passes on. Returns how to stop listening. */
  listen(listener: (frame: TextDelivery) => void): () => void;
};
/** The refusal for text that could not be sent or was not answered. */
export const TEXT_UNSENT =
  'The message may not have been sent. Your draft is kept; send it again.';
export const unsentText = (id: string): TextAck => ({
  type: 'textAck',
  id,
  ok: false,
  error: TEXT_UNSENT,
});
/** One page of a transcript, oldest first. */
export type TextPage = {
  items: TextMessage[];
  /** Pass as `before` for the page that precedes this one; null at the start. */
  before: number | null;
};

/** Only the Village Square keeps what was said; a house keeps nothing. */
export const keepsText = (channel: string) => channel === SQUARE;

const MESSAGE_ID = /^[a-f0-9-]{36}$/i;
export const textID = (value: unknown): value is string =>
  typeof value === 'string' && MESSAGE_ID.test(value);

/**
 * Read a `text` frame a client sent. Anything the client adds beyond the
 * channel, transcript, id, words or claim and the visit it wrote them in (a
 * sender, a time, an order, words of its own beside a claim) is dropped.
 */
export function parseTextSend(frame: unknown): TextRequest {
  const value = (frame ?? {}) as Record<string, unknown>;
  if (!textID(value.id)) throw new UserError('Invalid message identifier.');
  if (typeof value.channel !== 'string' || typeof value.transcript !== 'string')
    throw new UserError('Choose a conversation.');
  if (value.claim !== undefined) {
    const claim = readClaim(value.claim);
    if (!claim || value.channel !== SQUARE)
      throw new UserError('That claim cannot be made. Choose it again.');
    return {
      channel: value.channel,
      transcript: value.transcript,
      id: value.id,
      text: '',
      claim,
    };
  }
  const text = typeof value.text === 'string' ? value.text.trim() : '';
  if (!text) throw new UserError('Write a message.');
  if (text.length > TEXT_LIMIT)
    throw new UserError(`Keep a message under ${TEXT_LIMIT} characters.`);
  return {
    channel: value.channel,
    transcript: value.transcript,
    id: value.id,
    text,
    ...(typeof value.visit === 'string' && value.visit.length <= 64
      ? { visit: value.visit }
      : {}),
  };
}

function isMessage(value: unknown): value is TextMessage {
  const m = value as TextMessage | null;
  return (
    !!m &&
    typeof m.id === 'string' &&
    Number.isSafeInteger(m.seq) &&
    typeof m.from === 'string' &&
    typeof m.text === 'string' &&
    Number.isFinite(m.at) &&
    (m.claim === undefined || !!readClaim(m.claim)) &&
    (m.visit === undefined || typeof m.visit === 'string') &&
    (m.proof === undefined || typeof m.proof === 'string')
  );
}

/** A `text` or `textAck` frame the table sent, or null for any other. */
export function parseTextFrame(value: unknown): TextAck | TextDelivery | null {
  if (!value || typeof value !== 'object') return null;
  const frame = value as Record<string, unknown>;
  if (frame.type === 'textAck')
    return typeof frame.id === 'string' &&
      typeof frame.ok === 'boolean' &&
      (!frame.ok || isMessage(frame.message))
      ? (value as TextAck)
      : null;
  if (frame.type === 'text')
    return typeof frame.channel === 'string' &&
      typeof frame.transcript === 'string' &&
      isMessage(frame.message)
      ? (value as TextDelivery)
      : null;
  return null;
}

/** A page cursor from a query string: a positive whole number, or none. */
export function textCursor(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const cursor = Number(value);
  if (!Number.isSafeInteger(cursor) || cursor < 1)
    throw new UserError('Invalid page of the conversation.');
  return cursor;
}

/**
 * Whether a delivery is for the conversation a reader has open. In a
 * house the reader names its visit: a copy made for an earlier visit of
 * the same seat, arriving late, is not for this one.
 */
export function hearsText(
  frame: TextDelivery,
  open: { channel: string; transcript: string; visit?: string },
): boolean {
  return (
    frame.channel === open.channel &&
    frame.transcript === open.transcript &&
    (open.visit === undefined || frame.message.visit === open.visit)
  );
}

/**
 * What a reader holds after more arrives: each message once, in the
 * server's order. A retry, a page that overlaps and a live copy of a
 * message already read add nothing, and the first copy of an id stands:
 * nobody, its own author included, replaces what a reader holds by using
 * the id again. In a house that copy is the only one there is, and the
 * reader may still report it.
 */
export function mergeText(
  held: readonly TextMessage[],
  more: readonly TextMessage[],
): TextMessage[] {
  const byID = new Map(held.map((m) => [m.id, m]));
  for (const m of more) if (!byID.has(m.id)) byID.set(m.id, m);
  return [...byID.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * How a reader marks a copy it reported: the message's id and the time the
 * table gave it, so the mark belongs to that copy and to no later message
 * that uses the id again.
 */
export const reportMark = (m: Pick<TextMessage, 'id' | 'at'>) =>
  `${m.id}:${m.at}`;

/**
 * What a reader holds after loading the newest page again (a return from
 * a house, a reconnect): that page, and whatever arrived live after it.
 * Older messages are dropped, since text may be missing between them and
 * the page; they are read again by paging back.
 */
export function refreshText(
  held: readonly TextMessage[],
  page: readonly TextMessage[],
): TextMessage[] {
  const newest = page.at(-1)?.seq ?? 0;
  return mergeText(
    page,
    held.filter((m) => m.seq > newest),
  );
}
