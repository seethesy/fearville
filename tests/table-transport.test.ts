import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TableConnection } from '../lib/game/socket-client.ts';
import { sendTableAction, wakeOnReturn } from '../lib/game/table-transport.ts';
import { newGame } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

class Socket {
  sent: string[] = [];
  readyState = 0;
  onopen: WebSocket['onopen'] = null;
  onclose: WebSocket['onclose'] = null;
  onerror: WebSocket['onerror'] = null;
  onmessage: WebSocket['onmessage'] = null;
  send(data: string) {
    this.sent.push(data);
  }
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
  message(data: unknown) {
    this.onmessage?.call(
      this as unknown as WebSocket,
      { data: JSON.stringify(data) } as MessageEvent,
    );
  }
}
/** A started connection, its sockets, and what it reported. */
function table() {
  const sockets: Socket[] = [],
    states: boolean[] = [];
  const connection = new TableConnection({
    code: '123456',
    me: 'host',
    // Timers never fire here: nothing in these tests waits for one.
    setTimer: (() => 0) as unknown as typeof setTimeout,
    clearTimer: (() => {}) as unknown as typeof clearTimeout,
    connect: () => {
      sockets.push(new Socket());
      return sockets.at(-1) as unknown as WebSocket;
    },
    poll: async () => {},
    status: (open) => states.push(open),
    view: () => {},
  });
  connection.start();
  const live = (socket = sockets.at(-1)!) => {
    socket.open();
    socket.message({
      type: 'view',
      version: 1,
      serverNow: 1000,
      data: view(
        newGame('123456', 'Host'),
        { id: 'host', host: true },
        1,
        1000,
      ),
    });
  };
  return { connection, sockets, states, live };
}
/** An HTTP post that records what it was asked to send. */
function http() {
  const posts: { input: string; init: RequestInit }[] = [];
  const post = async (input: string, init: RequestInit) => {
    posts.push({ input, init });
    return Response.json({ via: 'http' });
  };
  return { posts, post };
}
const action = (body: object, extra: RequestInit = {}): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  ...extra,
});
const actionsSent = (socket: Socket) =>
  socket.sent
    .map((raw) => JSON.parse(raw) as { type: string })
    .filter((frame) => frame.type === 'action');

void test('an action is posted over HTTP at once while the socket is not open', async () => {
  const { connection, sockets, live } = table();
  const { posts, post } = http();
  assert.equal(connection.isOpen(), false);

  // Still connecting: the socket exists but has not finished its handshake.
  const first = await sendTableAction(
    connection,
    '/api/game',
    action({ action: 'vote', yes: true }),
    post,
  );
  assert.deepEqual(await first.json(), { via: 'http' });
  assert.equal(posts.length, 1);
  assert.deepEqual(JSON.parse(posts[0].init.body as string), {
    action: 'vote',
    yes: true,
  });
  sockets[0].open();
  assert.equal(connection.isOpen(), false, 'open only after the first view');
  await sendTableAction(
    connection,
    '/api/rite',
    action({ action: 'move' }),
    post,
  );
  assert.equal(posts.length, 2);

  // The handshake finishes; nothing sent meanwhile is replayed on the socket.
  live();
  assert.equal(connection.isOpen(), true);
  assert.deepEqual(actionsSent(sockets[0]), []);

  // The socket drops and the next one never connects.
  sockets[0].drop();
  assert.equal(connection.isOpen(), false);
  await sendTableAction(
    connection,
    '/api/game',
    action({ action: 'saveNotebook' }),
    post,
  );
  assert.equal(posts.length, 3);

  // No connection at all, and a stopped one.
  await sendTableAction(null, '/api/game', action({ action: 'vote' }), post);
  connection.stop();
  assert.equal(connection.isOpen(), false);
  await sendTableAction(
    connection,
    '/api/game',
    action({ action: 'vote' }),
    post,
  );
  assert.equal(posts.length, 5);
});

void test('an open socket carries the action, except a keepalive request', async () => {
  const { connection, sockets, live } = table();
  const { posts, post } = http();
  live();

  const pending = sendTableAction(
    connection,
    '/api/game',
    action({ action: 'vote', yes: true }),
    post,
  );
  const [frame] = actionsSent(sockets[0]) as unknown as {
    id: string;
    command: Record<string, unknown>;
  }[];
  assert.deepEqual(frame.command, {
    action: 'vote',
    yes: true,
    requestId: frame.id,
    compactRecaps: true,
    viewByPush: true,
  });
  assert.equal(posts.length, 0);
  sockets[0].message({
    type: 'ack',
    id: frame.id,
    ok: false,
    status: 409,
    error: 'This ballot closed.',
  });
  const refused = await pending;
  assert.equal(refused.status, 409);
  assert.equal(
    ((await refused.json()) as { error: string }).error,
    'This ballot closed.',
  );

  // Sent as the page goes away: only fetch outlives the page.
  const kept = action({ action: 'saveNotebook' }, { keepalive: true });
  await sendTableAction(connection, '/api/game', kept, post);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].init.keepalive, true);
  assert.equal(posts[0].init, kept);
  assert.equal(actionsSent(sockets[0]).length, 1);

  // Other routes and bodies are never table actions.
  await sendTableAction(
    connection,
    '/api/session',
    action({ action: 'leave' }),
    post,
  );
  await sendTableAction(connection, '/api/game', { method: 'GET' }, post);
  assert.equal(posts.length, 3);
  assert.equal(actionsSent(sockets[0]).length, 1);
  connection.stop();
});

