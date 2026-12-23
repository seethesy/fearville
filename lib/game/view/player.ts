import { resolvedAvatars } from '../avatars.ts';
import { MASKED_TASK, masksTaskKey, shownTaskKey } from '../engine/shared.ts';
import { cardKind } from '../ability-kinds.ts';
import { riteView } from '../../rite/view.ts';
import {
  SCRIPTS,
  standardCounts,
  setupCounts,
  cursedCount,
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
  tasks,
  setupIssues,
  setupChecks,
  winHints,
  candidate,
  nameOf,
  eligibleVoters,
  voteThreshold,
  nightChoiceTask,
  alignment,
  healthy,
} from '../engine.ts';
import {
  isMoon,
  ST,
  choiceLapsed,
  nightChoiceDeadlineFor,
  nightChoiceWindowDeadline,
  pendingDeath,
} from '../hms.ts';
import { recapOf } from '../lobby.ts';
import { alignmentOf, winnerOf } from '../../social/derive.ts';
import { BASE_XP, isRated, mvpShares } from '../../social/progression.ts';
import { sphinxGlimpse, fracturedRoles, isWoken } from '../hof.ts';
import { roleTips } from '../role-tips.ts';
import { feedPage, LIVE_FEED_LIMIT, visibleMessages } from '../feed.ts';
import { controls } from './controls.ts';
import { seatStatuses } from './seats.ts';
import { nightOrder } from './host.ts';
import { onlineView } from '../online.ts';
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
 * played with, that it changes nobody's rating and, in the lobby, what is still missing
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
    casual: true,
    /** The next game, or this one, plays the Night Rite. */
    rite: !!g.rite?.config.enabled,
    startIssue: g.phase === 'lobby' ? automaticLobbyIssue(g) : null,
  };
}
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
  const avatars = resolvedAvatars(g.players);
  const me = g.players.find((p) => p.id === a.id);
  const leader = candidate(g);
  const choiceTask = nightChoiceTask(g, a.id);
  const currentTask =
    g.phase === 'night' ? tasks(g).find((t) => !t.done) : null;
  const actingPlayer = g.players.find((p) => p.id === currentTask?.player);
  return {
    code: g.code,
    rite: riteView(g, a, now),
    online: onlineView(g, a, now),
    sandbox: !!g.sandbox,
    sandboxHost,
    // An admin watching a live table (read-only).
    observer: !!a.observer,
    script: g.script ?? 'horrors',
    scriptName: SCRIPTS[g.script ?? 'horrors'],
    // Horrors of Fearville: the Gargoyle's glimpse of every role, shown until
    // the night-choice timer ends.
    glimpse: a.host ? null : sphinxGlimpse(g, me, now),
    nightIntroduction:
      !a.host && me && !me.departed && g.phase === 'night' && g.night === 1
        ? (g.nightIntroductions?.[a.id] ?? null)
        : null,
    nightChoice:
      !a.host &&
      choiceTask?.player === a.id &&
      now < nightChoiceDeadlineFor(g, choiceTask)
        ? {
            // An Amnesiac's task key would name their role.
            task: maskedTaskKey(me, choiceTask.key),
            // The kind of ability the card belongs to, for its mark: of the
            // role the player believes they hold, none when it is masked.
            kind:
              me && masksTaskKey(me)
                ? null
                : cardKind(
                    choiceTask.role,
                    choiceTask.role === 'nightmare' &&
                      !!g.hms?.nightmare?.bound,
                  ),
            deadline: g.sandbox ? null : nightChoiceDeadlineFor(g, choiceTask),
            conditional: false,
            round: choiceTask.round,
            count: choiceTask.count,
            // Fewer picks allowed (the Werewolf's "up to 3").
            min: 'min' in choiceTask ? (choiceTask.min ?? null) : null,
            text: 'text' in choiceTask ? !!choiceTask.text : false,
            guesses:
              'guesses' in choiceTask ? (choiceTask.guesses ?? null) : null,
            // How many guess rows a free guesser may add (Dreameater: 1).
            guessLimit:
              'guessLimit' in choiceTask &&
              typeof choiceTask.guessLimit === 'number'
                ? choiceTask.guessLimit
                : null,
            members:
              'members' in choiceTask
                ? (choiceTask.members ?? []).map((id) => ({
                    id,
                    name: nameOf(g, id),
                  }))
                : [],
            optional: 'optional' in choiceTask ? !!choiceTask.optional : false,
            flag: 'flag' in choiceTask ? (choiceTask.flag ?? null) : null,
            // A list to pick one value from (Hexer: the curse).
            pick: 'pick' in choiceTask ? (choiceTask.pick ?? null) : null,
            label: 'label' in choiceTask ? (choiceTask.label ?? '') : '',
            options: choiceTask.options.map((p) => ({
              ...p,
              knownRole:
                role(me?.role ?? '')?.team === 'demon' &&
                role(g.players.find((q) => q.id === p.id)?.role ?? '')?.team ===
                  'minion'
                  ? role(g.players.find((q) => q.id === p.id)!.role)?.name
                  : undefined,
            })),
            choice: g.nightChoices?.[choiceTask.key] ?? null,
            // The Storyteller now picks the Monster's feared neighbor when
            // the death resolves; kept null for older clients.
            fearOptions: null as
              | { target: string; neighbors: string[] }[]
              | null,
          }
        : null,
    nightConfirmation:
      a.host && currentTask
        ? {
            task: currentTask.key,
            playerId: actingPlayer?.id ?? '',
            playerName: actingPlayer?.name ?? '',
            impaired:
              !!actingPlayer &&
              ((!actingPlayer.alive && !isWoken(g, actingPlayer)) ||
                !healthy(actingPlayer)),
            ability: role(currentTask.role)?.description ?? '',
            statuses:
              actingPlayer && actingPlayer.id !== ST
                ? [
                    // Divine Celestials keeps its fear in the poisoned flag.
                    {
                      key: 'feared',
                      name: 'Feared',
                      active: !!actingPlayer.feared || !!actingPlayer.poisoned,
                    },
                    {
                      key: 'drunk',
                      name: 'Drunk',
                      active:
                        !!actingPlayer.drunk ||
                        actingPlayer.role === 'drunk' ||
                        actingPlayer.curse === 'drunk',
                      locked:
                        actingPlayer.role === 'drunk' ||
                        actingPlayer.curse === 'drunk',
                    },
                    {
                      key: 'protected',
                      name: 'Protected',
                      active: !!actingPlayer.protected,
                    },
                    ...(isMoon(g)
                      ? [
                          {
                            key: 'marked',
                            name: 'Marked',
                            active: !!actingPlayer.marked,
                          },
                        ]
                      : []),
                    ...(isMoon(g) && g.hms?.nightmare
                      ? [
                          {
                            key: 'haunted',
                            name: 'Haunted',
                            active: g.hms.nightmare.bound === actingPlayer.id,
                          },
                          ...(g.hms.nightmare.bound === actingPlayer.id
                            ? [
                                {
                                  key: 'redirected',
                                  name: 'Redirected',
                                  active: !!g.hms.nightmareRedirectTarget,
                                },
                              ]
                            : []),
                        ]
                      : []),
                  ]
                : [],
            choice: g.nightChoices?.[currentTask.key] ?? null,
          }
        : null,
    standardCounts: standardCounts(g.script, g.players.length),
    roleDistribution: setupCounts(g),
    customRoleDistribution: !!g.roleDistribution,
    // How many Villagers are cursed (public count; every script).
    cursedCount: cursedCount(g),
    // The Storyteller's role set (from a preset, Randomize or edited; every
    // script) and the curses to place. Storyteller only: it names roles not
    // yet on seats.
    roleSet:
      a.host && g.phase === 'lobby' && g.roleSet
        ? {
            preset: g.roleSet.preset ?? null,
            roles: [...g.roleSet.roles],
            curses: [...g.roleSet.curses],
          }
        : null,
    channel:
      !a.host &&
      g.phase === 'night' &&
      g.hms?.channel &&
      [g.hms.channel.a, g.hms.channel.b].includes(a.id)
        ? {
            with: nameOf(
              g,
              g.hms.channel.a === a.id ? g.hms.channel.b : g.hms.channel.a,
            ),
            id: g.hms.channel.id,
          }
        : null,
    storytellerAbility:
      a.host && g.hms?.stRole ? (role(g.hms.stRole)?.name ?? null) : null,
    pendingDeaths: a.host ? (g.hms?.deathQueue.length ?? 0) : 0,
    pendingBodyguard:
      a.host &&
      pendingDeath(g)?.bodyguard &&
      pendingDeath(g)!.bodyguard!.decision === undefined
        ? nameOf(g, pendingDeath(g)!.bodyguard!.player)
        : null,
    dawnAnnouncement:
      g.phase !== 'night' && g.phase !== 'lobby'
        ? (g.dawnAnnouncement ?? null)
        : null,
    declaredDeath: declaredDeath(g),
    hostName: g.hostName,
    host: a.host,
    me: a.id,
    phase: g.phase,
    phaseLabel: phaseName[g.phase],
    day: g.day,
    night: g.night,
    version,
    serverNow: now,
    // In automatic play a seat's clock is its own: another seat's renewed
    // window would show who the night is waiting for.
    nightChoiceDeadline:
      g.phase !== 'night' || g.sandbox
        ? null
        : !g.director
          ? nightChoiceWindowDeadline(g)
          : choiceTask
            ? nightChoiceDeadlineFor(g, choiceTask)
            : (g.nightChoiceDeadline ?? 0),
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
    ranked: !!g.ranked,
    ratingPreview:
      !a.host && g.progression?.ranked
        ? (() => {
            const seat = g.progression.seats.find((p) => p.player === a.id);
            return seat && isRated(seat)
              ? { rating: seat.rating, win: seat.win, loss: seat.loss }
              : null;
          })()
        : null,
    notebook: !a.host ? (g.notebooks?.[a.id] ?? null) : null,
    execution: g.execution,
    recaps: (g.phase === 'ended'
      ? [...(g.recaps ?? []), recapOf(g, now)]
      : (g.recaps ?? [])
    ).map(
      ({
        votes,
        progression: _privateProgression,
        travelerWins,
        storyNotes,
        ...recap
      }) => ({
        ...recap,
        // How a game's story turned is for the people who played it.
        ...(storyNotes &&
          recap.players.some((p) => p.id === a.id) && { storyNotes }),
        ...(compactRecaps
          ? {
              messages: [],
              decisions: [],
              detailsDeferred: true,
              detailsRevision: `${recap.messages?.length ?? 0}:${recap.decisions.length}:${recap.players.map((p) => p.name).join('|')}`,
            }
          : {}),
        myReward:
          !g.sandbox &&
          _privateProgression &&
          (a.host || recap.players.some((p) => p.id === a.id))
            ? (() => {
                const team = alignmentOf(
                  recap.players.find((p) => p.id === a.id)?.team,
                );
                // Travelers win or lose by their own goal.
                const won =
                  team === 'neutral'
                    ? !!travelerWins?.includes(a.id)
                    : team === winnerOf(recap.winner);
                const seat = _privateProgression.seats.find(
                  (p) => p.player === a.id,
                );
                const base = BASE_XP * (a.host ? 3 : won ? 1.5 : 1);
                const bonus = a.host
                  ? 0
                  : (mvpShares(
                      recap.players.map((p) => p.id),
                      votes,
                    )[a.id]?.xp ?? 0);
                return {
                  baseXp: base,
                  mvpXp: bonus,
                  xp: base + bonus,
                  eloDelta:
                    !a.host &&
                    _privateProgression.ranked &&
                    seat &&
                    isRated(seat)
                      ? won
                        ? seat.win
                        : seat.loss
                      : null,
                  saved: a.host
                    ? !!_privateProgression.hostAccount
                    : !!seat?.account,
                };
              })()
            : null,
        myVotes: votes?.[a.host ? 'host' : a.id] ?? [],
        mvpCounts: Object.values(votes ?? {})
          .flat()
          .reduce<Record<string, number>>((counts, id) => {
            counts[id] = (counts[id] ?? 0) + 1;
            return counts;
          }, {}),
      }),
    ),
    players: g.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        avatar: avatars.get(p.id),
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
            }
          : {}),
        nominated: g.nominees.includes(p.id),
        hasNominated: g.nominators.includes(p.id),
      })),
    character:
      !a.host && g.phase !== 'lobby' && me ? characterView(g, me) : null,
    tasks: a.host && g.phase === 'night' ? nightOrder(g) : [],
    issues: a.host && g.phase === 'lobby' ? setupIssues(g) : [],
    // The same requirements, each with the setup step that fixes it, so the
    // Storyteller's Setup tab can mark its steps. Storyteller only.
    setupChecks: a.host && g.phase === 'lobby' ? setupChecks(g) : [],
    // Win conditions mean nothing before the deal.
    hints: a.host && g.phase !== 'lobby' ? winHints(g) : [],
    active: g.active
      ? {
          id: g.active.id,
          by: g.active.by,
          target: g.active.target,
          // The tally's own threshold, so it follows deaths during the vote.
          threshold: voteThreshold(g),
          myVote: g.active.votes[a.id] ?? null,
          myVoteSubmitted: Object.hasOwn(g.active.votes, a.id),
          votes: g.active.votes,
          eligible: eligibleVoters(g).map((p) => p.id),
        }
      : null,
    ballots: g.ballots.map((b) => ({
      id: b.id,
      by: b.by,
      target: b.target,
      count: b.count,
      threshold: b.threshold,
      votes: b.votes,
      correctable:
        a.host &&
        !g.active &&
        ['nomination', 'dayReview'].includes(g.phase) &&
        b.id === g.ballots.at(-1)?.id &&
        !!b.voterState,
      eligible:
        b.voterState
          ?.filter(
            (p) => p.id !== b.target && !p.departed && (p.alive || p.ghost),
          )
          .map((p) => p.id) ?? [],
      ...(a.host ? { invalid: b.invalid } : {}),
    })),
    leader: { ...leader, name: leader.target ? nameOf(g, leader.target) : '' },
    messages: visibleMessages(g, a).slice(-LIVE_FEED_LIMIT),
    log: g.log.filter((l) => a.host || l.public).slice(-LIVE_FEED_LIMIT),
    feeds: {
      messages: feedPage(g, a, 'messages').before,
      log: feedPage(g, a, 'log').before,
      history: a.host ? feedPage(g, a, 'history').before : null,
    },
    controls: controls(g, a),
  };
}
// The night choice key a player posts back. Task keys start with the role
// id, so an Amnesiac, Fractured player or Lost Soul gets an opaque key
// instead (see the nightChoice command).
export const AMNESIAC_TASK = MASKED_TASK;
function maskedTaskKey(me: Player | undefined, key: string) {
  return me ? shownTaskKey(me, key) : key;
}
// A Vigilante's kill by day once it is public, for the death announcement
// every seat plays: the acting player and the target, as the public
// declaration and death name them, and the role only where the declaration
// named it (never for an Amnesiac). Shown until the day ends.
function declaredDeath(g: Game) {
  const k = g.hms?.declaredKill;
  if (!k?.died || k.day !== g.day) return null;
  if (['night', 'lobby', 'ended'].includes(g.phase)) return null;
  if (g.players.find((p) => p.id === k.target)?.publicAlive !== false)
    return null;
  return {
    id: k.id,
    player: k.player,
    by: nameOf(g, k.player),
    role: k.named ? (role('vigilante')?.name ?? null) : null,
    target: k.target,
  };
}
// The viewer's own character card. Hidden curses (Drunk, Sinful) never
// appear; shown curses add their text and tips. An Amnesiac never sees their
// role's name or tips, and a Fractured player sees both roles in name order.
function characterView(g: Game, me: Player) {
  const perceived = me.shown || me.role;
  const side = alignment({ ...me, role: perceived });
  const curse = curseDef(me.curse);
  const shownCurse =
    curse && !curse.hidden
      ? { id: curse.id, name: curse.name, description: curse.description }
      : null;
  const curseTips = shownCurse ? roleTips('horrors', shownCurse.id) : [];
  if (shownCurse?.id === 'amnesiac')
    return {
      id: '',
      name: 'Unknown role',
      description: shownCurse.description,
      alignment: side,
      tips: curseTips,
      curse: shownCurse,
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
    roles: null as { id: string; name: string; description: string }[] | null,
  };
}
export type GameView = ReturnType<typeof view> & {
  blockedChatSenders?: string[];
};
