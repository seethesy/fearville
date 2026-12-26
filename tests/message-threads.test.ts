// The Storyteller's list of conversations: Everyone and one per player,
// unread first, then the most recent; each with its latest message and
// unread count, whose total is the Messages tab's badge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conversationRows,
  firstLine,
  inConversation,
  playerRows,
} from '../components/message-threads.ts';

const players = ['a', 'b', 'c', 'd'].map((id, i) => ({
  id,
  name: 'Player ' + (i + 1),
  avatar: undefined,
  alive: true,
  departed: false,
}));
let n = 0;
const msg = (from: string, to: string, at: number, text = 'Hi') => ({
  id: 'm' + ++n,
  from,
  to,
  at,
  text,
  kind: 'chat' as const,
});

void test('unread conversations lead, then the most recent, then seat order', () => {
  const messages = [
    msg('host', 'a', 10),
    msg('b', 'host', 20),
    msg('host', 'all', 30),
    msg('c', 'host', 40),
    msg('host', 'c', 50),
  ];
  const rows = conversationRows(players, messages, {
    read: [messages[3].id],
    pins: [],
  });
  assert.deepEqual(
    rows.map((r) => r.id),
    ['b', 'c', 'all', 'a', 'd'],
  );
  assert.equal(rows[0].unread, 1);
  assert.equal(rows[1].last?.at, 50);
  assert.equal(rows.at(-1)?.last, undefined);
  // The total of the counts is every unread message from a player.
  assert.equal(
    rows.reduce((sum, r) => sum + r.unread, 0),
    messages.filter((m) => m.from !== 'host' && m.id !== messages[3].id).length,
  );
});

void test('a new message moves its conversation up and raises its count', () => {
  const messages = [msg('host', 'a', 10), msg('host', 'b', 20)];
  const before = conversationRows(players, messages, { read: [], pins: [] });
  assert.equal(before[0].id, 'b');
  const after = conversationRows(
    players,
    [...messages, msg('d', 'host', 30, 'Can I still declare?\nThanks')],
    { read: [], pins: [] },
  );
  assert.equal(after[0].id, 'd');
  assert.equal(after[0].unread, 1);
  assert.equal(firstLine(after[0].last!.text), 'Can I still declare?');
});

void test('pinned conversations lead within their group, never above unread', () => {
  const messages = [msg('host', 'a', 10), msg('c', 'host', 20)];
  const rows = conversationRows(players, messages, {
    read: [],
    pins: ['d'],
  });
  assert.deepEqual(
    rows.map((r) => r.id),
    ['c', 'd', 'a', 'all', 'b'],
  );
});

void test('a thread holds what was sent to or by its player, Everyone the announcements', () => {
  const toAll = msg('host', 'all', 1);
  const fromA = msg('a', 'host', 2);
  const toA = msg('host', 'a', 3);
  assert.ok(inConversation(toAll, 'all'));
  assert.ok(!inConversation(fromA, 'all'));
  assert.ok(inConversation(fromA, 'a') && inConversation(toA, 'a'));
  assert.ok(!inConversation(toA, 'b'));
});

void test('a player has the Storyteller first, then announcements, and the channel only while it is open', () => {
  const messages = [
    msg('host', 'a', 10),
    msg('a', 'host', 20),
    msg('host', 'all', 30),
    msg('b', 'channel:c1', 40),
    msg('a', 'channel:c1', 50),
  ];
  const closed = playerRows('a', false, messages, []);
  assert.deepEqual(
    closed.map((r) => [r.id, r.unread, r.last?.at]),
    [
      ['host', 1, 20],
      ['all', 1, 30],
    ],
  );
  const open = playerRows('a', true, messages, [messages[3].id]);
  assert.deepEqual(
    open.map((r) => [r.id, r.unread]),
    [
      ['host', 1],
      ['all', 1],
      ['channel', 0],
    ],
  );
});
