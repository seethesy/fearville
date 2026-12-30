// What a viewer is shown of the night: the player's own cards, and the
// Storyteller's step and queued deaths. Each group carries its own guards.
import { masksTaskKey, shownTaskKey } from '../engine/shared.ts';
import { cardKind } from '../ability-kinds.ts';
import { role, type Game, type Actor, type Player } from '../types.ts';
import { tasks, nameOf, type nightChoiceTask } from '../engine.ts';
import { ST, nightChoiceDeadlineFor, pendingDeath } from '../hms.ts';
import { rulesFor } from '../engine/script.ts';
import { dawnPlan } from '../engine/announce.ts';
import { NO_CHOICES } from '../dawn-plan.ts';
import { nightAnswer } from '../rules/night-answer.ts';
import { isAmnesiac } from '../rules/identity.ts';
import { finalChoice } from '../rules/curses.ts';
import { mayPass, mayPickFewer, works } from '../rules/shared.ts';
/** The night choice open for a viewer (`nightChoiceTask`). */
export type ChoiceTask = ReturnType<typeof nightChoiceTask>;
/** The night's cards: a player's own, or the Storyteller's current step. */
export function nightFields(
  g: Game,
  a: Actor,
  me: Player | undefined,
  choiceTask: ChoiceTask,
  now: number,
) {
  return {
    // Horrors of Fearville: the Nightstalker's glimpse of every role, shown until
    // the night-choice timer ends.
    glimpse: a.host ? null : (rulesFor(g).glimpse?.(g, me, now) ?? null),
    nightIntroduction:
      !a.host && me && !me.departed && g.phase === 'night' && g.night === 1
        ? (g.nightIntroductions?.[a.id] ?? null)
        : null,
    nightChoice: ownNightChoice(g, a, me, choiceTask, now),
    nightConfirmation: nightConfirmation(g, a),
    // Why the night asks nothing of this player, or what the Storyteller is
    // told about it.
    nightNote:
      (a.host || me) && !me?.departed
        ? rulesFor(g).nightNote?.(g, a.host ? null : me!) || null
        : null,
    // Whether this player chooses only once everybody else has.
    choosesLast: !a.host && !!me && !!rulesFor(g).lastChoice?.waits(g, me),
    dawnPlan: a.host ? openingDawn(g, now) : null,
  };
}
// The dawn as it stands before the Storyteller changes anything. Storyteller
// only. A night the plan cannot work out is resolved one death at a time.
function openingDawn(g: Game, now: number) {
  try {
    return dawnPlan(g, NO_CHOICES, now);
  } catch {
    return null;
  }
}
// The viewer's own open night choice, until its time runs out.
function ownNightChoice(
  g: Game,
  a: Actor,
  me: Player | undefined,
  choiceTask: ChoiceTask,
  now: number,
) {
  if (
    a.host ||
    choiceTask?.player !== a.id ||
    now >= nightChoiceDeadlineFor(g, choiceTask)
  )
    return null;
  return {
    // An Amnesiac's task key would name their role.
    task: maskedTaskKey(me, choiceTask.key),
    // The kind of ability the card belongs to, for its mark: of the
    // role the player believes they hold, none when it is masked.
    kind:
      me && masksTaskKey(me)
        ? null
        : cardKind(
            choiceTask.role,
            choiceTask.role === 'nightmare' && !!g.hms?.nightmare?.bound,
          ),
    // None in a sandbox, or while the Storyteller has the choices paused.
    deadline:
      nightChoiceDeadlineFor(g, choiceTask) === Number.MAX_SAFE_INTEGER
        ? null
        : nightChoiceDeadlineFor(g, choiceTask),
    conditional: false,
    round: choiceTask.round,
    count: choiceTask.count,
    // Fewer picks allowed (the Werewolf's "up to 3").
    min: 'min' in choiceTask ? (choiceTask.min ?? null) : null,
    text: 'text' in choiceTask ? !!choiceTask.text : false,
    guesses: 'guesses' in choiceTask ? (choiceTask.guesses ?? null) : null,
    // Kept for open pages that still read it: no choice limits its guesses
    // on the player's own form.
    guessLimit: null as number | null,
    // For roles named alone: how many, and out of which.
    ...(choiceTask.guessRoles && { guessRoles: choiceTask.guessRoles }),
    members:
      'members' in choiceTask
        ? (choiceTask.members ?? []).map((id) => ({
            id,
            name: nameOf(g, id),
          }))
        : [],
    optional: 'optional' in choiceTask ? !!choiceTask.optional : false,
    flag: 'flag' in choiceTask ? (choiceTask.flag ?? null) : null,
    // A list to pick one value from (Voodoo Doctor: the curse).
    pick: 'pick' in choiceTask ? (choiceTask.pick ?? null) : null,
    // An ability this choice spends for the rest of the game. An Amnesiac is
    // never told that theirs is one.
    ...(choiceTask.once && knowsAbility(me) && { once: choiceTask.once }),
    // Players to name beside the visit, without visiting them.
    ...(choiceTask.also && { also: choiceTask.also }),
    // The one reason shown for everybody who can't be chosen, where the player
    // must not learn which reason it is.
    ...(choiceTask.barred && { barred: choiceTask.barred }),
    // Vayu's visitors tonight, and where each may be sent instead. Only their
    // names: neither a role nor what they are doing.
    ...(choiceTask.visitors && {
      visitors: choiceTask.visitors.map((v) => ({
        ...v,
        name: nameOf(g, v.id),
      })),
    }),
    // The abilities Wukong may use tonight, each with what it asks for.
    ...(choiceTask.uses && {
      uses: choiceTask.uses.map(({ role: r, label, once, asks }) => ({
        role: r,
        name: role(r)?.name ?? r,
        label,
        ...(once && { once }),
        asks: asks && {
          count: asks.count,
          min: asks.min ?? null,
          guesses: asks.guesses,
          ...(asks.guessRoles && { guessRoles: asks.guessRoles }),
          ...(asks.also && { also: asks.also }),
          options: asks.options,
        },
      })),
    }),
    label: 'label' in choiceTask ? (choiceTask.label ?? '') : '',
    options: choiceTask.options.map((p) => ({
      ...p,
      knownRole: knownHaunt(g, me, p.id),
    })),
    choice: g.nightChoices?.[choiceTask.key] ?? null,
    // Sent once and never changed: the Medium's.
    final: finalChoice(choiceTask.role),
    // The Storyteller now picks the Monster's feared neighbor when
    // the death resolves; kept null for older clients.
    fearOptions: null as { target: string; neighbors: string[] }[] | null,
  };
}
// Whether a player knows which ability they use tonight: not an Amnesiac, nor
// a Lost Soul (retired).
const knowsAbility = (me: Player | undefined) =>
  !!me && !isAmnesiac(me) && me.role !== 'lostsoul';
