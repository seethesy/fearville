// What the voice service is told and what a browser is given: passes for one
// room, the requests that end them, and the frames that carry both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { jwtVerify } from 'jose';
import {
  parseVoiceAnswer,
  parseVoiceRequest,
  VOICE_UNANSWERED,
} from '../lib/voice/frames.ts';
import { liveKit, PASS_SECONDS, voiceConfig } from '../lib/voice/provider.ts';

const config = {
  url: 'wss://voice.example.invalid',
  key: 'the-key',
  secret: 'a-secret-that-only-this-test-knows',
};
const NOW = Date.UTC(2027, 0, 1);
const read = async (token: string) =>
  (
    await jwtVerify(token, new TextEncoder().encode(config.secret), {
      currentDate: new Date(NOW),
    })
  ).payload as Record<string, unknown> & { video: Record<string, unknown> };

type Asked = { url: string; init?: RequestInit };
/** A service that answers each request as told, and notes what it was asked. */
function service(answer: (asked: Asked, count: number) => number = () => 200) {
  const asked: Asked[] = [];
  const send = async (url: unknown, init?: RequestInit) => {
    asked.push({ url: url as string, init });
    return new Response('{}', { status: answer(asked.at(-1)!, asked.length) });
  };
  return { asked, provider: liveKit(config, send as typeof fetch) };
}
const body = (asked: Asked) =>
  JSON.parse(asked.init!.body as string) as Record<string, unknown>;
const bearer = (asked: Asked) =>
  (asked.init!.headers as Record<string, string>).Authorization.slice(7);

void test('voice needs all three values, and an encrypted address outside a local table', () => {
  const values = {
    VOICE_URL: ' wss://voice.example.invalid/ ',
    VOICE_API_KEY: 'key',
    VOICE_API_SECRET: 'secret',
  };
  assert.deepEqual(voiceConfig(values), {
    url: 'wss://voice.example.invalid',
    key: 'key',
    secret: 'secret',
  });
  for (const missing of Object.keys(values))
    for (const nothing of [undefined, '', '  ', 7])
      assert.equal(voiceConfig({ ...values, [missing]: nothing }), null);
  const plain = { ...values, VOICE_URL: 'ws://127.0.0.1:7880' };
  assert.ok(voiceConfig({ ...plain, ENVIRONMENT: 'local' }));
  for (const ENVIRONMENT of ['staging', 'production', undefined])
    assert.equal(voiceConfig({ ...plain, ENVIRONMENT }), null);
  for (const VOICE_URL of ['https://voice.example.invalid', 'voice'])
    assert.equal(
      voiceConfig({ ...values, VOICE_URL, ENVIRONMENT: 'local' }),
      null,
    );
});

void test('a pass opens one room for one speaker for a minute, and says nothing else', async () => {
  const { asked, provider } = service();
  const speaking = await read(
    await provider.pass(
      { room: 'room-1', speaker: 'speaker-1', publish: true, listen: true },
      NOW,
    ),
  );
  assert.deepEqual(speaking, {
    iss: 'the-key',
    sub: 'speaker-1',
    iat: NOW / 1000,
    nbf: NOW / 1000,
    exp: NOW / 1000 + PASS_SECONDS,
    video: {
      roomJoin: true,
      room: 'room-1',
      canPublish: true,
      canPublishSources: ['microphone'],
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    },
  });
  const listening = await read(
    await provider.pass(
      { room: 'room-1', speaker: 'speaker-2', publish: false, listen: true },
      NOW,
    ),
  );
  assert.equal(listening.video.canPublish, false);
  assert.deepEqual(listening.video.canPublishSources, []);
  const announcing = await read(
    await provider.pass(
      { room: 'room-2', speaker: 'speaker-3', publish: true, listen: false },
      NOW,
    ),
  );
  assert.equal(announcing.video.canSubscribe, false);
  // Signing a pass asks nobody.
  assert.deepEqual(asked, []);
});

