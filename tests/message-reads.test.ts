// Who has read what in a private conversation with the Storyteller
// (lib/game/engine/reads.ts): what may be marked, that a mark only moves
// forward, and that nobody but the two of them learns of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { alreadyRead } from '../lib/game/engine/reads.ts';
import { message } from '../lib/game/engine/shared.ts';
import { canApplyLatest, decidedOn } from '../lib/game/concurrency.ts';
import { removeMember } from '../lib/game/membership.ts';
import { savedGameValue } from '../lib/game/saved-state.ts';
import { enableAutomatic } from '../lib/game/storyteller/director.ts';
import { organizedLanterns } from '../lib/game/storyteller/fixture.ts';
import { newGame, newPlayer, type Actor } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

const HOST: Actor = { id: 'host', host: true };

/** Ana and the Storyteller have written, and Bo has one message. */
function table() {
  const g = newGame('READS', 'Host');
  g.players = ['Ana', 'Bo', 'Cy'].map((name, i) => newPlayer(name, i + 1));
  const [ana, bo, cy] = g.players.map((p): Actor => ({
    id: p.id,
    host: false,
  }));
  const write = (from: string, to: string, at: number) => {
    message(g, to, `${from} to ${to} at ${at}`, at, 'chat', from);
    return g.messages.at(-1)!.id;
  };
  const ids = {
    asked: write(ana.id, 'host', 10),
    answered: write('host', ana.id, 20),
    thanked: write(ana.id, 'host', 30),
    toBo: write('host', bo.id, 40),
    toAll: write('host', 'all', 50),
    channel: write(ana.id, 'channel:night', 60),
  };
  const read = (by: Actor, id: string, player?: string) =>
    execute(g, by, { action: 'readMessages', message: id, player }, 100);
  const seen = (by: Actor) => view(g, by, 1, 100).messageReads;
  return { g, ana, bo, cy, ids, read, seen };
}

void test('each side marks what the other wrote, and both see how far it went', () => {
  const { ana, ids, read, seen } = table();
  read(HOST, ids.asked, ana.id);
  assert.deepEqual(seen(ana), { [ana.id]: { host: 10 } });
  read(ana, ids.answered);
  read(HOST, ids.thanked, ana.id);
  assert.deepEqual(seen(ana), { [ana.id]: { host: 30, player: 20 } });
  assert.deepEqual(seen(HOST), seen(ana));
});

void test('a mark never goes back, and one the table holds changes nothing', () => {
  const { g, ana, ids, read, seen } = table();
  const thanked = {
    action: 'readMessages',
    message: ids.thanked,
    player: ana.id,
  };
  assert.equal(alreadyRead(g, HOST, thanked), false);
  read(HOST, ids.thanked, ana.id);
  assert.equal(alreadyRead(g, HOST, thanked), true);
  assert.equal(alreadyRead(g, HOST, { ...thanked, message: ids.asked }), true);
  read(HOST, ids.asked, ana.id);
  assert.deepEqual(seen(HOST), { [ana.id]: { host: 30 } });
});

void test('nothing but a message from the other person can be marked', () => {
  const { g, ana, bo, ids, read } = table();
  const refused: [Actor, string, string?][] = [
    // Their own, somebody else's, an announcement, a Medium's channel.
    [ana, ids.asked],
    [bo, ids.answered],
    [ana, ids.toBo],
    [ana, ids.toAll],
    [bo, ids.channel],
    [HOST, ids.answered, ana.id],
    [HOST, ids.asked, bo.id],
    [HOST, ids.asked],
    [HOST, ids.channel, ana.id],
    [ana, 'no such message'],
  ];
  for (const [by, id, player] of refused)
    assert.throws(() => read(by, id, player), /not here to read/);
  // A player who names somebody else still only marks their own.
  assert.throws(() => read(bo, ids.answered, ana.id), /not here to read/);
  assert.equal(g.messageReads, undefined);
});

void test('nobody else’s view changes at all when a message is read', () => {
  const { g, ana, bo, cy, ids, read } = table();
  const watching: Actor = { ...HOST, observer: true };
  const others = () =>
    [bo, cy, watching].map((by) => JSON.stringify(view(g, by, 1, 100)));
  const before = others();
  read(HOST, ids.thanked, ana.id);
  read(ana, ids.answered);
  assert.deepEqual(others(), before);
  read(bo, ids.toBo);
  assert.deepEqual(view(g, cy, 1, 100).messageReads, {});
  assert.deepEqual(view(g, watching, 1, 100).messageReads, {});
  assert.deepEqual(Object.keys(view(g, ana, 1, 100).messageReads), [ana.id]);
});

void test('reading decides nothing: no undo step, no recap line, no stale control', () => {
  const { g, ana, ids, read } = table();
  g.phase = 'discussion';
  const decided = decidedOn(g);
  read(HOST, ids.asked, ana.id);
  read(ana, ids.answered);
  assert.equal(decidedOn(g), decided);
  assert.equal(g.history.length, 0);
  assert.equal(g.decisions?.length ?? 0, 0);
  for (const by of [HOST, ana])
    assert.ok(canApplyLatest(by, { action: 'readMessages' }));
});

void test('a mark survives a rewind and a reload, and goes with the seat', () => {
  const { g, ana, ids, read } = table();
  execute(
    g,
    HOST,
    { action: 'setRoleSet', roles: ['detective'], curses: [] },
    90,
  );
  read(HOST, ids.thanked, ana.id);
  const saved = savedGameValue(structuredClone(g));
  assert.deepEqual(saved.messageReads, { [ana.id]: { host: 30 } });
  assert.equal(g.history.length, 1);
  execute(g, HOST, { action: 'undo' }, 100);
  assert.deepEqual(g.messageReads, { [ana.id]: { host: 30 } });
  removeMember(g, HOST, ana.id, 110);
  assert.deepEqual(g.messageReads, {});
});

void test('a table the AI Storyteller runs keeps no marks', () => {
  const g = organizedLanterns(1000);
  enableAutomatic(g, 'seed');
  const [player] = g.players;
  message(g, player.id, 'Welcome.', 1000);
  assert.throws(
    () =>
      execute(
        g,
        { id: player.id, host: false },
        { action: 'readMessages', message: g.messages.at(-1)!.id },
        1000,
      ),
    /Nobody reads messages/,
  );
  assert.deepEqual(
    view(g, { id: player.id, host: false }, 1, 1000).messageReads,
    {},
  );
});
