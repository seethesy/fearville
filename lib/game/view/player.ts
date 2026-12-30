import {
  hostBackdrop,
  hostPicture,
  resolvedAvatars,
  validBackdrop,
} from '../avatars.ts';
import { riteView } from '../../rite/view.ts';
import {
  SCRIPTS,
  standardCounts,
  setupCounts,
  cursedCount,
  formerRoles,
  ownCurses,
  role,
  curseDef,
  phaseName,
  AUTOMATIC_MAX_SEATS,
  AUTOMATIC_MIN_SEATS,
  type Game,
  type Actor,
  type Player,
} from '../types.ts';
import {
  setupIssues,
  setupChecks,
  winHints,
  automaticWinner,
  nightChoiceTask,
  alignment,
} from '../engine.ts';
import {
  choiceLapsed,
  nightChoiceDeadlineFor,
  nightChoiceWindowDeadline,
  nightChoiceTimeLeft,
  ownWindowDeadline,
} from '../hms.ts';
import { isRated } from '../../social/progression.ts';
import { rulesFor } from '../engine/script.ts';
import { fracturedRoles } from '../rules/setup.ts';
import { shownFace, shownTold } from '../rules/night-results.ts';
import { roleTips } from '../role-tips.ts';
import { feedPage, LIVE_FEED_LIMIT, visibleMessages } from '../feed.ts';
import { visibleReads } from '../engine/reads.ts';
import { claimDesk, waitingClaimView } from './claims.ts';
import { controls } from './controls.ts';
import { declaredBy, seatStatuses } from './seats.ts';
import { nightOrder } from './host.ts';
import { aftermathFields, nightFields, type ChoiceTask } from './night.ts';
import { recapFields } from './recaps.ts';
import { rulingFields, skipHint } from './ruling.ts';
import { deadRoles } from '../hms/loki.ts';
import { wukongList, wukongPage } from '../hms/wukong.ts';
import { executedJester } from '../hof/jester.ts';
import { voteFields } from './votes.ts';
import { onlineView } from '../online.ts';
import { shownRated } from '../rated.ts';
import {
  automaticLobbyIssue,
  organizerName,
  organizes,
} from '../storyteller/table.ts';
/**
 * What a viewer may know about a game the server runs, or null when people
 * run it. `waiting` is the same for every seat and says nothing of what the
 * game waits for. `reopen` is set only for the seat whose own renewed
 * choice ran out. `exit` is set only for the organizer, once every missing
 * choice's window has run out, and `retry` only for the organizer, while
 * the server has stopped itself and may be asked to try again.
 */
function automaticView(
  g: Game,
  a: Actor,
  choiceTask: { key: string } | null,
  now: number,
) {
  const mark = g.director;
  if (!mark) return null;
  const pause = mark.pause;
  const organizer = organizes(g, a);
  return {
    waiting: !!pause,
    reopen: !a.host && !!choiceTask && choiceLapsed(g, choiceTask, now),
    exit: organizer && !!pause?.lapsed,
    retry: organizer && pause?.reason === 'integrity',
  };
}
/**
 * What every seat is told about a table the server runs, or null at a table
 * people run: who its organizer is, the fewest and most players a game is
 * played with, whether it is rated and, in the lobby, what is still missing
 * before a game can start. All of it is the same for every seat except
 * `organizer`, which marks the organizer's own view.
 */