type Listening = EventTarget & { count: (type: string) => number };
function listening(extra: object = {}): Listening {
  const target = new EventTarget();
  const counts = new Map<string, number>();
  const add = target.addEventListener.bind(target);
  const remove = target.removeEventListener.bind(target);
  return Object.assign(target, extra, {
    addEventListener: (type: string, fn: EventListener) => {
      counts.set(type, (counts.get(type) ?? 0) + 1);
      add(type, fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      counts.set(type, (counts.get(type) ?? 0) - 1);
      remove(type, fn);
    },
    count: (type: string) => counts.get(type) ?? 0,
  }) as Listening;
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

void test('window focus leaves an open socket alone; returning to the page checks it once', async () => {
  const saved = {
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
  };
  const page = listening();
  const doc = listening({ hidden: false }) as Listening & { hidden: boolean };
  Object.defineProperty(globalThis, 'window', {
    value: page,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: doc,
    configurable: true,
  });
  try {
    const { connection, sockets, states, live } = table();
    live();
    let resumes = 0;
    const resume = connection.resume.bind(connection);
    connection.resume = () => {
      resumes++;
      resume();
    };
    const stop = wakeOnReturn(connection);
    // One listener each: page visibility is heard once, through the
    // shared lifecycle subscription.
    assert.equal(doc.count('visibilitychange'), 1);
    assert.equal(page.count('focus'), 1);
    assert.equal(page.count('pageshow'), 1);

    // Focus on a live table: no ping, no new socket, still connected.
    const before = sockets[0].sent.length;
    page.dispatchEvent(new Event('focus'));
    page.dispatchEvent(new Event('focus'));
    await tick();
    assert.equal(resumes, 0);
    assert.equal(sockets.length, 1);
    assert.equal(sockets[0].sent.length, before);
    assert.equal(sockets[0].readyState, 1);
    assert.equal(connection.isOpen(), true);
    assert.deepEqual(states, [true]);

    // Becoming visible, focus and pageshow together: one check, and the
    // socket that can answer stays.
    doc.dispatchEvent(new Event('visibilitychange'));
    page.dispatchEvent(new Event('focus'));
    page.dispatchEvent(new Event('pageshow'));
    await tick();
    assert.equal(resumes, 1);
    assert.equal(sockets.length, 1);
    assert.equal(JSON.parse(sockets[0].sent.at(-1)!).type, 'ping');
    assert.deepEqual(states, [true]);

    // A hidden page is not woken.
    doc.hidden = true;
    page.dispatchEvent(new Event('pageshow'));
    doc.dispatchEvent(new Event('visibilitychange'));
    await tick();
    assert.equal(resumes, 1);
    doc.hidden = false;

    // Focus does wake a table whose socket is gone.
    sockets[0].drop();
    assert.equal(connection.isOpen(), false);
    page.dispatchEvent(new Event('focus'));
    await tick();
    assert.equal(resumes, 2);
    assert.equal(sockets.length, 2);

    stop();
    for (const type of ['focus', 'pageshow', 'online', 'offline'])
      assert.equal(page.count(type), 0, type);
    assert.equal(doc.count('visibilitychange'), 0);
    page.dispatchEvent(new Event('focus'));
    await tick();
    assert.equal(resumes, 2);
    connection.stop();
  } finally {
    for (const [name, descriptor] of Object.entries(saved))
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as Record<string, unknown>)[name];
  }
});

void test('the table page and the ending use this transport, not their own', () => {
  // These are React modules, read as text: they hold no logic of their own
  // for where an action goes or what wakes the connection.
  const hook = readFileSync('hooks/use-table-socket.ts', 'utf8');
  assert.match(hook, /sendTableAction\(active\.current, input, init\)/);
  assert.match(hook, /wakeOnReturn\(connection\)/);
  assert.doesNotMatch(hook, /addEventListener|onLifecycle/);

  const part = (name: string) =>
    readFileSync(`components/session-recap/${name}`, 'utf8');
  const votes = part('use-mvp-votes.ts');
  const ways = part('use-return.ts');
  for (const hook of [votes, ways]) {
    assert.match(hook, /const actionFetch = useTableActions\(\);/);
    assert.match(hook, /await actionFetch\('\/api\/game', /);
  }
  // The only request they make themselves is leaving, a session request.
  assert.equal(votes.match(/\bfetch\(/g), null);
  assert.deepEqual(ways.match(/\bfetch\([^)]*/g), [
    "fetch('/api/session', init",
  ]);
  // The vote buttons, Return to lobby and the Storyteller's correction wait
  // for the connection.
  for (const [name, waits] of [
    ['ending-parts.tsx', 1],
    ['ending.tsx', 2],
    ['teller-ending.tsx', 3],
  ] as const) {
    const screen = part(name);
    assert.match(screen, /const online = useTableOnline\(\);/);
    assert.equal(screen.match(/!online/g)?.length, waits, name);
    assert.equal(screen.match(/\bfetch\(/g), null);
  }
});

void test('an action posted over HTTP carries a request id and asks for compact recaps', async () => {
  const sent: RequestInit[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: unknown, init: RequestInit) => {
    sent.push(init);
    return Response.json({});
  }) as typeof fetch;
  try {
    await sendTableAction(
      null,
      '/api/game',
      action({ action: 'mvpVote', recap: 'r', player: 'p' }),
    );
    await sendTableAction(
      null,
      '/api/game',
      action({ action: 'returnLobby', recap: 'r' }, { keepalive: true }),
    );
  } finally {
    globalThis.fetch = realFetch;
  }
  const [vote, back] = sent.map(
    (init) => JSON.parse(init.body as string) as Record<string, unknown>,
  );
  assert.equal(vote.action, 'mvpVote');
  assert.match(String(vote.requestId), /^[0-9a-f-]{36}$/);
  assert.equal(vote.compactRecaps, true);
  assert.equal(back.compactRecaps, true);
  assert.notEqual(back.requestId, vote.requestId);
  assert.equal(sent[1].keepalive, true);
});
