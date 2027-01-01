import { hash, errorResponse, logTableFault } from '@/lib/http';
import { requireThat } from '../engine';
import { tableView } from '../visible-view';
import { view } from '../view';
import {
  TABLE_API_VERSION,
  viewContent,
  actionID,
  normalizeCommand,
} from '../socket-protocol';
import { BUILD_ID } from '../../runtime/build';
import { adminAllowlist } from '../../admin/access';
import type { Actor, Command, Game } from '../types';
import { type TableContext, type SocketSeat } from './context.ts';
import { pageConnectedMethod } from './left.ts';
import { hiddenSenders, seated } from './seats.ts';
import { diffView } from '../view-delta';
import { textMethod } from './square.ts';
import { voiceMethod } from './voice.ts';
export function publishMethod(
  this: TableContext,
  cause?: string,
  committedAt?: number,
  actorHash?: string,
): void {
  if (!this.game || !this.meta || !this.ctx.getWebSockets().length) return;
  const game = structuredClone(this.game),
    version = this.meta.version;
  this.ctx.waitUntil(
    this.pushes
      .run(() => this.broadcast(game, version, cause, committedAt, actorHash))
      .catch((error) => {
        logTableFault(error, 'GameTable.push', game.code);
        for (const socket of this.ctx.getWebSockets())
          try {
            socket.close(1011, 'Reconnect to the table.');
          } catch {
            /* already closed */
          }
      }),
  );
}
export async function broadcastMethod(
  this: TableContext,
  game: Game,
  version: number,
  cause?: string,
  committedAt?: number,
  actorHash?: string,
): Promise<void> {
  // A newer queued push contains these changes. D1 may lag behind
  // the object, so compare with the object's own version.
  if (this.meta?.version !== version) return;
  // Seats, account restrictions and blocks come from the table's
  // cache, so a push makes no D1 read unless it is stale or was dropped by
  // `notify`. A credential missing from a cache loaded before this push is
  // checked once against D1 before its socket is closed.
  const started = Date.now();
  let facts = await this.tableFacts(game.code);
  const sockets = this.ctx.getWebSockets();
  if (
    facts.at < started &&
    sockets.some((socket) => {
      const seat = socket.deserializeAttachment() as SocketSeat;
      return !facts.rows.some(
        (r) => r.token_hash === seat.actor.credentialHash,
      );
    })
  ) {
    this.dropSeats();
    facts = await this.tableFacts(game.code);
  }
  const now = Date.now(),
    allowlist = adminAllowlist();
  for (const socket of sockets) {
    try {
      const seat = socket.deserializeAttachment() as SocketSeat;
      if (!seated(facts.rows, seat.actor, game, now, allowlist)) {
        socket.close(1008, 'Session expired.');
        continue;
      }
      const hidden = hiddenSenders(facts.blocks, seat.actor.id);
      const filtered = {
        ...game,
        messages: game.messages.filter(
          (m) => !(m.kind === 'chat' && hidden.includes(m.from)),
        ),
      };
      const data = {
        ...view(filtered, seat.viewer, version, now, seat.sandboxHost, true),
        blockedChatSenders: hidden,
      };
      const fingerprint = await hash(viewContent(data));
      // The acting socket waits for a view at its ack's version, so
      // it gets one even when nothing it can see changed.
      if (
        fingerprint === seat.hash &&
        (!actorHash || seat.actor.credentialHash !== actorHash)
      )
        continue;
      const extra = {
        ...(cause ? { cause } : {}),
        ...(committedAt !== undefined ? { committedAt } : {}),
      };
      const json = JSON.stringify(data);
      let frame = '';
      // A delta socket gets the change from the view it last
      // received, when that is smaller than the whole view.
      if (seat.deltas) {
        const next = JSON.parse(json) as unknown;
        const sent = this.sentViews.get(socket);
        if (sent) {
          const delta = JSON.stringify({
            type: 'delta',
            version,
            base: sent.version,
            serverNow: now,
            ops: diffView(sent.data, next),
            ...extra,
          });
          if (delta.length < json.length) frame = delta;
        }
        this.sentViews.set(socket, { version, data: next });
      }
      socket.send(
        frame ||
          JSON.stringify({
            type: 'view',
            version,
            serverNow: now,
            data,
            ...extra,
          }),
      );
      socket.serializeAttachment({ ...seat, hash: fingerprint });
    } catch (error) {
      logTableFault(error, 'GameTable.push.seat', game.code);
      try {
        socket.close(1011, 'Reconnect to the table.');
      } catch {
        /* socket already closed */
      }
    }
  }
}
export function fetchMethod(this: TableContext, r: Request) {
  return this.queue.run(async () => {
    try {
      requireThat(
        r.headers.get('upgrade')?.toLowerCase() === 'websocket',
        'WebSocket upgrade required.',
      );
      const code = r.headers.get('X-Table-Code') || '';
      const actor = JSON.parse(r.headers.get('X-Table-Actor') || '{}') as Actor;
      const game = await this.current(code, actor, { verify: true });
      const viewer = this.viewer(
        game,
        actor,
        new URL(r.url).searchParams.get('pov'),
      );
      const pair = new WebSocketPair(),
        client = pair[0],
        server = pair[1];
      const sandboxHost = !!game.sandbox && actor.host;
      const deltas = new URL(r.url).searchParams.get('deltas') === '1';
      const session = crypto.randomUUID();
      this.ctx.acceptWebSocket(server, [actor.id]);
      server.serializeAttachment({
        code,
        actor,
        viewer,
        sandboxHost,
        deltas,
        session,
      } satisfies SocketSeat);
      await pageConnectedMethod.call(this, actor);
      server.send(
        JSON.stringify({
          type: 'hello',
          buildId: BUILD_ID,
          apiVersion: TABLE_API_VERSION,
          session,
        }),
      );
      const now = Date.now(),
        version = this.meta!.version;
      const data = await tableView(
        game,
        viewer,
        version,
        now,
        sandboxHost,
        actor.id,
        true,
        await this.hiddenFor(code, actor.id),
      );
      const json = JSON.stringify(data);
      server.send(
        `{"type":"view","version":${version},"serverNow":${now},"data":${json}}`,
      );
      if (deltas)
        this.sentViews.set(server, { version, data: JSON.parse(json) });
      server.serializeAttachment({
        code,
        actor,
        viewer,
        sandboxHost,
        deltas,
        session,
        hash: await hash(viewContent(data)),
      } satisfies SocketSeat);
      return new Response(null, { status: 101, webSocket: client });
    } catch (e) {
      return errorResponse(e, r);
    }
  });
}
export async function webSocketMessageMethod(
  this: TableContext,
  socket: WebSocket,
  message: string | ArrayBuffer,
): Promise<void> {
  if (message === 'ping') {
    socket.send('pong');
    return;
  }
  let id: string | undefined;
  try {
    requireThat(
      typeof message === 'string' && message.length < 20000,
      'Request is too large.',
    );
    const frame = JSON.parse(message as string);
    if (frame.type === 'ping' && actionID(frame.id)) {
      socket.send(
        JSON.stringify({ type: 'pong', id: frame.id, serverNow: Date.now() }),
      );
      return;
    }
    if (frame.type === 'hello') {
      requireThat(
        Number.isSafeInteger(frame.lastVersion) && frame.lastVersion >= 0,
        'Invalid table version.',
      );
      await this.queue.run(async () => {
        const seat = socket.deserializeAttachment() as SocketSeat;
        const code =
          seat.code ?? this.meta?.code ?? this.parts.load()?.meta.code;
        requireThat(code, 'AUTH');
        const game = await this.current(code!, seat.actor, { verify: true }),
          now = Date.now(),
          version = this.meta!.version;
        const data = await tableView(
          game,
          seat.viewer,
          version,
          now,
          seat.sandboxHost,
          seat.actor.id,
          true,
          await this.hiddenFor(code!, seat.actor.id),
        );
        const json = JSON.stringify(data);
        socket.send(
          `{"type":"view","version":${version},"serverNow":${now},"data":${json}}`,
        );
        if (seat.deltas)
          this.sentViews.set(socket, { version, data: JSON.parse(json) });
        socket.serializeAttachment({
          ...seat,
          code,
          hash: await hash(viewContent(data)),
        });
      });
      return;
    }
    if (frame.type === 'text') {
      // Conversation text is not an action: it runs beside the table's
      // queue, and this connection's next action does not wait for it.
      this.ctx.waitUntil(textMethod.call(this, socket, frame));
      return;
    }
    if (frame.type === 'voice') {
      // Nor is a place in voice: it may wait for the voice service, and no
      // action waits for it.
      this.ctx.waitUntil(voiceMethod.call(this, socket, frame));
      return;
    }
    requireThat(
      frame.type === 'action' && actionID(frame.id),
      'Choose an action.',
    );
    id = frame.id;
    const seat = socket.deserializeAttachment() as SocketSeat;
    requireThat(seat.actor.credentialHash, 'AUTH');
    this.limiter.count(seat.actor.credentialHash!);
    const command = {
      ...normalizeCommand(frame.command),
      requestId: id,
      compactRecaps: true,
      pov: seat.sandboxHost ? seat.viewer.id : undefined,
    };
    const result = await this.action(
      seat.code ?? this.meta?.code ?? this.parts.load()!.meta.code,
      seat.actor,
      command,
      command.action === 'configureRite' || command.action.startsWith('rite'),
      true,
      seat.session,
    );
    const failed = 'error' in result && !!result.error;
    // Opted-in clients take the view from the push, once. A preview pushes
    // nothing, so its answer is in the reply.
    const viewByPush =
      (command as Command).viewByPush === true &&
      !(command as Command).preview &&
      !(
        command.action === 'configureRite' || command.action.startsWith('rite')
      );
    this.acknowledge(socket, {
      type: 'ack',
      id,
      ok: !failed,
      error: 'error' in result ? result.error : undefined,
      status: 'status' in result ? result.status : undefined,
      summary: 'summary' in result ? result.summary : undefined,
      ...(viewByPush ? {} : { data: result }),
      serverNow: Date.now(),
      committedAt: this.meta!.receipts?.[seat.actor.id]?.find(
        (ack) => ack.id === id,
      )?.committedAt,
      version:
        'game' in result
          ? result.game?.version
          : 'version' in result
            ? result.version
            : this.meta!.version,
    });
  } catch (error) {
    if (!id) {
      socket.close(1008, 'Invalid table message.');
      return;
    }
    const response = errorResponse(error, '/api/table/socket');
    const body = (await response.json()) as { error: string };
    this.acknowledge(socket, {
      type: 'ack',
      id,
      ok: false,
      ...body,
      status: response.status,
    });
  }
}
