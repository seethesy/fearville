// What the Online Play moderation suites share on top of the harness: a
// seeded table in Discovery, connections that remember what they said, and
// the searches that show where a word is kept.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { newGame, newOnline, newPlayer } from '../lib/game/types.ts';
import type { Command } from './api.ts';
import type { Client, OnlineView, OnlineWorker } from './online-harness.ts';

/** An Online Play game in a timed Discovery with `count` players, `p1` on. */
export function discoveryGame(code: string, count: number, seconds = 900) {
  const game = newGame(code, 'Storyteller');
  game.online = newOnline();
  game.script = 'horrors';
  game.gameStartedAt = 1;
  game.night = game.day = 1;
  game.players = Array.from({ length: count }, (_, i) => ({
    ...newPlayer(`Player ${i + 1}`, i + 1),
    id: `p${i + 1}`,
    role: i === count - 1 ? 'monster' : 'watchman',
    shown: i === count - 1 ? 'monster' : 'watchman',
  }));
  game.phase = 'discovery';
  game.remaining = seconds;
  game.deadline = Date.now() + seconds * 1000;
  return game;
}

/** Where a message goes when it is not the conversation on screen. */
export type Saying = {
  channel?: string;
  visit?: string;
  transcript?: string;
  id?: string;
};

/** The helpers of one running worker `t` (from `startOnlineWorker`). */
export function tableTools(t: OnlineWorker) {
  /** Every connection opened through these tools. */
  const connections: Client[] = [];
  async function connect(code: string, token: string) {
    const client = await t.connect(code, token);
    assert.equal(client.status, 101, JSON.stringify(client.data));
    connections.push(client);
    return client;
  }
  /** Wait until the newest view a connection holds satisfies `predicate`. */
  async function when(
    client: Client,
    predicate: (
      online: OnlineView['online'],
      view: OnlineView,
    ) => boolean | undefined,
    what: string,
  ) {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const view = client.latest();
      if (view && predicate(view.online, view)) return view;
      if (Date.now() > deadline) throw Error(`No view arrived where ${what}.`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  /** An action over the socket that must succeed. */
  async function ok(client: Client, command: Command) {
    const ack = await client.act(command);
    assert.equal(ack.ok, true, `${command.action}: ${ack.error}`);
    return ack;
  }
  /** An action over the socket that must be refused, for a reason like `pattern`. */
  async function refused(client: Client, command: Command, pattern?: RegExp) {
    const ack = await client.act(command);
    assert.equal(ack.ok, false, `${command.action} was accepted`);
    if (pattern) assert.match(ack.error, pattern);
    return ack;
  }
  /** The connection is inside a house, on a visit of its own. */
  const inside = (client: Client, house?: string) =>
    when(
      client,
      (o) =>
        o?.visit?.session === client.session &&
        (!house || o.visit.house === house),
      'the connection is inside',
    );
  async function enter(client: Client, house: string) {
    await ok(client, { action: 'enterHouse', house });
    return (await inside(client, house)).online.visit;
  }
  /** Open the seat's own house, unlocked unless `locked`. Returns its id. */
  async function open(client: Client, locked = false) {
    await ok(client, { action: 'enterOwnHouse' });
    const house = (await inside(client)).online.visit!.house;
    if (!locked) await ok(client, { action: 'lockHouse', locked: false });
    return house;
  }
  async function leave(client: Client) {
    await ok(client, { action: 'leaveHouse' });
    await when(client, (o) => !o.visit && !o.reservation, 'back in the Square');
  }
  /**
   * A round trip on each connection: whatever the table sent it before this
   * call has arrived when it resolves, so "nothing arrived" can be asserted.
   */
  async function settled(...clients: Client[]) {
    await Promise.all(
      clients.map(async (client) => {
        const id = randomUUID();
        client.socket.send(JSON.stringify({ type: 'ping', id }));
        await client.next((f) => f.type === 'pong' && f.id === id, 'pong');
      }),
    );
  }
  /**
   * Say something on a connection: in the house its view shows, on the
   * visit its view shows, or in the Village Square with `channel: 'square'`.
   * Resolves with the table's answer.
   */
  async function say(client: Client, text: string, options: Saying = {}) {
    const online = client.latest().online;
    const channel =
      options.channel ?? 'house:' + (online.visit?.house ?? 'none');
    const visit =
      'visit' in options
        ? options.visit
        : channel === 'square'
          ? undefined
          : online.visit?.id;
    const id = options.id ?? randomUUID();
    const from = client.frames.length;
    client.socket.send(
      JSON.stringify({
        type: 'text',
        id,
        channel,
        transcript: options.transcript ?? online.transcript,
        text,
        ...(visit ? { visit } : {}),
      }),
    );
    return client.next(
      (f, i) => i >= from && f.type === 'textAck' && f.id === id,
      'text answer',
    );
  }
  /** A message that must be accepted. Resolves with it. */
  async function said(client: Client, text: string, options?: Saying) {
    const ack = await say(client, text, options);
    assert.equal(ack.ok, true, JSON.stringify(ack));
    return ack.message;
  }
  /** The copies of one message a connection got. */
  const heard = (client: Client, id: string) =>
    client.frames.filter((f) => f.type === 'text' && f.message.id === id);
  /** Wait until a connection gets a copy of a message. */
  const hears = (client: Client, id: string) =>
    client.next((f) => f.type === 'text' && f.message.id === id, 'delivery');
  /** The Storyteller's action over HTTP, at the table's current version. */
  async function hostAct(token: string, command: Command) {
    const r = await t.act(token, {
      ...command,
      version: (await t.view(token)).version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.game;
  }
  /** The tables of D1 that hold a word, by name. */
  async function d1Holding(word: string) {
    const tables = (
      await t.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
        )
        .all()
    ).results;
    const found: string[] = [];
    for (const { name } of tables) {
      const rows = (await t.db.prepare(`SELECT * FROM "${String(name)}"`).all())
        .results;
      if (JSON.stringify(rows).includes(word)) found.push(String(name));
    }
    return found.sort((a, b) => String(a).localeCompare(String(b)));
  }
  /** Link a seat to a new account. Returns the account. */
  async function link(code: string, seat: string, host = false) {
    const account = await t.account(seat);
    await t.db
      .prepare(
        'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,?)',
      )
      .bind(`${code}:${seat}`, account.id, code, seat, Number(host))
      .run();
    return account;
  }
  return {
    connections,
    connect,
    when,
    ok,
    refused,
    inside,
    enter,
    open,
    leave,
    settled,
    say,
    said,
    heard,
    hears,
    hostAct,
    d1Holding,
    link,
  };
}

/** Whether any file under a table object storage directory holds a word. */
export function objectsHold(storage: string, word: string) {
  return fs
    .readdirSync(storage, { recursive: true, encoding: 'utf8' })
    .map((file) => path.join(storage, file))
    .filter((file) => fs.statSync(file).isFile())
    .some((file) => fs.readFileSync(file).includes(word));
}