function storytellerView(g: Game, a: Actor) {
  if (!g.automatic) return null;
  return {
    ai: true,
    organizer: organizes(g, a),
    organizerName: organizerName(g),
    seats: AUTOMATIC_MAX_SEATS,
    minSeats: AUTOMATIC_MIN_SEATS,
    casual: !shownRated(g),
    /** The next game, or this one, plays the Night Rite. */
    rite: !!g.rite?.config.enabled,
    startIssue: g.phase === 'lobby' ? automaticLobbyIssue(g) : null,
  };
}
// How many of each team the setup holds, which everybody sees, and the roles
// and curses the Storyteller has picked but not placed, which only they do.
function setupFields(g: Game, a: Actor) {
  return {
    standardCounts: standardCounts(g.script, g.players.length),
    roleDistribution: setupCounts(g),
    formerRoles: formerRoles(g),
    customRoleDistribution: !!g.roleDistribution,
    // How many Villagers are cursed. Only the Storyteller sees the number with
    // a Celestial's curses in it: everybody else is told the table's own.
    cursedCount: a.host ? cursedCount(g) : ownCurses(g),
    ownCurses: ownCurses(g),
    // The Storyteller's role set (from a preset, Randomize or edited; every
    // script) and the curses to place. Storyteller only: it names roles not
    // yet on seats.
    roleSet:
      a.host && g.phase === 'lobby' && g.roleSet
        ? {
            preset: g.roleSet.preset ?? null,
            roles: [...g.roleSet.roles],
            curses: [...g.roleSet.curses],
            ...(g.roleSet.together && { together: true }),
          }
        : null,
  };
}
// A seat's clock is its own: a player the Medium woke, or another seat's
// renewed window, would show who the night is waiting for. The Storyteller's
// runs until the last choice closes.
function choiceDeadline(g: Game, a: Actor, choiceTask: ChoiceTask) {
  if (g.phase !== 'night' || g.sandbox) return null;
  if (a.host) return nightChoiceWindowDeadline(g);
  if (!g.director) return ownWindowDeadline(g, choiceTask);
  return choiceTask
    ? nightChoiceDeadlineFor(g, choiceTask)
    : (g.nightChoiceDeadline ?? 0);
}
// What the viewer's own rating gains or loses from this game.
function ratingPreview(g: Game, a: Actor) {
  if (a.host || !g.progression?.ranked) return null;
  const seat = g.progression.seats.find((p) => p.player === a.id);
  return seat && isRated(seat)
    ? { rating: seat.rating, win: seat.win, loss: seat.loss }
    : null;
}
// A player's private notes are theirs alone: the Storyteller has none.
function ownNotebook(g: Game, a: Actor) {
  return a.host ? null : (g.notebooks?.[a.id] ?? null);
}
// Every seat as the table sees it. The Storyteller's view adds what is hidden.
function seatFields(g: Game, a: Actor) {
  const avatars = resolvedAvatars(g.players);
  return g.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      avatar: avatars.get(p.id),
      backdrop: validBackdrop(p.backdrop),
      deathEffect: p.deathEffect ?? 'spirit',
      publicAlive: p.publicAlive,
      departed: !!p.departed,
      dummy: !!p.dummy,
      alive: a.host ? p.alive : p.publicAlive,
      ghost: g.phase === 'night' && !a.host ? p.ghost : p.ghost,
      ...(a.host
        ? {
            role: p.role,
            shown: p.shown,
            notes: p.notes,
            poisoned: p.poisoned,
            protected: p.protected,
            used: p.used,
            feared: !!p.feared,
            curse: p.curse ?? null,
            fractured: p.fractured ?? null,
            // Every state the in-play Seats tab lists for this seat.
            statuses: seatStatuses(g, p),
            // What they last declared to the whole table, and on which day.
            declared: declaredBy(g, p),
            // The roles Wukong last named for everybody, right or wrong.
            guessed: wukongList(g, p),
          }
        : {}),
      nominated: g.nominees.includes(p.id),
      hasNominated: g.nominators.includes(p.id),
    }));
}
const rulesWinner = (g: Game) => {
  if (executedJester(g)) return 'Jester';
  const side = automaticWinner(g);
  return side === 'Good' || side === 'Evil' ? side : null;
};
// The Storyteller's own lists; empty for everybody else.
function storytellerFields(g: Game, a: Actor) {
  return {
    tasks: a.host && g.phase === 'night' ? nightOrder(g) : [],
    issues: a.host && g.phase === 'lobby' ? setupIssues(g) : [],
    // The same requirements, each with the setup step that fixes it, so the
    // Storyteller's Setup tab can mark its steps. Storyteller only.
    setupChecks: a.host && g.phase === 'lobby' ? setupChecks(g) : [],
    // Win conditions mean nothing before the deal.
    hints:
      a.host && g.phase !== 'lobby' ? [...winHints(g), ...skipHint(g)] : [],
    // The side that has won by the rules, also beside another one that was
    // announced. While the game runs the first of `hints` says why. Nobody
    // but the Storyteller is ever sent it.
    ...(a.host && {
      rulesWinner: g.phase === 'lobby' ? null : rulesWinner(g),
      waitingClaim: waitingClaimView(g),
      // Shown beside a seat until its curse or its role changes.
      curseWarnings: rulesFor(g).curseWarnings?.(g),
      // Questions to approve before the coming night: with the setup picks, and
      // once the day is ruled on. Storyteller only.
      oracleSheets: rulesFor(g).questionSheets?.(g) ?? [],
      claimDesk: claimDesk(g),
    }),
  };
}
// The messages and log lines the viewer may read, newest page only, and where
// each feed's older pages start. The history is the Storyteller's.
function feedFields(g: Game, a: Actor) {
  return {
    messages: visibleMessages(g, a).slice(-LIVE_FEED_LIMIT),
    // How far each side has read a private conversation, for its two people.
    messageReads: visibleReads(g, a),
    log: g.log.filter((l) => a.host || l.public).slice(-LIVE_FEED_LIMIT),
    feeds: {
      messages: feedPage(g, a, 'messages').before,
      log: feedPage(g, a, 'log').before,
      history: a.host ? feedPage(g, a, 'history').before : null,
    },
  };
}
/**
 * What one viewer may see of a game. A field, or a group of related fields,
 * comes from a function that holds the rule for who may see it; only what
 * every viewer may know is written out here.
 */
