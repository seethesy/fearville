// A local Worker with its own database for the Online Play suites: tables
// are seeded straight into D1 or created over HTTP, and seats connect over
// the table socket, since a house visit belongs to one connection.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { Miniflare } from 'miniflare';

const sha = (s) => createHash('sha256').update(s).digest('hex');

/** `options` are added to the local Worker's own (Miniflare) options. */
export async function startOnlineWorker(name, options = {}) {
  const root = path.resolve('dist/server');
  const files = fs
    .readdirSync(root, { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .sort((a, b) => Number(b === 'index.js') - Number(a === 'index.js'));
  const worker = new Miniflare({
    name,
    modules: files.map((file) => ({
      type: 'ESModule',
      path: path.join(root, file),
      contents: fs.readFileSync(path.join(root, file), 'utf8'),
    })),
    modulesRoot: root,
    compatibilityDate: '2026-05-15',
    compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: name },
    durableObjects: { GAME_TABLE: { className: 'GameTable', useSQLite: true } },
    ...options,
  });
  await worker.ready;
  const db = await worker.getD1Database('DB');
  for (const file of fs
    .readdirSync('drizzle')
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    let source = fs
      .readFileSync(path.join('drizzle', file), 'utf8')
      .replace(/--[^\n]*/g, '');
    const triggers = [];
    source = source.replace(/CREATE TRIGGER[\s\S]*?END;/gi, (s) => {
      triggers.push(s);
      return '';
    });
    for (const statement of [
      ...source
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      ...triggers,
    ])
      await db.prepare(statement).run();
  }
  const clients = [];
  let addresses = 0;

  /** One HTTP call as a seat (`token`) or an account (`account`). */
  async function call(pathname, { token, account, body } = {}) {
    const response = await worker.dispatchFetch('http://localhost' + pathname, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'cf-connecting-ip': `online-${addresses++}`,
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(account ? { 'X-Account-Authorization': 'Bearer ' + account } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json() };
  }
  async function ok(pathname, options) {
    const r = await call(pathname, options);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data;
  }
  /** A table action over HTTP: no connection stands behind it. */
  const act = (token, command) => call('/api/game', { token, body: command });
  const view = (token) => ok('/api/game', { token });

  /** A signed-in account's credential, to create tables with. */
  async function account(name = 'Online storyteller') {
    const id = 'online-' + randomUUID();
    const credential = randomUUID() + randomUUID();
    await db
      .prepare('INSERT INTO accounts(id,name,email,created) VALUES (?,?,?,0)')
      .bind(id, name, id + '@example.invalid')
      .run();
    await db
      .prepare(
        'INSERT INTO account_sessions(hash,account,expires) VALUES (?,?,?)',
      )
      .bind(sha(credential), id, Date.now() + 3600000)
      .run();
    return { id, credential };
  }

  /**
   * Put a game straight into D1 with a credential for the Storyteller and
   * each player. Returns the tokens by seat id.
   */
  async function seed(game) {
    await db
      .prepare(
        'INSERT INTO sessions(code,state,version,created) VALUES (?,?,0,1)',
      )
      .bind(game.code, JSON.stringify(game))
      .run();
    const tokens = {};
    for (const id of ['host', ...game.players.map((p) => p.id)]) {
      tokens[id] = randomUUID() + randomUUID();
      await db
        .prepare(
          'INSERT INTO members(token_hash,code,player,host,expires) VALUES (?,?,?,?,?)',
        )
        .bind(
          sha(tokens[id]),
          game.code,
          id,
          Number(id === 'host'),
          Date.now() + 3600000,
        )
        .run();
    }
    return tokens;
  }

  /**
   * Open a table socket. The client keeps every frame, knows its
   * connection's `session`, and sends actions that resolve with their ack.
   */
  async function connect(code, token) {
    const response = await worker.dispatchFetch(
      'http://localhost/api/table/socket?code=' + code,
      {
        headers: {
          Upgrade: 'websocket',
          Authorization: 'Bearer ' + token,
          'cf-connecting-ip': `online-${addresses++}`,
        },
      },
    );
    if (response.status !== 101)
      return { status: response.status, data: await response.json() };
    const socket = response.webSocket,
      frames = [];
    socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string' && event.data !== 'pong')
        frames.push(JSON.parse(event.data));
    });
    socket.accept();
    const client = {
      status: 101,
      socket,
      frames,
      async next(predicate, what = 'frame') {
        const deadline = Date.now() + 20000;
        for (;;) {
          const frame = frames.find(predicate);
          if (frame) return frame;
          if (Date.now() > deadline) throw Error(`No ${what} arrived.`);
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      },
      /** The newest view this connection holds. */
      latest() {
        return frames.findLast((f) => f.type === 'view')?.data;
      },
      /** Wait for a pushed view that satisfies `predicate`. */
      viewWhere(predicate, what = 'view') {
        return client
          .next((f) => f.type === 'view' && predicate(f.data), what)
          .then((f) => f.data);
      },
      async act(command) {
        const id = randomUUID();
        socket.send(JSON.stringify({ type: 'action', id, command }));
        return client.next((f) => f.type === 'ack' && f.id === id, 'ack');
      },
      close() {
        socket.close(1000, 'done');
      },
    };
    clients.push(client);
    const hello = await client.next((f) => f.type === 'hello', 'hello');
    client.session = hello.session;
    await client.next((f) => f.type === 'view', 'first view');
    return client;
  }

  async function stop() {
    for (const client of clients)
      try {
        client.socket.close(1000, 'done');
      } catch {
        /* already closed */
      }
    await worker.dispose();
  }
  return { worker, db, call, ok, act, view, account, seed, connect, stop };
}