void test('ending a speaker puts them out and refuses every pass they had', async () => {
  const { asked, provider } = service();
  await provider.end('room-1', 'speaker-1', NOW);
  assert.equal(asked.length, 1);
  assert.equal(
    asked[0].url,
    'https://voice.example.invalid/twirp/livekit.RoomService/RemoveParticipant',
  );
  assert.deepEqual(body(asked[0]), {
    room: 'room-1',
    identity: 'speaker-1',
    revoke_token_ts: NOW / 1000 + 5,
  });
  // The right to do it reaches this one room.
  assert.deepEqual((await read(bearer(asked[0]))).video, {
    roomAdmin: true,
    room: 'room-1',
  });
  // Somebody who is not there any more is done once their pass is refused.
  const gone = (validated: number) =>
    service((_, count) => (count === 1 ? 404 : validated));
  const refused = gone(401);
  await refused.provider.end('room-1', 'speaker-1', NOW);
  const [, probe] = refused.asked;
  assert.match(probe.url, /\/rtc\/validate\?access_token=/);
  const shown = await read(
    new URL(probe.url).searchParams.get('access_token')!,
  );
  assert.equal(shown.sub, 'speaker-1');
  assert.equal(shown.video.room, 'room-1');
  await assert.rejects(gone(200).provider.end('room-1', 'speaker-1', NOW), {
    message: 'The voice service answered 404.',
  });
  for (const status of [401, 500, 503]) {
    const { provider } = service(() => status);
    await assert.rejects(
      provider.end('room-1', 'speaker-1', NOW),
      // The service's words are left out: they could hold what we sent.
      { message: `The voice service answered ${status}.` },
    );
  }
});

void test('only a service that lets a good pass in and refuses it once ended is trusted', async () => {
  const validated = (asked: Asked) => asked.url.includes('/rtc/validate?');
  const trusted = service((asked, count) =>
    validated(asked) && count > 1 ? 401 : 200,
  );
  assert.equal(await trusted.provider.revokes(NOW), true);
  assert.equal(trusted.asked.filter(validated).length, 2);
  // It takes an ended pass until it runs out.
  assert.equal(await service().provider.revokes(NOW), false);
  // It takes nothing, as with another key.
  const closed = service(() => 401);
  assert.equal(await closed.provider.revokes(NOW), false);
  assert.equal(closed.asked.length, 1);
});

void test('frames are read strictly: a request names a game and a conversation, an answer is whole or none', () => {
  const request = { id: 'a', transcript: 't', channel: 'square' };
  assert.deepEqual(
    parseVoiceRequest({
      type: 'voice',
      ...request,
      seat: 'host',
      leave: false,
    }),
    request,
  );
  assert.deepEqual(parseVoiceRequest({ ...request, leave: true }), {
    ...request,
    leave: true,
  });
  for (const broken of [
    null,
    'voice',
    {},
    { ...request, id: '' },
    { ...request, id: 'x'.repeat(81) },
    { ...request, transcript: undefined },
    { ...request, channel: 7 },
    { ...request, channel: 'x'.repeat(121) },
    { ...request, leave: 'yes' },
  ])
    assert.equal(parseVoiceRequest(broken), null);

  const place = {
    type: 'voice',
    id: 'a',
    ok: true,
    url: 'wss://voice.example.invalid',
    pass: 'pass',
    channel: 'square',
    speaker: 's',
    speak: true,
  };
  assert.deepEqual(parseVoiceAnswer({ ...place, room: 'r' }), place);
  for (const part of ['id', 'ok', 'url', 'pass', 'channel', 'speaker', 'speak'])
    assert.equal(parseVoiceAnswer({ ...place, [part]: undefined }), null, part);
  assert.equal(parseVoiceAnswer({ ...place, type: 'text' }), null);
  assert.deepEqual(
    parseVoiceAnswer({ type: 'voice', id: 'a', ok: true, left: true }),
    { type: 'voice', id: 'a', ok: true, left: true },
  );
  const refused = { type: 'voice', id: 'a', ok: false };
  assert.deepEqual(parseVoiceAnswer({ ...refused, error: 'No.' }), {
    ...refused,
    error: 'No.',
  });
  assert.deepEqual(parseVoiceAnswer(refused), {
    ...refused,
    error: VOICE_UNANSWERED,
  });
});
