// Cached seat checks match the D1 checks they replace.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cacheFresh,
  checkSeat,
  closeRevokedMethod,
  hiddenSenders,
  pushAllowed,
  SEAT_CACHE_MS,
  SEATS_SQL,
  type SeatRow,
} from '../lib/game/table-object/seats.ts';
import { newGame, newPlayer, OBSERVER_ID } from '../lib/game/types.ts';
import { migratedD1 } from './sqlite-d1.ts';

const now = 1_000_000;
const row = (over: Partial<SeatRow> = {}): SeatRow => ({
  token_hash: 'tok',
  player: 'p1',
  host: 0,
  expires: now + 1000,
  mode: null,
  grantor: null,
  seat_account: 'acct',
  account_id: 'acct',
  role: 'player',
  banned: null,
  google_email: null,
  email: 'p1@example.com',
  muted_until: null,
  tester: null,
  ...over,
});
const actor = { id: 'p1', host: false, credentialHash: 'tok' };
const fails = (rows: SeatRow[], message: string, communication = false) =>
  assert.throws(
    () => checkSeat(rows, actor, now, '', communication),
    new RegExp(message),
  );

void test('a valid player seat passes', () => {
  checkSeat([row()], actor, now, '');
  checkSeat([row({ seat_account: null, account_id: null })], actor, now, '');
});

void test('unknown, expired or mismatched credentials are AUTH', () => {
  fails([], 'AUTH');
  fails([row({ expires: now })], 'AUTH');
  fails([row({ player: 'p2' })], 'AUTH');
  fails([row({ host: 1 })], 'AUTH');
  fails([row({ mode: 'observe' })], 'AUTH');
  fails([row({ account_id: null })], 'AUTH');
});

void test('bans, admin accounts and mutes are rejected as before', () => {
  fails([row({ banned: 'spam' })], 'BANNED');
  fails([row({ role: 'admin' })], 'ADMIN_GAMEPLAY');
  assert.throws(
    () =>
      checkSeat(
        [row({ email: 'boss@example.com' })],
        actor,
        now,
        'boss@example.com',
      ),
    /ADMIN_GAMEPLAY/,
  );
  checkSeat([row({ muted_until: now + 5 })], actor, now, '');
  fails([row({ muted_until: now + 5 })], 'muted', true);
  checkSeat([row({ muted_until: now - 5 })], actor, now, '', true);
});

void test('observers need the observe grant and skip account checks', () => {
  const observer = { ...actor, observer: true };
  const granted = row({ mode: 'observe', grantor: 'admin', banned: 'x' });
  checkSeat([granted], observer, now, '');
  assert.throws(() => checkSeat([row()], observer, now, ''), /AUTH/);
  // The grant lasts only while the admin who made it is one.
  assert.throws(
    () => checkSeat([{ ...granted, grantor: null }], observer, now, ''),
    /AUTH/,
  );
  assert.equal(pushAllowed([granted], observer, now, ''), true);
  assert.equal(
    pushAllowed([{ ...granted, grantor: null }], observer, now, ''),
    false,
  );
  // An admin's own sandbox credential ends the same way.
  const sandbox = row({ mode: 'sandbox', grantor: null, seat_account: null });
  assert.equal(pushAllowed([sandbox], actor, now, ''), false);
  assert.equal(
    pushAllowed([{ ...sandbox, grantor: 'admin' }], actor, now, ''),
    true,
  );
});

void test('a push goes to exactly the seats an action would be accepted from', () => {
  const observer = { ...actor, observer: true };
  const rows = [
    row(),
    row({ seat_account: null, account_id: null }),
    row({ account_id: null }),
    row({ banned: 'x' }),
    row({ role: 'admin' }),
    row({ email: 'boss@example.com' }),
    row({ expires: now }),
    row({ player: 'p2' }),
    row({ host: 1 }),
    row({ mode: 'observe', grantor: 'admin' }),
    row({ mode: 'observe', grantor: null }),
    row({ mode: 'sandbox', grantor: 'admin' }),
    row({ mode: 'sandbox', grantor: null }),
    row({ muted_until: now + 5 }),
  ];
  for (const who of [actor, observer])
    for (const r of rows) {
      let accepted = true;
      try {
        checkSeat([r], who, now, 'boss@example.com');
      } catch {
        accepted = false;
      }
      assert.equal(
        pushAllowed([r], who, now, 'boss@example.com'),
        accepted,
        JSON.stringify(['observer' in who, r]),
      );
    }
  // A linked seat whose account is gone, and a seat watched as an observer,
  // are refused by both.
  assert.equal(pushAllowed([row({ account_id: null })], actor, now, ''), false);
  assert.equal(
    pushAllowed([row({ mode: 'observe', grantor: 'a' })], actor, now, ''),
    false,
  );
  assert.equal(pushAllowed([row()], observer, now, ''), false);
});

void test('pushes stop for removed, banned, expired or non-player seats', () => {
  assert.equal(pushAllowed([row()], actor, now, ''), true);
  assert.equal(pushAllowed([], actor, now, ''), false);
  assert.equal(pushAllowed([row({ banned: 'x' })], actor, now, ''), false);
  assert.equal(pushAllowed([row({ expires: now })], actor, now, ''), false);
  assert.equal(pushAllowed([row({ role: 'admin' })], actor, now, ''), false);
});

void test('the cache expires and is per table', () => {
  const cache = { code: 'ABCD', at: now, rows: [], blocks: [] };
  assert.equal(cacheFresh(cache, 'ABCD', now + SEAT_CACHE_MS - 1), true);
  assert.equal(cacheFresh(cache, 'ABCD', now + SEAT_CACHE_MS), false);
  assert.equal(cacheFresh(cache, 'WXYZ', now), false);
  assert.equal(cacheFresh(undefined, 'ABCD', now), false);
});

