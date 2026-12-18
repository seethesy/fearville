import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TableConnection,
  FALLBACK_POLL_MS,
  RESUME_PROBE_MS,
  reconnectDelay,
} from '../lib/game/socket-client.ts';
import { parseViewEnvelope, viewContent } from '../lib/game/socket-protocol.ts';
import { newestView } from '../lib/game/live.ts';
import { diffView } from '../lib/game/view-delta.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

class Socket {
  sent: string[] = [];
  send(data: string) {
    this.sent.push(data);
  }
  readyState = 0;
  onopen: WebSocket['onopen'] = null;
  onclose: WebSocket['onclose'] = null;
  onerror: WebSocket['onerror'] = null;
  onmessage: WebSocket['onmessage'] = null;
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.call(this as unknown as WebSocket, new Event('open'));
  }
  drop() {
    this.readyState = 3;
    this.onclose?.call(
      this as unknown as WebSocket,
      new Event('close') as CloseEvent,
    );
  }
  message(data: string) {
    this.onmessage?.call(
      this as unknown as WebSocket,
      { data } as MessageEvent,
    );
  }
}
void test('actions settle only on matching ack; errors and lost acks do not report success', async () => {
  const time = clock(),
    socket = new Socket();
  const connection = new TableConnection({
    code: '123456',
    me: 'host',
    ...time,
    connect: () => socket as unknown as WebSocket,
    poll: async () => {},
    status: () => {},
    view: () => {},
  });
  connection.start();
  socket.open();
  const data = view(
    newGame('123456', 'Host'),
    { id: 'host', host: true },
    1,
    1000,
  );
  socket.message(
    JSON.stringify({ type: 'view', version: 1, serverNow: 1000, data }),
  );
  const result = connection.send({ action: 'vote', yes: true }, 'vote-1')!;
  assert.deepEqual(JSON.parse(socket.sent[1]), {
    type: 'action',
    id: 'vote-1',
    command: { action: 'vote', yes: true },
  });
  socket.message(JSON.stringify({ type: 'ack', id: 'other', ok: true }));
  socket.message(
    JSON.stringify({
      type: 'ack',
      id: 'vote-1',
      ok: false,
      error: 'This ballot closed.',
    }),
  );
  assert.equal((await result).error, 'This ballot closed.');
  const lost = connection.send({ action: 'vote' }, 'vote-2')!;
  const rejected = assert.rejects(lost, /closed/);
  socket.drop();
  connection.stop();
  await rejected;
  assert.equal(connection.send({ action: 'vote' }, 'vote-3'), null);
  connection.stop();
});
function clock() {
  let now = 0,
    id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const setTimer = ((fn: () => void, ms: number) => {
    timers.set(++id, { fn, at: now + ms });
    return id;
  }) as unknown as typeof setTimeout;
  const clearTimer = ((key: number) =>
    timers.delete(key)) as unknown as typeof clearTimeout;
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers]
        .filter(([, v]) => v.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].fn();
    }
    now = end;
  };
  return { setTimer, clearTimer, advance };
}
void test('socket failure starts fallback, reconnects, and stops polling when live', async () => {
  const time = clock(),
    sockets: Socket[] = [],
    states: boolean[] = [];
  let polls = 0;
  const g = newGame('123456', 'Host'),
    frame = view(g, { id: 'host', host: true }, 5, 1000);
  const current: { value: typeof frame | null } = { value: null };
  const connection = new TableConnection({
    code: g.code,
    me: 'host',
    ...time,
    poll: async () => {
      polls++;
    },
    status: (open) => states.push(open),
    connect: () => {
      const s = new Socket();
      sockets.push(s);
      return s as unknown as WebSocket;
    },
    view: (message) => {
      current.value = newestView(current.value, message.data);
    },
  });
  connection.start();
  await Promise.resolve();
  sockets[0].open();
  sockets[0].message(
    JSON.stringify({ type: 'view', version: 5, serverNow: 1000, data: frame }),
  );
  time.advance(FALLBACK_POLL_MS);
  await Promise.resolve();
  assert.equal(polls, 1);
  sockets[0].drop();
  await Promise.resolve();
  assert.equal(polls, 2);
  time.advance(250);
  sockets[1].open();
  sockets[1].message(
    JSON.stringify({ type: 'view', version: 5, serverNow: 1000, data: frame }),
  );
  const stale = { ...frame, version: 4, serverNow: 2000 };
  sockets[1].message(
    JSON.stringify({ type: 'view', version: 4, serverNow: 2000, data: stale }),
  );
  assert.equal(current.value?.version, 5);
  time.advance(FALLBACK_POLL_MS);
  await Promise.resolve();
  assert.equal(polls, 2);
  connection.stop();
  sockets[1].message(
    JSON.stringify({
      type: 'view',
      version: 6,
      serverNow: 1000,
      data: { ...frame, version: 6 },
    }),
  );
  assert.deepEqual(states, [true, false, true]);
  assert.equal(current.value?.version, 5);
});
void test('a refused socket polls only every 30 seconds while retries back off', async () => {
  const time = clock();
  let polls = 0;
  const connection = new TableConnection({
    code: '123456',
    me: 'host',
    ...time,
    connect: () => {
      throw Error('offline');
    },
    poll: async () => {
      polls++;
    },
    view: () => undefined,
    status: () => undefined,
  });
  connection.start();
  await Promise.resolve();
  time.advance(29999);
  await Promise.resolve();
  assert.equal(polls, 1);
  time.advance(1);
  await Promise.resolve();
  assert.equal(polls, 2);
  connection.stop();
  time.advance(60000);
  assert.equal(polls, 2);
});
void test('dropped mid-vote queues ordered actions with the same ids and waits for catch-up before replay', async () => {
  const time = clock(),
    sockets: Socket[] = [],
    phases: string[] = [];
  const game = newGame('123456', 'Host');
  const delivered: number[] = [];
  const frame = (socket: Socket, version: number, now: number) =>
    socket.message(
      JSON.stringify({
        type: 'view',
        version,
        serverNow: now,
        data: view(game, { id: 'host', host: true }, version, now),
      }),
    );
  const connection = new TableConnection({
    code: game.code,
    me: 'host',
    ...time,
    random: () => 1,
    connect: () => {
      const socket = new Socket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
    poll: async () => {},
    status: () => {},
    phase: (phase) => phases.push(phase),
    view: (message) => delivered.push(message.serverNow),
  });
  connection.start();
  sockets[0].open();
  frame(sockets[0], 4, 1000);
  const first = connection.send(
    { action: 'vote', ballot: 'day-1', yes: true },
    'vote-first',
  )!;
  sockets[0].drop();
  const second = connection.send(
    { action: 'chat', text: 'queued' },
    'chat-second',
  )!;
  time.advance(250);
  sockets[1].open();
  assert.deepEqual(JSON.parse(sockets[1].sent[0]), {
    type: 'hello',
    lastVersion: 4,
  });
  assert.equal(sockets[1].sent.length, 1, 'queue waits for current view');
  frame(sockets[1], 6, 2000);
  assert.equal(JSON.parse(sockets[1].sent[1]).id, 'vote-first');
  assert.equal(sockets[1].sent.length, 2, 'one action at a time');
  sockets[1].message(
    JSON.stringify({ type: 'ack', id: 'vote-first', ok: true }),
  );
  assert.equal((await first).ok, true);
  assert.equal(JSON.parse(sockets[1].sent[2]).id, 'chat-second');
  sockets[1].message(
    JSON.stringify({
      type: 'ack',
      id: 'chat-second',
      ok: false,
      error: 'This window closed.',
    }),
  );
  assert.equal((await second).error, 'This window closed.');
  assert.deepEqual(delivered, [1000, 2000]);
  connection.stop();
});
void test('resume keeps an open socket that answers a ping and replaces one that stays silent', async () => {
  const time = clock(),
    sockets: Socket[] = [],
    sessions: (string | undefined)[] = [],
    states: boolean[] = [];
  let polls = 0;
  const game = newGame('123456', 'Host');
  const connection = new TableConnection({
    code: game.code,
    me: 'host',
    ...time,
    random: () => 1,
    connect: () => {
      const socket = new Socket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
    poll: async () => {
      polls++;
    },
    status: (open) => states.push(open),
    session: (session) => sessions.push(session),
    view: () => {},
  });
  const live = (socket: Socket, session: string, version: number) => {
    socket.open();
    socket.message(JSON.stringify({ type: 'hello', session }));
    socket.message(
      JSON.stringify({
        type: 'view',
        version,
        serverNow: 1000,
        data: view(game, { id: 'host', host: true }, version, 1000),
      }),
    );
  };
  const pings = (socket: Socket) =>
    socket.sent
      .map((frame) => JSON.parse(frame) as { type: string; id?: string })
      .filter((frame) => frame.type === 'ping');
  connection.start();
  await Promise.resolve();
  live(sockets[0], 'first', 1);
  // The window regains focus: the open socket is asked, not replaced, and
  // the view is fetched once, as on every return to the page.
  assert.equal(polls, 1);
  connection.resume();
  assert.equal(polls, 2);
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].readyState, 1);
  const [ping] = pings(sockets[0]);
  assert.match(ping.id!, /^[\w-]{1,99}$/);
  // Focus, pageshow and visibility arrive together: one ping, not three.
  connection.resume();
  connection.resume();
  assert.equal(pings(sockets[0]).length, 1);
  // Someone else's pong does not count; its own does, within two seconds.
  sockets[0].message(JSON.stringify({ type: 'pong', id: 'other' }));
  time.advance(RESUME_PROBE_MS - 1);
  sockets[0].message(JSON.stringify({ type: 'pong', id: ping.id }));
  time.advance(60_000);
  assert.equal(sockets.length, 1, 'a socket that answered stays');
  assert.equal(sockets[0].readyState, 1);
  assert.deepEqual(sessions, ['first']);
  assert.deepEqual(states, [true]);
  // The connection is the same one: actions still go out on it.
  void connection.send({ action: 'vote', yes: true }, 'vote-1');
  assert.equal(JSON.parse(sockets[0].sent.at(-1)!).id, 'vote-1');
  sockets[0].message(JSON.stringify({ type: 'ack', id: 'vote-1', ok: true }));
  // A dead socket that still reports OPEN never answers: it is replaced
  // once the two seconds pass, and the new connection has its own id.
  connection.resume();
  assert.equal(pings(sockets[0]).length, 2);
  time.advance(RESUME_PROBE_MS - 1);
  assert.equal(sockets.length, 1);
  time.advance(1);
  assert.equal(sockets[0].readyState, 3, 'a silent socket is replaced');
  assert.equal(sockets.length, 2);
  live(sockets[1], 'second', 2);
  assert.deepEqual(sessions, ['first', undefined, 'second']);
  assert.deepEqual(states, [true, false, true]);
  // A late pong from the replaced socket changes nothing.
  sockets[0].message(JSON.stringify({ type: 'pong', id: 'resume-2' }));
  assert.equal(sockets.length, 2);
  // A socket that is not open yet is replaced at once, as before.
  sockets[1].drop();
  time.advance(250);
  assert.equal(sockets.length, 3);
  connection.resume();
  assert.equal(sockets[2].readyState, 3);
  assert.equal(sockets.length, 4);
  // A socket that closes while it is being asked reconnects the usual way,
  // and the unanswered ping replaces nothing later.
  live(sockets[3], 'fourth', 3);
  connection.resume();
  sockets[3].drop();
  time.advance(250);
  assert.equal(sockets.length, 5);
  live(sockets[4], 'fifth', 4);
  time.advance(RESUME_PROBE_MS);
  assert.equal(sockets.length, 5);
  assert.equal(sockets[4].readyState, 1);
  connection.stop();
});
void test('offline banners appear at one and fifteen seconds and jitter stays within the capped backoff', () => {
  const time = clock(),
    phases: string[] = [];
  const connection = new TableConnection({
    code: '123456',
    me: 'host',
    ...time,
    connect: () => {
      throw Error('offline');
    },
    random: () => 0,
    poll: async () => {},
    view: () => {},
    status: () => {},
    phase: (phase) => phases.push(phase),
  });
  connection.start();
  time.advance(999);
  assert.deepEqual(phases, ['connecting']);
  time.advance(1);
  assert.equal(phases.at(-1), 'reconnecting');
  time.advance(13999);
  assert.equal(phases.at(-1), 'reconnecting');
  time.advance(1);
  assert.equal(phases.at(-1), 'offline');
  for (let n = 0; n < 30; n++) {
    assert.ok(reconnectDelay(n, 0) >= 200);
    assert.ok(reconnectDelay(n, 1) <= 5000);
  }
  connection.stop();
});
void test('envelopes reject another seat, malformed data and mismatched versions; hashes ignore clock/version metadata', () => {
  const g = newGame('123456', 'Host');
  g.players = [newPlayer('Sam', 1)];
  const data = view(g, { id: g.players[0].id, host: false }, 1, 1000);
  const frame = JSON.stringify({
    type: 'view',
    version: 1,
    serverNow: 1000,
    data,
  });
  assert.ok(parseViewEnvelope(frame, g.code, g.players[0].id));
  assert.equal(parseViewEnvelope(frame, g.code, 'host'), null);
  assert.equal(parseViewEnvelope(frame, '654321', g.players[0].id), null);
  assert.equal(parseViewEnvelope('{', g.code, g.players[0].id), null);
  assert.equal(
    viewContent(data),
    viewContent({ ...data, version: 8, serverNow: 8000 }),
  );
  assert.notEqual(
    viewContent(data),
    viewContent({ ...data, hostName: 'Renamed' }),
  );
});

