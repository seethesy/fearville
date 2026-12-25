// What a live table logs when a step with no reply to send fails, with the
// real table object: one entry each, the step's behaviour unchanged, and
// nothing of the game in any entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, nightChoiceTask } from '../lib/game/engine.ts';
import { newOnline, type Command, type Game } from '../lib/game/types.ts';
import {
  enableAutomatic,
  type DirectorState,
} from '../lib/game/storyteller/director.ts';
import {
  lanternsFixture,
  organizedLanterns,
  seatId,
} from '../lib/game/storyteller/fixture.ts';
import { neutralPick } from '../lib/game/storyteller/score.ts';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import { logTableFault } from '../lib/http/response.ts';
import { actorFor, credentialOf, openTable } from './real-table.ts';

type Entry = Record<string, unknown>;

const NOTE = 'I think seat four lied';
const MESSAGE = 'meet me at the well';
const SEED = 'match-secret';
/** An error as the engine or a view might build it: from the game itself. */
const telling = (g: Game) =>
  new Error(
    `Seat 5 is the ${g.players[4].role}: ${NOTE}\n${MESSAGE} ${credentialOf('s5')}`,
  );

/** What `run` logs. Each entry is checked for anything of `game`. */
async function logged(game: Game, run: () => Promise<void>) {
  const entries: Entry[] = [];
  const error = console.error;
  console.error = (entry: Entry) => void entries.push(entry);
  try {
    await run();
  } finally {
    console.error = error;
  }
  for (const entry of entries) {
    const text = JSON.stringify(entry);
    for (const secret of [
      NOTE,
      MESSAGE,
      SEED,
      'credential-',
      ...game.players.map((p) => p.name),
      ...game.players.map((p) => p.role),
    ])
      assert.ok(!text.includes(secret), `an entry holds ${secret}: ${text}`);
    assert.equal(entry.table, game.code);
    assert.match(String(entry.requestId), /^[0-9a-f-]{36}$/);
  }
  return entries;
}
const told = (entries: Entry[]) =>
  entries.map(({ event, path, name, message }) => ({
    event,
    path,
    name,
    ...(message !== undefined && { message }),
  }));

/** The Lanterns deal at a table people run, with a note and a message. */
function dealt() {
  const g = lanternsFixture();
  g.notebooks = { s5: { roles: {}, players: {}, text: NOTE } };
  g.messages.push({
    id: 'chat-1',
    from: 's4',
    to: 's5',
    text: MESSAGE,
    at: 2,
    kind: 'chat',
  });
  return g;
}

const DETECTIVE = 'detective:' + seatId(5);
/** The Detective's choice of the seats `a` and `b`, as their phone sends it. */
const investigating = (g: Game, a: number, b: number): Command => ({
  action: 'nightChoice',
  task: DETECTIVE,
  round: nightChoiceTask(g, seatId(5))!.round,
  target: seatId(a),
  target2: seatId(b),
});
/**
 * The same deal run by the server, with its choice window long over and the
 * Detective's choice in, so the server's next turn takes the whole night.
 */
function automatic() {
  const game = organizedLanterns();
  const director = enableAutomatic(game, SEED);
  execute(game, actorFor(seatId(5)), investigating(game, 2, 4), 10);
  return { game, director };
}

void test('a push that fails closes every socket and is logged once', async () => {
  const g = dealt();
  const t = await openTable(g);
  const sockets = ['host', 's4', 's5'].map((id) => t.connect(id));
  const prepare = t.db.prepare.bind(t.db);
  t.inside.dropSeats();
  t.db.prepare = () => {
    throw telling(g);
  };
  const entries = await logged(g, async () => {
    t.inside.publish();
    await t.settled();
  });
  t.db.prepare = prepare;
  assert.deepEqual(told(entries), [
    { event: 'server_error', path: 'GameTable.push', name: 'Error' },
  ]);
  assert.match(String(entries[0].stack), /^Error\n\s+at .*table-faults/);
  for (const socket of sockets) {
    assert.deepEqual(socket.sent, []);
    assert.equal(socket.closed?.code, 1011);
  }
});

void test('one seat that cannot be sent its view is logged and closed; the others get theirs', async () => {
  const g = dealt();
  const t = await openTable(g);
  const [host, gone, other] = ['host', 's4', 's5'].map((id) => t.connect(id));
  gone.broken = telling(g);
  const entries = await logged(g, async () => {
    t.inside.publish();
    await t.settled();
  });
  assert.deepEqual(told(entries), [
    { event: 'server_error', path: 'GameTable.push.seat', name: 'Error' },
  ]);
  assert.equal(gone.closed?.code, 1011);
  for (const socket of [host, other]) {
    assert.equal(socket.closed, undefined);
    assert.equal(socket.sent.length, 1);
  }
});