void test('blocked senders are per viewer', () => {
  const blocks = [
    { viewer: 'p1', player: 'p2' },
    { viewer: 'p1', player: 'p3' },
    { viewer: 'p2', player: 'p1' },
  ];
  assert.deepEqual(hiddenSenders(blocks, 'p1'), ['p2', 'p3']);
  assert.deepEqual(hiddenSenders(blocks, 'p3'), []);
});

void test('a change outside the table closes the sockets it revoked before it is reported done', async () => {
  const game = newGame('REVOKE', 'Storyteller');
  const names = ['kept', 'banned', 'removed', 'unlinked', 'muted', 'left'];
  game.players = names.map((name, i) => newPlayer(name, i + 1));
  const id = Object.fromEntries(game.players.map((p) => [p.name, p.id]));
  game.players.find((p) => p.name === 'left')!.departed = true;
  const seat = (name: string, over: Partial<SeatRow> = {}) =>
    row({ token_hash: name, player: id[name], ...over });
  const observer = { id: OBSERVER_ID, host: false, credentialHash: 'watch' };
  const closes: Record<string, number> = {};
  const socket = (hash: string, actor: object) => ({
    deserializeAttachment: () => ({
      actor: { host: false, ...actor, credentialHash: hash },
    }),
    close: (code: number) => (closes[hash] = code),
  });
  const sockets = [
    ...names.map((name) => socket(name, { id: id[name] })),
    socket('watch', { ...observer, observer: true }),
    socket('demoted', { ...observer, observer: true }),
  ];
  // The seats as D1 holds them once the changes are in.
  const rows = [
    seat('kept'),
    seat('banned', { banned: 'abuse' }),
    seat('unlinked', { account_id: null }),
    seat('muted', { muted_until: Date.now() + 60_000 }),
    seat('left'),
    row({
      token_hash: 'watch',
      player: OBSERVER_ID,
      mode: 'observe',
      grantor: 'a',
      seat_account: null,
    }),
    row({
      token_hash: 'demoted',
      player: OBSERVER_ID,
      mode: 'observe',
      grantor: null,
      seat_account: null,
    }),
  ].map((r) => ({ ...r, expires: Date.now() + 60_000 }));
  const order: string[] = [];
  await closeRevokedMethod.call(
    {
      game,
      ctx: { getWebSockets: () => sockets },
      dropSeats: () => order.push('drop'),
      tableFacts: async () => {
        order.push('read');
        return { code: game.code, at: Date.now(), rows, blocks: [] };
      },
    } as unknown as ThisParameterType<typeof closeRevokedMethod>,
    game.code,
    '',
  );
  // The old seats are dropped before the new ones are read.
  assert.deepEqual(order, ['drop', 'read']);
  assert.deepEqual(closes, {
    banned: 1008,
    removed: 1008,
    unlinked: 1008,
    left: 1008,
    demoted: 1008,
  });
  // A mute keeps the seat and refuses chat from the same rows.
  const muted = { id: id.muted, host: false, credentialHash: 'muted' };
  checkSeat(rows, muted, Date.now(), '');
  assert.throws(() => checkSeat(rows, muted, Date.now(), '', true), /muted/);
});

void test('the seat query names the granting admin only while that account is an unbanned admin', async () => {
  const { db, sqlite } = migratedD1();
  sqlite.exec(`
    INSERT INTO sessions(code,state,version,created) VALUES ('GRANTS','{}',0,0);
    INSERT INTO accounts(id,name,email,role,banned,created) VALUES
      ('active','A','a@example.invalid','admin',NULL,0),
      ('demoted','D','d@example.invalid','player',NULL,0),
      ('banned','B','b@example.invalid','admin','abuse',0),
      ('player','P','p@example.invalid','player',NULL,0);
    INSERT INTO members(token_hash,code,player,host,expires) VALUES
      ('by-active','GRANTS','${OBSERVER_ID}',0,9),
      ('by-demoted','GRANTS','${OBSERVER_ID}',0,9),
      ('by-banned','GRANTS','${OBSERVER_ID}',0,9),
      ('seat','GRANTS','p1',0,9);
    INSERT INTO admin_table_grants(token,admin,code,mode,created) VALUES
      ('by-active','active','GRANTS','observe',0),
      ('by-demoted','demoted','GRANTS','observe',0),
      ('by-banned','banned','GRANTS','observe',0);
    INSERT INTO account_seats(id,account,code,player,host) VALUES ('s1','player','GRANTS','p1',0);
  `);
  const { results } = await db.prepare(SEATS_SQL).bind('GRANTS').all<SeatRow>();
  const by = Object.fromEntries(results.map((r) => [r.token_hash, r]));
  assert.deepEqual(Object.keys(by).sort(), [
    'by-active',
    'by-banned',
    'by-demoted',
    'seat',
  ]);
  assert.deepEqual(
    ['by-active', 'by-demoted', 'by-banned', 'seat'].map((t) => [
      by[t].mode,
      by[t].grantor,
    ]),
    [
      ['observe', 'active'],
      ['observe', null],
      ['observe', null],
      [null, null],
    ],
  );
  assert.equal(by.seat.account_id, 'player');
  const watching = (hash: string) => ({
    id: OBSERVER_ID,
    host: false,
    observer: true,
    credentialHash: hash,
  });
  assert.equal(pushAllowed(results, watching('by-active'), 1, ''), true);
  assert.equal(pushAllowed(results, watching('by-demoted'), 1, ''), false);
  assert.equal(pushAllowed(results, watching('by-banned'), 1, ''), false);
});
