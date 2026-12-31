// What a client and its table say to each other about voice, over the game
// socket. Sound never travels this way.

/** Ask for a place in one conversation's voice, or give it up. */
export type VoiceRequest = {
  id: string;
  /** The game the client means; one left over from an earlier game fails. */
  transcript: string;
  /** `square`, `house:<id>` or `broadcast`. */
  channel: string;
  leave?: boolean;
};
/** A place in one voice room, for the connection that asked. */
export type VoicePlace = {
  /** Where to connect, and the pass that lets this seat in. */
  url: string;
  pass: string;
  channel: string;
  /** The seat's own id in the room, as its view names it. */
  speaker: string;
  /** The microphone may be turned on. */
  speak: boolean;
};
/** The answer, sent to the connection that asked and no other. */
export type VoiceAnswer =
  | ({ type: 'voice'; id: string; ok: true; left?: undefined } & VoicePlace)
  | { type: 'voice'; id: string; ok: true; left: true }
  | { type: 'voice'; id: string; ok: false; error: string };

const word = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= most;

export function parseVoiceRequest(frame: unknown): VoiceRequest | null {
  const raw = frame as Partial<Record<keyof VoiceRequest, unknown>> | null;
  if (
    !raw ||
    !word(raw.id, 80) ||
    !word(raw.transcript, 80) ||
    !word(raw.channel, 120) ||
    (raw.leave !== undefined && typeof raw.leave !== 'boolean')
  )
    return null;
  return {
    id: raw.id,
    transcript: raw.transcript,
    channel: raw.channel,
    ...(raw.leave && { leave: true }),
  };
}

/** An answer as the client takes it, or null for any other frame. */
export function parseVoiceAnswer(frame: unknown): VoiceAnswer | null {
  const raw = frame as Partial<Record<string, unknown>> | null;
  if (raw?.type !== 'voice' || !word(raw.id, 80)) return null;
  const id = raw.id;
  if (raw.ok === false)
    return {
      type: 'voice',
      id,
      ok: false,
      error: word(raw.error, 400) ? raw.error : VOICE_UNANSWERED,
    };
  if (raw.ok !== true) return null;
  if (raw.left === true) return { type: 'voice', id, ok: true, left: true };
  if (
    !word(raw.url, 400) ||
    !word(raw.pass, 4000) ||
    !word(raw.channel, 120) ||
    !word(raw.speaker, 80) ||
    typeof raw.speak !== 'boolean'
  )
    return null;
  const { url, pass, channel, speaker, speak } = raw;
  return { type: 'voice', id, ok: true, url, pass, channel, speaker, speak };
}

/** Told when the table did not answer, or is out of reach. */
export const VOICE_UNANSWERED =
  'Voice could not be reached. You can still write.';
/** How a client asks its table, whatever connection it has. */
export type VoiceTransport = {
  ask: (request: VoiceRequest) => Promise<VoiceAnswer>;
};