void test('a background save that fails is logged with what D1 said, and the alarm retries it', async () => {
  const g = dealt();
  const t = await openTable(g);
  const socket = t.connect('s5');
  const batch = t.db.batch.bind(t.db);
  t.db.batch = () =>
    Promise.reject(new Error('D1_ERROR: no such table: session_parts'));
  const entries = await logged(g, async () => {
    const reply = await t.inside.action(
      g.code,
      actorFor('s5'),
      { action: 'chat', to: 's4', text: MESSAGE, requestId: 'request-0001' },
      false,
      true,
    );
    assert.ok(!('error' in reply), JSON.stringify(reply));
    await t.settled();
  });
  assert.deepEqual(told(entries), [
    {
      event: 'database_error',
      path: 'GameTable.save',
      name: 'Error',
      message: 'D1_ERROR: no such table: session_parts',
    },
  ]);
  assert.equal(socket.closed, undefined);
  const owed = t.inside.meta!.projection;
  assert.ok(owed);
  assert.ok(t.alarmAt()! <= Date.now() + 2000);
  t.db.batch = batch;
  assert.deepEqual(await logged(g, () => t.table.alarm()), []);
  assert.equal(t.inside.meta!.projection, undefined);
  const saved = await t.db
    .prepare('SELECT version FROM sessions WHERE code=?')
    .bind(g.code)
    .first<{ version: number }>();
  assert.equal(saved!.version, t.inside.meta!.version);
});

void test('a server turn that fails after an action is logged and leaves the action applied', async () => {
  const game = organizedLanterns(Date.now());
  const director = enableAutomatic(game, SEED);
  const t = await openTable(game, director);
  t.inside.direct = () => Promise.reject(telling(game));
  const entries = await logged(game, async () => {
    const reply = await t.inside.action(
      game.code,
      actorFor(seatId(5)),
      { ...investigating(game, 2, 4), requestId: 'request-0001' },
      false,
      true,
    );
    assert.ok(!('error' in reply), JSON.stringify(reply));
    await t.settled();
  });
  assert.deepEqual(told(entries), [
    { event: 'server_error', path: 'GameTable.director', name: 'Error' },
  ]);
  assert.equal(t.inside.game!.nightChoices![DETECTIVE].target, seatId(2));
});

void test('house sessions that cannot be ended are logged and nothing is thrown', async () => {
  const g = dealt();
  g.phase = 'discovery';
  g.online = newOnline();
  g.online.visits.s5 = {
    id: 'visit',
    house: 's5',
    session: 'session-s5',
    since: 1,
  };
  const t = await openTable(g);
  const socket = t.connect('s5');
  t.inside.commit = () => Promise.reject(telling(g));
  const entries = await logged(g, () =>
    t.table.webSocketClose(socket as unknown as WebSocket),
  );
  assert.deepEqual(told(entries), [
    { event: 'server_error', path: 'GameTable.sessionsEnded', name: 'Error' },
  ]);
});

void test('a server step that throws stops the game as before and is logged once', async () => {
  const { game, director } = automatic();
  // The engine refuses the same seat twice.
  game.nightChoices![DETECTIVE].target2 = seatId(2);
  const t = await openTable(game, director);
  const entries = await logged(game, () => t.table.alarm());
  const pause = t.inside.game!.director!.pause!;
  assert.deepEqual([pause.reason, pause.code], ['integrity', 'step-refused']);
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.path, 'GameTable.director.step');
  assert.equal(entry.name, 'UserError');
  assert.match(
    String(entry.stack),
    /^UserError\n\s+at .*[^]*\/lib\/game\/rules\/resolve\.ts:/,
  );
  // What was thrown is for the log alone: neither the game nor the state
  // kept beside it holds any of it.
  assert.ok(!JSON.stringify([t.inside.game, t.inside.meta]).includes('faults'));
  // Stopped, the server takes no further step and logs nothing more.
  assert.deepEqual(await logged(game, () => t.table.alarm()), []);
});

void test('a clue ranking that throws gives the neutral clue and is logged', async () => {
  const { game, director } = automatic();
  // Settings of the round that no ranking can read.
  const broken = structuredClone(director);
  broken.tuning!.weights = undefined as unknown as NonNullable<
    DirectorState['tuning']
  >['weights'];
  const t = await openTable(game, broken);
  const entries = await logged(game, () => t.table.alarm());
  assert.equal(t.inside.game!.director!.pause, undefined);
  // One entry for each ranked clue of the night: the Librarian's and the
  // Teacher's.
  assert.deepEqual(told(entries), [
    {
      event: 'server_error',
      path: 'GameTable.director.ranking',
      name: 'TypeError',
    },
    {
      event: 'server_error',
      path: 'GameTable.director.ranking',
      name: 'TypeError',
    },
  ]);
  const task = 'hoflibrarian:' + seatId(1);
  const options = clueOptions(game, task).candidates;
  const neutral = neutralPick(
    options.map((c) => c.id),
    SEED,
    task,
  );
  const given = t.inside.meta!.director!.facts.find(
    (f) => f.recipient === seatId(1),
  )!;
  const clue = options.find((c) => c.id === neutral)!;
  assert.deepEqual(given.seats, clue.proposition.seats);
});

void test('an entry keeps the frames of a stack and drops every line of the message', async () => {
  const g = dealt();
  const several = new TypeError(`${NOTE}\n${MESSAGE}\n    is the monster`);
  // The message a stack opens with can differ from the error's own.
  const renamed = new Error(NOTE);
  renamed.message = MESSAGE;
  const entries = await logged(g, async () => {
    logTableFault(several, 'GameTable.test', g.code);
    logTableFault(renamed, 'GameTable.test', g.code);
    logTableFault(NOTE, 'GameTable.test', g.code);
  });
  for (const { stack } of entries.slice(0, 2))
    assert.match(String(stack), /^(Type)?Error(\n\s+at \S.*)+$/);
  assert.deepEqual(told(entries)[2], {
    event: 'server_error',
    path: 'GameTable.test',
    name: 'string',
  });
});