void test('delta frames rebuild the view, and a gap asks for a full view', () => {
  const time = clock(),
    socket = new Socket(),
    views: { version: number; data: ReturnType<typeof view> }[] = [];
  const connection = new TableConnection({
    code: '123456',
    me: 'host',
    ...time,
    connect: () => socket as unknown as WebSocket,
    poll: async () => {},
    status: () => {},
    view: (frame) => views.push(frame),
  });
  connection.start();
  socket.open();
  const g = newGame('123456', 'Host');
  g.players = [newPlayer('Sam', 1)];
  const host = { id: 'host', host: true };
  const first = JSON.parse(JSON.stringify(view(g, host, 1, 1000)));
  socket.message(
    JSON.stringify({ type: 'view', version: 1, serverNow: 1000, data: first }),
  );
  g.hostName = 'Renamed';
  const second = JSON.parse(JSON.stringify(view(g, host, 2, 2000)));
  socket.message(
    JSON.stringify({
      type: 'delta',
      version: 2,
      base: 1,
      serverNow: 2000,
      ops: diffView(first, second),
      cause: 'rename',
    }),
  );
  assert.equal(views.length, 2);
  assert.deepEqual(views[1].data, second);
  assert.equal(views[1].data.players, views[0].data.players);
  // A change from a version this client never held: ask for a full view.
  const sent = socket.sent.length;
  socket.message(
    JSON.stringify({
      type: 'delta',
      version: 4,
      base: 3,
      serverNow: 4000,
      ops: [{ op: 'set', path: ['hostName'], value: 'Later' }],
    }),
  );
  assert.equal(views.length, 2);
  assert.deepEqual(JSON.parse(socket.sent[sent]), {
    type: 'hello',
    lastVersion: 2,
  });
  connection.stop();
});
