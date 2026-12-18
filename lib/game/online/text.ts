import { SQUARE } from './access.ts';

// Text in an Online Play conversation. A connection sends a `text` frame
// that names its channel and the game's transcript; the table answers the
// sender with a `textAck` and passes the message, as another `text` frame,
// to every connection that hears the channel. Text is never a game command:
// it changes nothing but the conversation.

/** The longest message a conversation takes. */
export const TEXT_LIMIT = 1000;
/** Messages in one page of what was said before. */
export const TEXT_PAGE = 50;

/** A message as its readers get it. `from` is the author's seat. */
export type TextMessage = {
  /** The sender's own id for it, the same on every retry. */
  id: string;
  /** The server's order within the transcript; higher was said later. */
  seq: number;
  from: string;
  text: string;
  at: number;
};

/** What a seat asks to say. The seat itself is never part of it. */
export type TextRequest = {
  channel: string;
  transcript: string;
  id: string;
  text: string;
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
 * channel, transcript, id and words (a sender, a time, an order) is dropped.
 */
export function parseTextSend(frame: unknown): TextRequest {
  const value = (frame ?? {}) as Record<string, unknown>;
  if (!textID(value.id)) throw Error('Invalid message identifier.');
  if (typeof value.channel !== 'string' || typeof value.transcript !== 'string')
    throw Error('Choose a conversation.');
  const text = typeof value.text === 'string' ? value.text.trim() : '';
  if (!text) throw Error('Write a message.');
  if (text.length > TEXT_LIMIT)
    throw Error(`Keep a message under ${TEXT_LIMIT} characters.`);
  return {
    channel: value.channel,
    transcript: value.transcript,
    id: value.id,
    text,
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
    Number.isFinite(m.at)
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
    throw Error('Invalid page of the conversation.');
  return cursor;
}

/**
 * What a reader holds after more arrives: each message once, in the
 * server's order. A retry, a page that overlaps and a live copy of a
 * message already read add nothing.
 */
export function mergeText(
  held: readonly TextMessage[],
  more: readonly TextMessage[],
): TextMessage[] {
  const byID = new Map(held.map((m) => [m.id, m]));
  for (const m of more) byID.set(m.id, m);
  return [...byID.values()].sort((a, b) => a.seq - b.seq);
}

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
