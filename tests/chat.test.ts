// Messages between the Storyteller and the players: who a message can go to,
// and a retry that never sends it twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';

const host = { id: 'host', host: true };
const ID = '3f0c5a54-3c1b-4c51-9a07-6d5f1f0f7a11';

void test('one message to several players is kept once for each, and none sees who else got it', () => {
  const g = buildFixture('discussion', Date.now());
  const [a, b, c] = g.players;
  const before = g.messages.length;
  const send = () =>
    execute(
      g,
      host,
      {
        action: 'chat',
        to: [a.id, b.id, a.id],
        text: 'Meet me outside.',
        messageId: ID,
      },
      Date.now(),
    );
  send();
  assert.deepEqual(
    g.messages.slice(before).map((m) => [m.to, m.text, m.kind]),
    [
      [a.id, 'Meet me outside.', 'chat'],
      [b.id, 'Meet me outside.', 'chat'],
    ],
  );
  // A retry finds the message it already sent.
  assert.equal(send(), 'Message sent.');
  assert.equal(g.messages.length, before + 2);

  const seen = (id: string) =>
    view(g, { id, host: false }, 1, Date.now()).messages.filter(
      (m) => m.text === 'Meet me outside.',
    );
  assert.deepEqual(
    seen(a.id).map((m) => m.to),
    [a.id],
  );
  assert.equal(seen(c.id).length, 0);
});

void test('several players are all at the table, and only the Storyteller chooses them', () => {
  const g = buildFixture('discussion', Date.now());
  const [a, b, c] = g.players;
  const before = g.messages.length;
  c.departed = true;
  for (const to of [[], [a.id, c.id], [a.id, 'all'], [a.id, 'nobody']])
    assert.throws(
      () => execute(g, host, { action: 'chat', to, text: 'Hi' }, Date.now()),
      /Choose a recipient/,
    );
  assert.equal(g.messages.length, before);
  // A player's message goes to the Storyteller whatever it asks for.
  execute(
    g,
    { id: a.id, host: false },
    { action: 'chat', to: [b.id, a.id], text: 'Psst' },
    Date.now(),
  );
  assert.deepEqual(
    g.messages.slice(before).map((m) => m.to),
    ['host'],
  );
});
