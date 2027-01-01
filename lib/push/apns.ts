// One notification to one iPhone through Apple's push service (APNs).
import { importPKCS8, SignJWT } from 'jose';

/** Apple's two push servers. An app from Xcode gets its token from the
 * sandbox, an app from TestFlight or the App Store from production. */
export type PushServer = 'sandbox' | 'production';
const HOSTS: Record<PushServer, string> = {
  sandbox: 'https://api.sandbox.push.apple.com',
  production: 'https://api.push.apple.com',
};

export type PushKey = {
  keyID: string;
  privateKey: string;
  team: string;
  /** The bundle ID of the app the notification is for. */
  topic: string;
  /** Asked first for a token nobody has sent to yet. */
  server: PushServer;
};
export type PushNote = {
  title: string;
  body: string;
  /** The table a tap on the notification opens. */
  table: string;
  /** A newer notification with the same id takes the older one's place. */
  replaces: string;
  /** When it is no longer worth delivering, in milliseconds. */
  until: number;
};
export type PushResult =
  | { status: 'sent'; server: PushServer }
  // Apple knows no such app on a phone any more, or never did.
  | { status: 'gone' }
  | { status: 'failed'; reason: string };

// Apple wants one token for 20 to 60 minutes of requests and refuses a new one
// for each. Every isolate signs for the same half hour.
const TOKEN_LIFE = 30 * 60;
let signed: { for: string; token: Promise<string> } | undefined;

function providerToken(key: PushKey, now: number) {
  const issued = Math.floor(now / 1000 / TOKEN_LIFE) * TOKEN_LIFE;
  const wanted = [key.team, key.keyID, issued].join(':');
  if (signed?.for !== wanted) {
    const token = importPKCS8(
      key.privateKey.replace(/\\n/g, '\n'),
      'ES256',
    ).then((secret) =>
      new SignJWT({})
        .setProtectedHeader({ alg: 'ES256', kid: key.keyID })
        .setIssuer(key.team)
        .setIssuedAt(issued)
        .sign(secret),
    );
    signed = { for: wanted, token };
  }
  return signed.token;
}

/**
 * Sends `note`. `known` is the server that took this phone's token before.
 * Without one, or when that server no longer knows the token, the other one is
 * asked too: a TestFlight build of the staging app uses production.
 */
export async function sendPush(
  key: PushKey,
  device: { token: string; known: PushServer | null },
  note: PushNote,
  now = Date.now(),
): Promise<PushResult> {
  const first = device.known ?? key.server;
  const second: PushServer = first === 'production' ? 'sandbox' : 'production';
  for (const server of [first, second]) {
    const reason = await post(key, server, device.token, note, now);
    if (!reason) return { status: 'sent', server };
    if (reason === 'BadDeviceToken') continue;
    return ['Unregistered', 'ExpiredToken', 'DeviceTokenNotForTopic'].includes(
      reason,
    )
      ? { status: 'gone' }
      : { status: 'failed', reason };
  }
  return { status: 'gone' };
}

/** Apple's reason for a refusal, or '' when it took the notification. */
async function post(
  key: PushKey,
  server: PushServer,
  device: string,
  note: PushNote,
  now: number,
) {
  const response = await fetch(`${HOSTS[server]}/3/device/${device}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await providerToken(key, now)}`,
      'apns-topic': key.topic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(note.until / 1000)),
      'apns-collapse-id': note.replaces,
    },
    body: JSON.stringify({
      aps: {
        alert: { title: note.title, body: note.body },
        sound: 'default',
        'thread-id': note.table,
      },
      table: note.table,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (response.ok) {
    await response.body?.cancel();
    return '';
  }
  const answer = await response
    .json<{ reason?: unknown }>()
    .catch(() => undefined);
  return typeof answer?.reason === 'string'
    ? answer.reason.slice(0, 60)
    : `HTTP ${response.status}`;
}
