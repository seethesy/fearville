import { logTableFault, UserError } from '../../http/response.ts';
import { loadDecision } from '../store';
import { errorResponse } from '@/lib/http';
import { tick, snapshot, requireThat } from '../engine';
import { executeAtTable, playNight } from '../engine/night-run.ts';
import { decisionName } from '../engine/decision-names.ts';
import { alreadyRead } from '../engine/reads.ts';
import {
  beginListening,
  endSessions,
  isOnlineAction,
  SET_ONLINE,
} from '../online.ts';
import { commsContext, liveSessions } from './comms.ts';
import {
  admitReading,
  asksToRead,
  endReading,
  listeningStanding,
} from './listening.ts';
import { riteAction, tickRite } from '../../rite/engine';
import { tableView } from '../visible-view';
import { commandPreview } from '../view/command-preview.ts';
import { actionID, normalizeCommand, type ActionAck } from '../socket-protocol';
import { riteView } from '../../rite/view';
import {
  canApplyLatest,
  canApplyUnchangedEdit,
  sawTableAsItStands,
} from '../concurrency';
import { prepareProgression } from '../../social/start';
import { syncResult } from '../../social/results';
import type { Actor, Command } from '../types';
import { OBSERVER_READ_ONLY } from '../pov';
import { readFlags } from '../../flags/flags';
import {
  applyStartFlags,
  enforceKills,
  riteConfigAllowed,
} from '../../flags/game';
import {
  patternEnabled,
  riteEnabled,
  scriptEnabled,
} from '../../flags/catalog';
import { type TableContext } from './context.ts';
import { pageAskedMethod } from './left.ts';
import { readGeneration } from '../../rite/generation-store';
import { ORGANIZER_ACTIONS, ORGANIZER_ONLY } from '../storyteller/table.ts';
import { AUTOMATIC_RITE } from '../storyteller/rite.ts';
import { RATED_NEEDS_AI } from '../rated.ts';
import { matchSecret, startAutomatic, STARTED } from '../storyteller/start.ts';
import type { DirectorState } from '../storyteller/director.ts';
import {
  automaticEnabled,
  onlineEnabled,
  ratedNeedsAi,
  readingEnabled,
  scoringEnabled,
} from '../../flags/catalog';
import { AUTOMATIC_OFF, ONLINE_STAYS_OFF } from '../../flags/game';
import { organizerCredential } from './seats.ts';
export function actionMethod(
  this: TableContext,
  code: string,
  actor: Actor,
  c: Command,
  rite = false,
  socket = false,
  session?: string,
) {
  return this.queue.run(async () => {
    // Only socket actions reply before D1 is written.
    this.background = socket;
    try {
      return await run.call(this);
    } finally {
      this.background = false;
    }
  });
  async function run(this: TableContext) {
    requireThat(!actor.observer, OBSERVER_READ_ONLY);
    // A socket action trusts the object's game and cached seats
    // (kept current by `notify`); HTTP actions keep re-checking D1.
    await this.current(code, actor, {
      communication: c?.action === 'chat',
      verify: !socket,
    });
    if (!socket) await pageAskedMethod.call(this, actor, Date.now());
    c = normalizeCommand(c);
    // The connection, mute and blocks behind an Online Play command are the
    // table's to state, never the client's.
    delete c.comms;
    const online = !rite && isOnlineAction(c.action);
    const reading = !rite && c.action === 'readMessages';
    if (reading) this.readLimiter.count(actor.credentialHash ?? actor.id);
    if (online)
      c.comms = commsContext(
        await this.tableFacts(code),
        actor,
        socket ? session : undefined,
        Date.now(),
      );
    // An opted-in socket client gets its view by push only, so the
    // ack carries no view. HTTP replies and Rite acks keep theirs.
    const viewByPush = socket && !rite && c.viewByPush === true;
    const id = actionID(c.requestId) ? c.requestId : undefined;
    // A preview changes nothing, so it leaves no receipt and reads none:
    // the real command may follow under the same id.
    const preview = !!c.preview;
    const cached =
      id &&
      !preview &&
      this.meta!.receipts?.[actor.id]?.find((ack) => ack.id === id);
    if (cached)
      return this.actionReply(code, actor, c, rite, cached, viewByPush);
    try {
      const now = Date.now();
      const flags = await readFlags();
      const caughtUp = structuredClone(this.game!);
      const killed = enforceKills(caughtUp, flags, now);
      const ticked = tick(caughtUp, now);
      // A visit whose connection is gone ends before anything else happens.
      const ended = endSessions(caughtUp, liveSessions(this.ctx), now);
      if (ticked || killed || ended)
        await this.commit(caughtUp, actor, 'tick', now);
      await endReading.call(this, now);
      const g = structuredClone(this.game!),
        version = this.meta!.version;
      const viewer = this.viewer(g, actor, c.pov);
      // Another device, or a page that opens again: nothing to write or push.
      if (reading && alreadyRead(g, viewer, c))
        return this.actionReply(
          code,
          actor,
          c,
          rite,
          { type: 'ack', id: id ?? '', ok: true, summary: 'Read.', version },
          viewByPush,
        );
      // The organizer's rights belong to one account's own seat. They are
      // checked against the table's seats on every request, so a seat
      // that changed hands, an admin's credential or a Storyteller's
      // never carries them.
      if (g.automatic && ORGANIZER_ACTIONS.includes(c.action))
        requireThat(
          organizerCredential(
            (await this.tableFacts(code, actor.credentialHash)).rows,
            actor,
            g,
            now,
          ),
          ORGANIZER_ONLY,
        );
      if (asksToRead(c)) await admitReading.call(this, g, actor, flags);
      if (rite) {
        if (
          ['configureRite', 'riteForce', 'riteRedeal', 'ritePassTurn'].includes(
            c.action,
          )
        ) {
          requireThat(viewer.host, 'Only the Storyteller can do that.');
          // The lobby's setup saves at every tap, the whole of it each time:
          // the last one sent is kept, whatever else has changed.
          const live =
            c.action === 'configureRite' &&
            g.phase === 'lobby' &&
            c.phaseToken === `${g.day}:${g.night}:${g.phase}`;
          if (c.epoch === undefined || c.night === undefined)
            requireThat(
              live || c.version === version,
              'The table changed. Refresh setup before saving.',
            );
          else
            requireThat(
              c.epoch === (g.rite?.epoch ?? '') && c.night === g.night,
              'This Rite action belongs to an earlier window.',
            );
          snapshot(g, decisionName(g, actor, c), now);
        }
      } else if (
        // Who is where changes all the time; it applies to the table as it is.
        !online &&
        ![
          'vote',
          'chat',
          'readMessages',
          'nightChoice',
          'reopenChoice',
          'directorRetry',
          // Names the stop it answers, which changes with every reply.
          'cancelRound',
          'mvpVote',
          'claimSeat',
          'leaveSeat',
          'saveNotebook',
          'returnLobby',
        ].includes(c.action) &&
        c.version !== version &&
        !canApplyLatest(viewer, c) &&
        !sawTableAsItStands(viewer, c, this.meta!.revised ?? 0, version) &&
        !canApplyUnchangedEdit(g, viewer, c)
      )
        throw new UserError('The table changed. Review this action again.');
      // The finished game is what a result is worked out from, and
      // returning to the lobby clears it. It is kept here and recorded only
      // once the command is known to be allowed and real.
      const finished =
        c.action === 'returnLobby' && g.phase === 'ended' && !preview
          ? structuredClone(g)
          : undefined;
      if (c.action === 'undo' || c.action === 'rewind') {
        const entry =
          c.action === 'undo'
            ? g.history.at(-1)
            : g.history.find((h) => h.id === c.history);
        if (entry) entry.before = this.parts.snapshot(entry.id);
        await loadDecision(g, c);
      }
      // Switches are authoritative here, so old clients can't
      // bypass them; a game captures them when it starts.
      if (c.action === 'start') applyStartFlags(g, flags, now);
      if (c.action === 'setScript')
        requireThat(
          typeof c.script !== 'string' || scriptEnabled(flags, c.script),
          'That script is unavailable right now. Choose another script.',
        );
      if (c.action === SET_ONLINE && c.online === true)
        requireThat(onlineEnabled(flags), ONLINE_STAYS_OFF);
      if (c.action === 'setRanked' && c.ranked === true && !g.automatic)
        requireThat(!ratedNeedsAi(flags), RATED_NEEDS_AI);
      if (c.action === 'configureRite')
        c.config = riteConfigAllowed(c.config, flags);
      // The server's Night Rite keeps only the puzzles the switches allow.
      const ritePatterns = AUTOMATIC_RITE.patterns.filter((p) =>
        patternEnabled(flags, p),
      );
      if (c.action === 'automaticRite' && c.enabled === true)
        requireThat(
          riteEnabled(flags) && ritePatterns.length > 0,
          'The Night Rite is unavailable right now.',
        );
      // The organizer starts a game at a table the server runs. The deal
      // is worked out here, in the table's queue, from the lobby as it is
      // committed now and a secret made for this start. It is never
      // previewed, and the game and the server's state are written
      // together, so no part of a deal exists unless all of it does.
      const starting = !rite && c.action === 'startAutomatic';
      let director: DirectorState | undefined;
      if (starting) {
        requireThat(!preview, 'A deal cannot be previewed.');
        requireThat(automaticEnabled(flags), AUTOMATIC_OFF);
        applyStartFlags(g, flags, now);
        // Settled in the lobby as it is committed now, before anything is
        // dealt: it is on for this game from the first night or not at all.
        if (g.online?.listening)
          beginListening(
            g,
            listeningStanding(
              await this.tableFacts(code),
              g,
              readingEnabled(flags),
            ),
          );
        director = startAutomatic(
          g,
          viewer,
          matchSecret(),
          now,
          scoringEnabled(flags),
        );
      }
      const summary = starting
        ? STARTED
        : rite
          ? riteAction(g, viewer, c, now)
          : executeAtTable(g, viewer, c, now);
      requireThat(summary !== null, 'Choose a Rite action.');
      if (c.action === 'automaticRite' && g.rite)
        g.rite.config.patterns = g.rite.config.patterns.filter((p) =>
          ritePatterns.includes(p),
        );
      if (finished)
        await syncResult(
          finished,
          finished.gameStartedAt ?? this.meta!.created,
          now,
          version,
        );
      if (c.action === 'configureRite' && g.rite)
        g.rite.generation = await readGeneration();
      if (c.action === 'start' || starting)
        await prepareProgression(g, ratedNeedsAi(flags));
      if (preview)
        return {
          summary,
          version,
          ...commandPreview(this.game!, g, viewer, c, now),
        };
      playNight(g, now);
      // Preparing bank puzzles here avoids generators and writes on GET.
      tickRite(g, now);
      await this.commit(
        g,
        actor,
        c.action,
        now,
        undefined,
        id,
        id
          ? {
              seat: actor.id,
              ack: {
                type: 'ack',
                id,
                ok: true,
                summary,
                version: version + 1,
              },
            }
          : undefined,
        director,
      );
      // A committed action may be what an automatic game was waiting for.
      // The server takes its turns here, in the same place in the queue;
      // the reply then shows the table as those turns left it.
      // A failed turn never fails the action that was already applied: the
      // alarm takes the turn again. A table people run skips this, so its
      // reply leaves at the same point in the queue as it always has.
      if (this.game!.director)
        await this.direct(now).catch((error) =>
          logTableFault(error, 'GameTable.director', code),
        );
      const shown = this.game!.director ? this.game! : g;
      if (viewByPush) return { summary, version: this.meta!.version };
      return rite
        ? {
            code,
            me: viewer.id,
            rite: riteView(shown, viewer, now),
            version: this.meta!.version,
            serverNow: now,
            summary,
          }
        : {
            summary,
            game: await tableView(
              shown,
              viewer,
              this.meta!.version,
              now,
              !!shown.sandbox && actor.host,
              actor.id,
              c.compactRecaps === true,
              await this.hiddenFor(code, actor.id),
            ),
          };
    } catch (error) {
      // A persisted success survives projection/effect failures. Retrying
      // flushes those intents before returning the receipt, never executes twice.
      if (!id || preview) {
        if (
          error instanceof Error &&
          error.message === 'The table changed. Review this action again.'
        )
          return { error: error.message, status: 409 };
        throw error;
      }
      if (this.meta!.receipts?.[actor.id]?.some((ack) => ack.id === id))
        throw error;
      const response = errorResponse(error, 'GameTable.action');
      const body = (await response.json()) as { error: string };
      const ack: ActionAck = {
        type: 'ack',
        id,
        ok: false,
        error: body.error,
        status:
          body.error === 'The table changed. Review this action again.'
            ? 409
            : response.status,
      };
      this.remember(actor.id, ack);
      return { error: ack.error, status: ack.status };
    }
  }
}
