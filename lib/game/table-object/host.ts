import { DurableObject } from 'cloudflare:workers';
import { database } from '@/db';
import { tick, requireThat, nextDeadline } from '../engine';
import { tableView } from '../visible-view';
import { type ActionAck } from '../socket-protocol';
import { riteView } from '../../rite/view';
import { renameMember, removeMember } from '../membership';
import { joinSessionD1 } from '../join';
import { closeLobbyStatements } from '../closures';
import type { ProfileDefaults } from '../../accounts/preferences';
import { SerialQueue } from '../serial';
import { OBSERVER_READ_ONLY, povViewer } from '../pov';
import { ObjectParts, type TableMeta } from '../object-storage';
import type { Actor, Command, Game } from '../types';
import { type TableContext } from './context.ts';
import { closeRevokedMethod, hiddenSenders, type SeatCache } from './seats.ts';
import { adminAllowlist } from '../../admin/access';
import { ActionLimiter } from './rate.ts';
import { READ_MARK_LIMIT, TABLE_ACTION_LIMIT, VOICE_LIMIT } from '../store';
import { knownFlags, readFlags } from '../../flags/flags';
import { influenceEnabled, scoringEnabled } from '../../flags/catalog';
import { enforceKills } from '../../flags/game';
import {
  authenticateMethod,
  tableFactsMethod,
  importD1Method,
  currentMethod,
  scheduleMethod,
  destroyMethod,
} from './storage.ts';
import {
  flushProjectionMethod,
  flushEffectsMethod,
  commitMethod,
  settleLaterMethod,
} from './persistence.ts';
import { actionMethod } from './actions.ts';
import { directMethod } from './director.ts';
import type { DirectorState } from '../storyteller/director.ts';
import { liveSessions, sessionsEndedMethod } from './comms.ts';
import { endReading, nameNotice } from './listening.ts';
import { endSessions, settleOnline } from '../online.ts';
import { textHistoryMethod } from './square.ts';
import { playNight } from '../engine/night-run.ts';
import {
  closeIfLeftMethod,
  closeOutlivedMethod,
  lookIfLeftMethod,
  pageAskedMethod,
  pageClosedMethod,
} from './left.ts';
import { Presence } from './presence.ts';
import { handledThroughMethod } from './timer.ts';
import { withReceipt } from './receipts.ts';
import { reportMethod, type SeatReport } from './reports.ts';
import { HouseRelay } from '../online/house-text.ts';
import { endVoiceByRecords, flushVoiceMethod, voiceDesk } from './voice.ts';
import { influenceOf, type Influence } from '../signals/gate.ts';
import { SignalMemory } from '../signals/observe.ts';
import { RunKeeper, type RunOrder } from '../../ai-games/keeper.ts';
import { objects } from '../../ai-games/objects.ts';
import { moveQueue } from '../../ai-games/queue.ts';
import type { RunSettings } from '../../ai-games/settings.ts';
import { BUILD_ID } from '../../runtime/build';
import { TEXT_SEND_LIMIT } from '../online/text.ts';
import {
  publishMethod,
  broadcastMethod,
  fetchMethod,
  webSocketMessageMethod,
} from './sockets.ts';
export class GameTable extends DurableObject {
  private queue = new SerialQueue();
  private pushes = new SerialQueue();
  // Conversation text is kept and passed on in its own order, beside the game.
  private texts = new SerialQueue();
  // House text is never kept. This holds only the ids each current visit
  // has sent, to answer a retry without passing it on twice.
  private houseRelay = new HouseRelay();
  // What was observed of public talk everyone agreed to have read. Never
  // stored: a table that restarts has observed nothing.
  private signals = new SignalMemory();
  // How far this deployment lets what was observed change anything.
  private influence: Influence;
  private parts: ObjectParts;
  // Who has the table open, and since when nobody has.
  private presence: Presence;
  private game?: Game;
  private meta?: TableMeta;
  private seats?: SeatCache;
  // Bumped whenever the seat cache is dropped, so a load that was
  // already running when D1 changed does not store pre-change rows.
  private seatEpoch = 0;
  private settling = false;
  private d1PartsUnknown = false;
  private background = false;
  private limiter = new ActionLimiter(TABLE_ACTION_LIMIT);
  private readLimiter = new ActionLimiter(READ_MARK_LIMIT);
  private textLimiter = new ActionLimiter(TEXT_SEND_LIMIT);
  private voiceLimiter = new ActionLimiter(VOICE_LIMIT);
  // How this table reaches the voice service. A test puts its own in here.
  private voice = voiceDesk();
  // The last view sent on each delta socket, as the client holds it.
  // Lost on hibernation, after which the next push is a full view.
  private sentViews = new WeakMap<
    WebSocket,
    { version: number; data: unknown }
  >();
  // An object under a run's name plays AI games and never holds a table.
  private ai?: RunKeeper;
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.parts = new ObjectParts(ctx.storage);
    this.presence = new Presence(ctx.storage);
    this.influence = influenceOf(env as unknown as Record<string, unknown>);
  }
  private async authenticate(
    actor: Actor,
    code: string,
    communication = false,
  ): Promise<void> {
    return authenticateMethod.call(this.context(), actor, code, communication);
  }
  private async tableFacts(code: string, credentialHash?: string) {
    return tableFactsMethod.call(this.context(), code, credentialHash);
  }
  /** Chat senders `viewer` blocked, from the table's cache. */
  private async hiddenFor(code: string, viewer: string) {
    return hiddenSenders((await this.tableFacts(code)).blocks, viewer);
  }
  private dropSeats() {
    this.seats = undefined;
    this.seatEpoch++;
  }
  private async importD1(code: string, reset = false): Promise<void> {
    return importD1Method.call(this.context(), code, reset);
  }
  private async current(
    code: string,
    actor?: Actor,
    options?: { communication?: boolean; verify?: boolean; flush?: boolean },
  ): Promise<Game> {
    return currentMethod.call(this.context(), code, actor, options);
  }
  private async schedule(): Promise<void> {
    return scheduleMethod.call(this.context());
  }
  private async destroy(): Promise<void> {
    return destroyMethod.call(this.context());
  }
  private async flushProjection(): Promise<void> {
    return flushProjectionMethod.call(this.context());
  }
  private async flushEffects(): Promise<void> {
    return flushEffectsMethod.call(this.context());
  }
  private settleLater(): void {
    return settleLaterMethod.call(this.context());
  }
  private flushVoice(): void {
    return flushVoiceMethod.call(this.context());
  }
  private async commit(
    next: Game,
    actor: Actor | undefined,
    action: string,
    now: number,
    removed?: string,
    cause?: string,
    receipt?: { seat: string; ack: ActionAck },
    director?: DirectorState,
  ): Promise<void> {
    return commitMethod.call(
      this.context(),
      next,
      actor,
      action,
      now,
      removed,
      cause,
      receipt,
      director,
    );
  }
  /** The server's turns at an automatic table; see `directMethod`. */
  private async direct(now: number): Promise<boolean> {
    // The switches are read only where a game could change with them.
    const flags = this.game?.director ? await knownFlags() : null;
    return directMethod.call(
      this.context(),
      now,
      flags && scoringEnabled(flags),
      !!flags && influenceEnabled(flags),
    );
  }
  /** `page`: the actor's table page asks, which keeps the table open. */
  read(code: string, actor?: Actor, page = false) {
    return this.queue.run(async () => {
      const current = await this.current(code, actor, { verify: true });
      if (page && actor)
        await pageAskedMethod.call(this.context(), actor, Date.now());
      return {
        game: structuredClone(current),
        version: this.meta!.version,
        created: this.meta!.created,
      };
    });
  }
  private viewer(g: Game, actor: Actor, pov: unknown) {
    return povViewer(g, actor, pov);
  }
  action(
    code: string,
    actor: Actor,
    c: Command,
    rite = false,
    socket = false,
    session?: string,
  ) {
    nameNotice(c, this.influence);
    return actionMethod.call(
      this.context(),
      code,
      actor,
      c,
      rite,
      socket,
      session,
    );
  }
  /** One page of an Online Play conversation's text, for a seat over HTTP. */
  textHistory(
    code: string,
    actor: Actor,
    request: { channel?: unknown; transcript?: unknown; before?: unknown },
  ) {
    return textHistoryMethod.call(this.context(), code, actor, request);
  }
  /**
   * Keep one report from an authenticated seat at an Online Play table:
   * one Village Square message, one house message the table confirms it
   * delivered to that seat, or a seat's conduct.
   */
  report(code: string, actor: Actor, request: SeatReport) {
    return reportMethod.call(this.context(), code, actor, request);
  }
  /** Count an HTTP table action against its credential's limit. */
  limitAction(actor: Actor) {
    requireThat(actor.credentialHash, 'AUTH');
    this.limiter.count(actor.credentialHash!);
  }
  private remember(seat: string, ack: ActionAck) {
    this.meta!.receipts = withReceipt(this.meta!.receipts, seat, ack);
    this.parts.save(this.game!, this.meta!);
  }
  private async actionReply(
    code: string,
    actor: Actor,
    c: Command,
    rite: boolean,
    ack: ActionAck,
    viewByPush = false,
  ) {
    if (!ack.ok) return { error: ack.error, status: ack.status ?? 400 };
    if (c.preview || viewByPush)
      return { summary: ack.summary, version: ack.version };
    const now = Date.now(),
      viewer = this.viewer(this.game!, actor, c.pov);
    return rite
      ? {
          code,
          me: viewer.id,
          rite: riteView(this.game!, viewer, now),
          version: this.meta!.version,
          serverNow: now,
          summary: ack.summary,
        }
      : {
          summary: ack.summary,
          game: await tableView(
            this.game!,
            viewer,
            this.meta!.version,
            now,
            !!this.game!.sandbox && actor.host,
            actor.id,
            c.compactRecaps === true,
            await this.hiddenFor(code, actor.id),
          ),
        };
  }
  join(
    code: string,
    name: string,
    tokenHash: string,
    invitation?: { id: string; account: string; sender: string; now: number },
    defaults?: ProfileDefaults,
  ) {
    return this.queue.run(async () => {
      await this.current(code, undefined, { verify: true });
      const joined = await joinSessionD1(
        code,
        name,
        tokenHash,
        invitation,
        defaults,
      );
      if (joined) {
        // Their page opens next; until it does, this is the sign of them.
        this.presence.ask(Date.now());
        await this.importD1(code);
      }
      return joined;
    });
  }
  session(code: string, actor: Actor, c: Command) {
    return this.queue.run(async () => {
      requireThat(!actor.observer, OBSERVER_READ_ONLY);
      const current = await this.current(code, actor, { verify: true });
      const g = structuredClone(current),
        now = Date.now();
      if (c.action === 'deleteLobby') {
        requireThat(actor.host, 'Only the Storyteller can delete the lobby.');
        requireThat(g.phase === 'lobby', 'Only a lobby can be deleted.');
        const db = database();
        await db.batch(closeLobbyStatements(db, code, now));
        await this.destroy();
        return;
      }
      let removed = '';
      if (c.action === 'rename') renameMember(g, actor, c.name, now);
      else {
        requireThat(
          c.action === 'remove' || c.action === 'leaveLobby',
          'Unknown session action.',
        );
        requireThat(
          c.action !== 'remove' || actor.host,
          'Only the Storyteller can remove players.',
        );
        if (c.action === 'leaveLobby') {
          requireThat(
            !actor.host,
            'The Storyteller can delete the lobby instead.',
          );
          requireThat(
            g.phase === 'lobby' || g.phase === 'ended',
            'Finish the game or return to the lobby before leaving it.',
          );
        }
        removed = removeMember(
          g,
          actor,
          c.action === 'leaveLobby' ? actor.id : c.player,
          now,
        );
        // A seat that left the table holds no house and no place in one.
        settleOnline(g, now);
        // The night may have waited for that seat's choice alone.
        playNight(g, now);
      }
      await this.commit(g, actor, c.action, now, removed);
    });
  }
  async alarm() {
    return this.queue.run(async () => {
      const restored = this.meta ?? this.parts.load()?.meta;
      if (!restored) return this.aiGames().wake();
      await this.current(restored.code, undefined, { flush: true });
      if (await closeIfLeftMethod.call(this.context(), Date.now())) return;
      // First, so that the alarm set below knows a try is under way.
      this.flushVoice();
      await closeOutlivedMethod.call(this.context(), Date.now());
      const now = Date.now(),
        due = nextDeadline(this.game!, this.meta!.timerThrough ?? 0);
      const next = structuredClone(this.game!);
      const killed = enforceKills(next, await readFlags(), now);
      const ticked = tick(next, now);
      const played = playNight(next, now);
      const ended = endSessions(next, liveSessions(this.ctx), now);
      await handledThroughMethod.call(
        this.context(),
        next,
        ticked || played || killed || ended,
        due,
        now,
      );
      await endReading.call(this.context(), now);
      await endVoiceByRecords.call(this.context(), now);
      // With every device closed, the alarm is what moves an automatic
      // game on.
      await this.direct(now);
    });
  }
  /** The hourly cleanup's visit: deletes the table if it was left long enough. */
  lookIfLeft(code: string) {
    return lookIfLeftMethod.call(this.context(), code);
  }
  private aiGames(): RunKeeper {
    return (this.ai ??= new RunKeeper(
      this.ctx.storage,
      database,
      BUILD_ID,
      () => Date.now(),
      () => moveQueue(database(), objects, Date.now()),
    ));
  }
  /** Starts a run of AI games; only for an object under `runName`. */
  aiStart(id: string, settings: RunSettings) {
    return this.aiGames().start(id, settings);
  }
  aiOrder(order: RunOrder) {
    return this.aiGames().order(order);
  }
  /** Whether it has AI games to play. It goes on with them if it stood. */
  aiKeeps() {
    return this.aiGames().keeps();
  }
  aiView(game: number, after: number) {
    return this.aiGames().view(game, after);
  }
  private publish(
    cause?: string,
    committedAt?: number,
    actorHash?: string,
  ): void {
    return publishMethod.call(this.context(), cause, committedAt, actorHash);
  }
  private async broadcast(
    game: Game,
    version: number,
    cause?: string,
    committedAt?: number,
    actorHash?: string,
  ): Promise<void> {
    return broadcastMethod.call(
      this.context(),
      game,
      version,
      cause,
      committedAt,
      actorHash,
    );
  }
  fetch(r: Request) {
    return fetchMethod.call(this.context(), r);
  }
  async webSocketMessage(
    socket: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    return webSocketMessageMethod.call(this.context(), socket, message);
  }
  private acknowledge(socket: WebSocket, ack: unknown) {
    try {
      socket.send(JSON.stringify(ack));
    } catch {
      /* Dropped after commit: the receipt is replayed on reconnect. */
    }
  }
  async webSocketClose(socket: WebSocket) {
    await this.disconnected(socket, 1000, 'Connection closed.');
  }
  async webSocketError(socket: WebSocket) {
    await this.disconnected(socket, 1011, 'Reconnect to the table.');
  }
  private async disconnected(socket: WebSocket, code: number, reason: string) {
    const now = Date.now();
    socket.close(code, reason);
    await sessionsEndedMethod.call(this.context(), socket);
    await pageClosedMethod.call(this.context(), socket, now);
  }
  /** `left`: the seat whose player signed out of it, when that is the news. */
  notify(code: string, left?: string) {
    return this.queue.run(async () => {
      try {
        // D1 changed outside the object. Drop the cached seats and
        // re-check the revision before the next action or push uses them.
        this.dropSeats();
        await this.current(code, undefined, { verify: true });
        // Whoever lost their place is out before this resolves: the seats
        // are read again now, and no later push or action uses the old ones.
        await closeRevokedMethod.call(this.context(), code, adminAllowlist());
        // A switch change may kill a running feature.
        const now = Date.now(),
          next = structuredClone(this.game!);
        const killed = enforceKills(
          next,
          await readFlags(undefined, true),
          now,
        );
        if (killed) await this.commit(next, undefined, 'switches', now);
        // The same news may end the reading of public claims: a player's
        // account is gone, one blocked another, or the switch is off.
        const ended = await endReading.call(this.context(), now, left);
        // It may also end somebody's voice: a mute, a ban, a seat taken back.
        const silenced = await endVoiceByRecords.call(this.context(), now);
        if (!killed && !ended && !silenced) this.publish();
      } catch (e) {
        if (e instanceof Error && e.message === 'Session not found.') return;
        throw e;
      }
    });
  }

  // The adapters retain this instance and its private state when invoking moved methods.
  private context(): TableContext {
    return this as unknown as TableContext;
  }
}
