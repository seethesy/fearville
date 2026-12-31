import { SignJWT } from 'jose';

/**
 * The media service that carries voice, spoken to from the server only.
 *
 * It is told as little as possible: a random room id, a random speaker id and
 * whether that speaker may publish and listen. Never a seat, a name, a table
 * code, a role or a phase. Its credentials stay in the Worker; a browser gets
 * one short pass for one room.
 */
export type VoiceProvider = {
  /** Where a browser connects. */
  url: string;
  /** A pass that lets one speaker id join one room, until `PASS_SECONDS`. */
  pass(right: VoiceRight, now: number): Promise<string>;
  /**
   * Puts one speaker id out of a room and refuses every pass it was given,
   * including one that has not run out. Safe to repeat, and safe for a speaker
   * who never joined.
   */
  end(room: string, speaker: string, now: number): Promise<void>;
  /** Puts everyone out of a room. Its id is never used again. */
  close(room: string, now: number): Promise<void>;
  /**
   * Whether the service really refuses an ended pass. Some installations
   * accept one until it runs out, and voice stays off on those.
   */
  revokes(now: number): Promise<boolean>;
};
export type VoiceRight = {
  room: string;
  speaker: string;
  publish: boolean;
  listen: boolean;
};
export type VoiceConfig = { url: string; key: string; secret: string };

/** How long a pass may be used to join. A connected speaker stays connected. */
export const PASS_SECONDS = 60;
const CALL_MS = 5_000;

/**
 * The service this environment uses, or null where it has none. All three
 * values are needed, and a deployed environment needs an encrypted address.
 */
export function voiceConfig(
  values: Record<string, unknown>,
): VoiceConfig | null {
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';
  const url = text(values.VOICE_URL).replace(/\/+$/, '');
  const key = text(values.VOICE_API_KEY);
  const secret = text(values.VOICE_API_SECRET);
  if (!url || !key || !secret) return null;
  const local = values.ENVIRONMENT === 'local' && url.startsWith('ws://');
  return url.startsWith('wss://') || local ? { url, key, secret } : null;
}

/** Voice through a LiveKit server, hosted or our own. */
export function liveKit(
  { url, key, secret }: VoiceConfig,
  send: typeof fetch = fetch,
): VoiceProvider {
  const http = url.replace(/^ws/, 'http');
  const signing = new TextEncoder().encode(secret);
  const sign = (
    claims: Record<string, unknown>,
    now: number,
    seconds: number,
    subject?: string,
  ) => {
    const issued = Math.floor(now / 1000);
    const token = new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(key)
      .setIssuedAt(issued)
      .setNotBefore(issued)
      .setExpirationTime(issued + seconds);
    return (subject ? token.setSubject(subject) : token).sign(signing);
  };
  const pass: VoiceProvider['pass'] = (right, now) =>
    sign(
      {
        video: {
          roomJoin: true,
          room: right.room,
          canPublish: right.publish,
          canPublishSources: right.publish ? ['microphone'] : [],
          canSubscribe: right.listen,
          canPublishData: false,
          canUpdateOwnMetadata: false,
        },
      },
      now,
      PASS_SECONDS,
      right.speaker,
    );
  /** One request to the service's room API. What is gone already is done. */
  const ask = async (
    method: string,
    right: Record<string, unknown>,
    body: Record<string, unknown>,
    now: number,
  ) => {
    const response = await send(`${http}/twirp/livekit.RoomService/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await sign({ video: right }, now, PASS_SECONDS)}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_MS),
    });
    await response.body?.cancel();
    if (!response.ok && response.status !== 404)
      throw new Error(`The voice service answered ${response.status}.`);
  };
  const end: VoiceProvider['end'] = (room, speaker, now) =>
    ask(
      'RemoveParticipant',
      { roomAdmin: true, room },
      {
        room,
        identity: speaker,
        // Every pass issued before this second is refused. It lies a little
        // ahead so a pass signed in the same second is refused too. Speaker
        // ids are never used twice, so no later pass is caught by it.
        revoke_token_ts: Math.floor(now / 1000) + 5,
      },
      now,
    );
  /** Asks the service whether it would let this pass in, without joining. */
  const admits = async (token: string) => {
    const response = await send(
      `${http}/rtc/validate?access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(CALL_MS) },
    );
    await response.body?.cancel();
    return response.ok;
  };
  return {
    url,
    pass,
    end,
    close: (room, now) =>
      ask('DeleteRoom', { roomCreate: true }, { room }, now),
    async revokes(now) {
      const right = {
        room: crypto.randomUUID(),
        speaker: crypto.randomUUID(),
        publish: false,
        listen: false,
      };
      const token = await pass(right, now);
      // Both answers matter: a service that refuses everything is not ready
      // either.
      if (!(await admits(token))) return false;
      await end(right.room, right.speaker, now);
      return !(await admits(token));
    },
  };
}
