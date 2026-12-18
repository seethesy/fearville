import { TEXT_LIMIT, type TextDelivery } from './text.ts';

// A house keeps nothing, so a reader who reports a message is the only one
// who still has it. Each copy the table passes on in a house therefore
// carries a proof: an HMAC, under a key only the table holds, over the
// message and the one reader and visit the copy was made for. Handed back
// with the copy, it shows the table delivered exactly that, to exactly that
// reader, without the table having kept anything about the message.

/** What a proof covers, beside the reader it was made for. */
export type ProvenText = {
  transcript: string;
  /** The house's channel. */
  channel: string;
  id: string;
  seq: number;
  /** The author's seat. */
  from: string;
  at: number;
  text: string;
  /** The reader's visit the copy was delivered on. */
  visit: string;
};

/** A new key for one table: 32 random bytes, as hex. */
export function newProofKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

const hex = (value: string) =>
  /^(?:[a-f0-9]{2})+$/.test(value)
    ? Uint8Array.from(value.match(/../g)!, (pair) => parseInt(pair, 16))
    : null;

const hmacKey = (key: BufferSource) =>
  crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );

/** One unambiguous encoding of everything a proof covers. */
const covered = (m: ProvenText, reader: string) =>
  new TextEncoder().encode(
    JSON.stringify([
      'house-text',
      m.transcript,
      m.channel,
      m.id,
      m.seq,
      m.from,
      m.at,
      m.text,
      reader,
      m.visit,
    ]),
  );

/** The proof for one copy of a house message, made for one reader. */
export async function proveDelivery(
  key: string,
  message: ProvenText,
  reader: string,
): Promise<string> {
  const raw = hex(key);
  if (!raw) throw Error('Invalid proof key.');
  const mac = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(raw),
    covered(message, reader),
  );
  return [...new Uint8Array(mac)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

const short = (value: unknown, limit = 64): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= limit;

/**
 * Whether the table that holds `key` delivered this house message, as a
 * `text` frame with its proof, to the seat `reader`. Any change to the
 * transcript, the house, the id, the order, the author, the time, the
 * words, the visit or the proof, and any other seat as reader, gives
 * false. Reads nothing but its arguments.
 */
export async function verifyDelivery(
  key: string,
  delivered: unknown,
  reader: string,
): Promise<boolean> {
  const frame = (delivered ?? {}) as Partial<TextDelivery>;
  const m = (frame.message ?? {}) as Partial<TextDelivery['message']>;
  const raw = hex(key);
  const proof = typeof m.proof === 'string' ? hex(m.proof) : null;
  if (
    !raw ||
    !proof ||
    !short(reader) ||
    !short(frame.transcript) ||
    !short(frame.channel, 128) ||
    !short(m.id) ||
    !short(m.from) ||
    !short(m.visit) ||
    !short(m.text, TEXT_LIMIT) ||
    !Number.isSafeInteger(m.seq) ||
    !Number.isSafeInteger(m.at)
  )
    return false;
  return crypto.subtle.verify(
    'HMAC',
    await hmacKey(raw),
    proof,
    covered(
      {
        transcript: frame.transcript,
        channel: frame.channel,
        id: m.id,
        seq: m.seq!,
        from: m.from,
        at: m.at!,
        text: m.text,
        visit: m.visit,
      },
      reader,
    ),
  );
}
