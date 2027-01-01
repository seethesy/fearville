import { env } from 'cloudflare:workers';
import { exportPKCS8, generateKeyPair } from 'jose';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { database } from '@/db';
import { forgetFlags, upsertFlag } from '@/lib/flags/flags';
import { PROMPT_TEXT } from '@/lib/push/prompts';
import { sendInvite } from '@/lib/social/invites';
import { openTable, until, type Table } from './table';

// Notifications as the live table sends them: the commit that opens a vote,
// starts a night or invites a friend is what calls the phones.

const values = env as unknown as Record<string, unknown>;
let sent: { token: string; title: string; table: string }[] = [];
/** Apple's answer, which a test may hold back. */
let apple: () => Promise<Response>;

beforeEach(async () => {
  await upsertFlag('local', 'push', 'on', 'test').run();
  forgetFlags();
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  values.APNS_KEY_ID = 'KEY';
  values.APNS_PRIVATE_KEY = await exportPKCS8(privateKey);
  sent = [];
  apple = async () => new Response(null);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as {
      aps: { alert: { title: string } };
      table: string;
    };
    sent.push({
      token: url.split('/').at(-1)!,
      title: body.aps.alert.title,
      table: body.table,
    });
    return apple();
  });
});
afterEach(() => {
  delete values.APNS_KEY_ID;
  delete values.APNS_PRIVATE_KEY;
  vi.unstubAllGlobals();
});

/** The Storyteller ends the defense. */
const openVote = async (table: Table) => {
  const { game } = (await table.stored())!;
  await table.act(table.host, {
    action: 'advance',
    phaseToken: `${game.day}:${game.night}:${game.phase}`,
  });
};
let phones = 0;
/** An account with a phone, and a seat at `table` when it has one. */
async function phone(name: string, table?: Table, player?: string) {
  const token = String(++phones).padStart(64, '0');
  const db = database();
  await db.batch([
    db
      .prepare('INSERT INTO accounts(id,name,email,created) VALUES (?,?,?,0)')
      .bind(name, name, `${name}@example.invalid`),
    db
      .prepare(
        'INSERT INTO account_sessions(hash,account,expires) VALUES (?,?,?)',
      )
      .bind(`${name}-session`, name, Date.now() + 1e9),
    db
      .prepare(
        'INSERT INTO push_devices(token,account,session,updated) VALUES (?,?,?,0)',
      )
      .bind(token, name, `${name}-session`),
    ...(table
      ? [
          db
            .prepare(
              'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,?)',
            )
            .bind(
              `${table.code}:${player}`,
              name,
              table.code,
              player!,
              Number(player === 'host'),
            ),
        ]
      : []),
  ]);
  return token;
}

test('opening the vote calls each voter once, and a vote given calls nobody', async () => {
  const table = await openTable('defense');
  const { game } = (await table.stored())!;
  const [first, second] = [
    await phone('first', table, table.first.id),
    await phone('second', table, table.second.id),
  ];
  await phone('nominee', table, game.active!.target);
  await phone('teller', table, 'host');
  await openVote(table);
  expect((await table.stored())!.game.phase).toBe('voting');
  await until(() => sent.length >= 2);
  const call = { title: PROMPT_TEXT.vote.title, table: table.code };
  expect(sent.sort((a, b) => (a.token < b.token ? -1 : 1))).toEqual([
    { token: first, ...call },
    { token: second, ...call },
  ]);

  await table.act(table.first, { action: 'vote', yes: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sent).toHaveLength(2);
});

test('the table answers and plays on while Apple does not', async () => {
  const table = await openTable('defense');
  await phone('waiting', table, table.first.id);
  let answered = false;
  apple = async () => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    answered = true;
    return new Response(null);
  };
  await openVote(table);
  await until(() => sent.length === 1);
  await table.act(table.first, { action: 'vote', yes: true });
  const { game } = (await table.stored())!;
  expect(game.active!.votes[table.first.id]).toBe(true);
  expect(answered).toBe(false);
  await until(() => answered);
});

test('an invitation calls the friend once, however often it is sent', async () => {
  const table = await openTable('lobby', undefined, 'INVITE');
  await phone('sender', table, table.first.id);
  const friend = await phone('friend');
  await database()
    .prepare(
      "INSERT INTO friendships(requester,addressee,status,created,updated) VALUES ('sender','friend','accepted',0,0)",
    )
    .run();
  const invite = () =>
    sendInvite(
      new Request('https://table.test/api/social'),
      'sender',
      table.code,
      'friend',
      Date.now(),
    );
  await invite();
  await until(() => sent.length === 1);
  await invite();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sent).toEqual([
    { token: friend, title: PROMPT_TEXT.invite.title, table: table.code },
  ]);
});
