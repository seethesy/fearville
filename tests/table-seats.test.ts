// FEAR-78/FEAR-81: cached seat checks match the D1 checks they replace.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cacheFresh,
  checkSeat,
  hiddenSenders,
  pushAllowed,
  SEAT_CACHE_MS,
  type SeatRow,
} from '../lib/game/table-object/seats.ts';

const now = 1_000_000;
const row = (over: Partial<SeatRow> = {}): SeatRow => ({
  token_hash: 'tok',
  player: 'p1',
  host: 0,
  expires: now + 1000,
  mode: null,
  seat_account: 'acct',
  account_id: 'acct',
  role: 'player',
  banned: null,
  google_email: null,
  email: 'p1@example.com',
  muted_until: null,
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
  checkSeat([row({ mode: 'observe', banned: 'x' })], observer, now, '');
  assert.throws(() => checkSeat([row()], observer, now, ''), /AUTH/);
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