export function view(
  g: Game,
  a: Actor,
  version: number,
  now: number,
  sandboxHost = false,
  compactRecaps = false,
) {
  // A table the server runs has no Storyteller's view. A Storyteller's
  // credential there sees what somebody with no seat would: it is nobody,
  // so it is not even the "host" the server's private messages come from.
  if ((g.automatic || g.director) && a.host && !a.observer)
    a = { ...a, id: '', host: false };
  const me = g.players.find((p) => p.id === a.id);
  const choiceTask = nightChoiceTask(g, a.id);
  return {
    code: g.code,
    rite: riteView(g, a, now),
    // The same for every seat: whether this game has the Night Rite at all.
    nightRite: !!(g.rite?.config.enabled || g.rite?.squads.length),
    online: onlineView(g, a, now),
    sandbox: !!g.sandbox,
    sandboxHost,
    // An admin watching a live table (read-only).
    observer: !!a.observer,
    script: g.script ?? 'horrors',
    scriptName: SCRIPTS[g.script ?? 'horrors'],
    ...nightFields(g, a, me, choiceTask, now),
    ...setupFields(g, a),
    ...aftermathFields(g, a),
    hostName: g.hostName,
    hostAvatar: hostPicture(g),
    hostBackdrop: hostBackdrop(g),
    host: a.host,
    me: a.id,
    phase: g.phase,
    phaseLabel: phaseName[g.phase],
    day: g.day,
    night: g.night,
    version,
    serverNow: now,
    nightChoiceDeadline: choiceDeadline(g, a, choiceTask),
    // Seconds the night choices have left while the Storyteller has them
    // paused, and null otherwise. No deadline counts down meanwhile.
    nightChoicePaused:
      g.sandbox || g.director
        ? null
        : nightChoiceTimeLeft(g, a.host ? undefined : { task: choiceTask }),
    automatic: automaticView(g, a, choiceTask, now),
    storyteller: storytellerView(g, a),
    deadline: g.deadline,
    remaining: g.remaining,
    // The full length of the clock shown now, for the timer ring: the night
    // choice window at night, otherwise this phase's timer (0 when it has
    // none). Extended time can make the clock run longer.
    timerLength:
      g.phase === 'night'
        ? (g.timers.nightChoice ?? 60)
        : (g.timers[g.phase] ?? 0),
    winner: g.winner,
    gameStartedAt: g.gameStartedAt,
    ranked: shownRated(g),
    ratingPreview: ratingPreview(g, a),
    notebook: ownNotebook(g, a),
    execution: g.execution,
    ...rulingFields(g, a),
    recaps: recapFields(g, a, now, compactRecaps),
    players: seatFields(g, a),
    character: characterView(g, a, me),
    // Loki's own list of who the dead were.
    deadRoles: deadRoles(g, me),
    // What Wukong holds, and the list of roles they sent in. Theirs alone.
    wukong: wukongPage(g, me),
    ...storytellerFields(g, a),
    ...voteFields(g, a),
    ...feedFields(g, a),
    controls: controls(g, a, now),
  };
}
// The viewer's own character card, once roles are dealt. Hidden curses (Drunk,
// Sinful) never appear; shown curses add their text and tips. An Amnesiac
// never sees their role's name or tips, and a Fractured player sees both roles
// in name order.
function characterView(g: Game, a: Actor, me: Player | undefined) {
  if (a.host || g.phase === 'lobby' || !me) return null;
  // A curse placed or broken tonight shows with the night's other results.
  me = shownFace(g, me);
  const perceived = me.shown || me.role;
  const side = alignment({ ...me, role: perceived });
  const curse = curseDef(me.curse);
  const shownCurse =
    curse && !curse.hidden
      ? { id: curse.id, name: curse.name, description: curse.description }
      : null;
  // What this player was told on the first night. It is in their own
  // Messages too.
  const told = shownTold(g, a.id);
  const curseTips = shownCurse ? roleTips('horrors', shownCurse.id) : [];
  if (shownCurse?.id === 'amnesiac')
    return {
      id: '',
      name: 'Unknown role',
      description: shownCurse.description,
      alignment: side,
      tips: curseTips,
      curse: shownCurse,
      told,
      roles: null,
    };
  const both =
    shownCurse?.id === 'fractured' && me.fractured ? fracturedRoles(me) : null;
  if (both)
    return {
      id: '',
      name: both.map((r) => r.name).join(' or '),
      description: both.map((r) => `${r.name}: ${r.description}`).join(' '),
      alignment: side,
      tips: [
        ...both.flatMap((r) => roleTips(g.script ?? 'horrors', r.id)),
        ...curseTips,
      ],
      curse: shownCurse,
      told,
      roles: both.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
      })),
    };
  return {
    // The viewer's own (perceived) role id, so the client
    // can show edited name/ability text. Same info as `name`.
    id: perceived,
    name: role(perceived)?.name,
    description: role(perceived)?.description,
    alignment: side,
    tips: [...roleTips(g.script ?? 'horrors', perceived), ...curseTips],
    curse: shownCurse,
    told,
    roles: null as { id: string; name: string; description: string }[] | null,
  };
}
export type GameView = ReturnType<typeof view> & {
  blockedChatSenders?: string[];
};