// The Horror knows its Haunts, so its options name theirs. Nobody else's do.
function knownHaunt(g: Game, me: Player | undefined, id: string) {
  const target = role(g.players.find((q) => q.id === id)?.role ?? '');
  return role(me?.role ?? '')?.team === 'demon' && target?.team === 'minion'
    ? target.name
    : undefined;
}
// The night step the Storyteller confirms next. Storyteller only.
function nightConfirmation(g: Game, a: Actor) {
  if (!a.host || g.phase !== 'night') return null;
  const currentTask = tasks(g).find((t) => !t.done);
  if (!currentTask) return null;
  const actingPlayer = g.players.find((p) => p.id === currentTask.player);
  return {
    task: currentTask.key,
    playerId: actingPlayer?.id ?? '',
    playerName: actingPlayer?.name ?? '',
    impaired:
      !!actingPlayer &&
      ((!actingPlayer.alive && !rulesFor(g).woken?.(g, actingPlayer)) ||
        !works(g, currentTask, actingPlayer)),
    ability: role(currentTask.role)?.description ?? '',
    statuses:
      actingPlayer && actingPlayer.id !== ST
        ? statusToggles(g, actingPlayer)
        : [],
    choice: g.nightChoices?.[currentTask.key] ?? null,
    // What this task tells its player: the true answer for every pick, and
    // what may be said instead.
    answer: nightAnswer(g, currentTask),
    // Nobody need be chosen: the player keeps the ability.
    mayPass: mayPass(g, currentTask.role, actingPlayer),
    // One player is enough where the ability may choose several.
    mayPickFewer: mayPickFewer(currentTask.role),
  };
}
// The acting player's states the Storyteller can switch before confirming.
function statusToggles(g: Game, p: Player) {
  return [
    // Divine Celestials keeps its fear in the poisoned flag.
    {
      key: 'feared',
      name: 'Feared',
      active: !!p.feared || !!p.poisoned,
    },
    {
      key: 'drunk',
      name: 'Drunk',
      active: !!p.drunk || p.role === 'drunk' || p.curse === 'drunk',
      locked: p.role === 'drunk' || p.curse === 'drunk',
    },
    {
      key: 'protected',
      name: 'Protected',
      active: !!p.protected,
    },
    ...(rulesFor(g).deathMarks
      ? [
          {
            key: 'marked',
            name: 'Marked',
            active: !!p.marked,
          },
        ]
      : []),
    ...(rulesFor(g).deathMarks && g.hms?.nightmare
      ? [
          {
            key: 'haunted',
            name: 'Haunted',
            active: g.hms.nightmare.bound === p.id,
          },
          ...(g.hms.nightmare.bound === p.id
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
  ];
}
/**
 * What the night leaves behind: a Medium's channel for the two players in it,
 * the Storyteller's queued deaths, and the deaths everyone is told of.
 */
export function aftermathFields(g: Game, a: Actor) {
  return {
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
    ownDeclaration: ownDeclaration(g, a),
  };
}
// What this player declared to the whole table today, for their own day page.
function ownDeclaration(g: Game, a: Actor) {
  const made = a.host ? undefined : g.hms?.declared?.[a.id];
  if (!made || made.day !== g.day || g.phase === 'night') return null;
  return {
    what: made.what,
    target: made.target ? nameOf(g, made.target) : null,
  };
}
// The night choice key a player posts back. Task keys start with the role
// id, so an Amnesiac, Fractured player or Lost Soul gets an opaque key
// instead (see the nightChoice command).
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
