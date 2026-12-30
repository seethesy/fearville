import { UserError } from '../../http/response.ts';
import {
  role,
  uuid,
  type Game,
  type Actor,
  type Command,
  type Player,
} from '../types.ts';
import { nightChoicesReady, openLastChoice } from '../rules/choices.ts';
import { hmsAction } from '../rules/actions.ts';
import { claimCommand, recordClaim } from '../rules/claims.ts';
import { recapOfDeath } from '../rules/death.ts';
import { pendingDeath } from '../rules/night.ts';
import { riteAction } from '../../rite/engine.ts';
import { requireThat, guessLine, nameOf, clean, usedLine } from './shared.ts';
import { missingForNight } from '../rules/nightfall.ts';
import { rulesFor } from './script.ts';
import { NIGHT_SKIPPED } from '../dawn-news.ts';
import { INTRODUCTIONS } from '../rules/waking.ts';
import { snapshot, setPhase, beginNight, tasks } from './lifecycle.ts';
import { executeSeatCommand } from './seats.ts';
import {
  CANCEL_STALE,
  CANCEL_UNCONFIRMED,
  cancelRound,
  ROUND_CANCELLED,
} from '../lobby.ts';
import { setupCommand } from './setup.ts';
import { statusCommand } from './status.ts';
import { phaseCommand } from './phases.ts';
import { voteCommand } from './ballots.ts';
import { announceDawn, stepCommand } from './announce.ts';
import { nominationCommand, stillWaiting } from './nominations.ts';
import {
  isOnlineAction,
  offerListening,
  onlineCommand,
  settleOnline,
} from '../online.ts';
import {
  NO_STORYTELLER,
  ORGANIZER_ACTIONS,
  ORGANIZER_ONLY,
  organizes,
} from '../storyteller/table.ts';
import { setAutomaticRite } from '../storyteller/rite.ts';
import { chooseRated } from '../rated.ts';
import { decisionName } from './decision-names.ts';
// At a table the server runs nobody holds the Storyteller's tools, before
// a game, during one or after it. A player keeps their own actions; the
// organizer, who is one of the players, adds the short list in
// `ORGANIZER_ACTIONS`; a Storyteller's credential and a Storyteller
// override are refused whoever sends them. The server's own steps never
// come through here.
function requireAutomaticPlay(g: Game, actor: Actor, c: Command) {
  if (!g.automatic && !g.director) return;
  requireThat(c.override === undefined && !actor.host, NO_STORYTELLER);
  requireThat(
    !ORGANIZER_ACTIONS.includes(c.action) || organizes(g, actor),
    ORGANIZER_ONLY,
  );
}
export function executeCommand(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string {
  requireThat(
    actor.host || g.players.some((p) => p.id === actor.id && !p.departed),
    'This seat is no longer available.',
  );
  requireAutomaticPlay(g, actor, c);
  // The organizer turns the Night Rite on or off for the next game. Only
  // the server's own Rite exists at such a table, and no seat is placed:
  // the vigils are drawn when the game starts.
  if (c.action === 'automaticRite') {
    requireThat(g.automatic, NO_STORYTELLER);
    return setAutomaticRite(g, c.enabled === true);
  }
  // The organizer offers having public claims read in the next game. The
  // table object checks the switch and the organizer's account first.
  if (c.action === 'automaticListening') {
    requireThat(g.automatic, NO_STORYTELLER);
    return offerListening(g, c.enabled === true);
  }
  // The organizer decides whether the next game is rated.
  if (g.automatic && c.action === 'setRanked')
    return chooseRated(g, organizes(g, actor), c);
  // The organizer asks the server to try again after it stopped itself.
  // The command carries nothing: the server starts over from the game as
  // it was last committed and checks everything again.
  if (c.action === 'directorRetry') {
    requireThat(
      g.director?.pause?.reason === 'integrity',
      'There is nothing to try again.',
    );
    delete g.director.pause;
    g.director.retried = true;
    return 'Trying again.';
  }
  // The organizer gives up a round that cannot go on. The command names
  // the stop it was offered for: once that stop has changed in any way (a
  // choice arrived, a seat asked for more time, the server went on) the
  // request is stale and does nothing.
  if (c.action === 'cancelRound') {
    const pause = g.director?.pause;
    requireThat(
      pause?.lapsed && typeof c.pause === 'string' && c.pause === pause.id,
      CANCEL_STALE,
    );
    requireThat(c.confirm === true, CANCEL_UNCONFIRMED);
    cancelRound(g, now);
    return ROUND_CANCELLED;
  }
  const online = onlineCommand(g, actor, c, now);
  if (online !== undefined) return online;
  if (
    actor.host &&
    typeof c.phaseToken === 'string' &&
    // A withdrawal names its nomination, whose vote may just have opened.
    ![
      'edit',
      'undo',
      'rewind',
      'chat',
      'readMessages',
      'withdrawNomination',
    ].includes(c.action)
  )
    requireThat(
      c.phaseToken === `${g.day}:${g.night}:${g.phase}`,
      'The phase changed. Choose an action for the current phase.',
    );
  if (c.action === 'configureRite' || c.action.startsWith('rite')) {
    if (
      ['configureRite', 'riteForce', 'riteRedeal', 'ritePassTurn'].includes(
        c.action,
      ) &&
      actor.host
    )
      snapshot(g, decisionName(g, actor, c), now);
    return riteAction(g, actor, c, now)!;
  }
  const hostActions = [
    'addDummy',
    'removeDummy',
    'setScript',
    'setRoleDistribution',
    'resetRoleDistribution',
    'correctVote',
    'moveSeat',
    'assignRole',
    'setPlayerStatus',
    'randomAssign',
    'choosePreset',
    'setRoleSet',
    'shuffleRoles',
    'configure',
    'saveSetup',
    'edit',
    'start',
    'pause',
    'resume',
    'extend',
    'advance',
    'dawn',
    'announceDawn',
    'night',
    'nightSkip',
    'nightDefer',
    'finishDay',
    'noExecution',
    'undo',
    'rewind',
    'end',
    'overridePhase',
    'revoke',
    'resolveDeath',
    'newTarget',
    'tulipHolder',
    'newLover',
    'isisRevives',
    'approveQuestions',
    'soberFools',
    'execute',
    'withdrawNomination',
    'clearVote',
    'fillVotes',
  ];
  if (hostActions.includes(c.action))
    requireThat(actor.host, 'Only the Storyteller can do that.');
  const seatResult = executeSeatCommand(g, actor, c, now);
  if (seatResult !== undefined) return seatResult;
  if (!['vote', 'clearVote', 'chat'].includes(c.action))
    snapshot(g, decisionName(g, actor, c), now);
  if (
    g.phase === 'night' &&
    ['night', 'nightSkip', 'dawn', 'announceDawn'].includes(c.action) &&
    // Evil meets before anybody chooses.
    !(c.action === 'night' && INTRODUCTIONS.includes(String(c.task)))
  ) {
    openLastChoice(g, now);
    requireThat(
      nightChoicesReady(g, now),
      'Wait for the night choice timer to finish.',
    );
  }

  // One undo takes the declaration, its ruling and what followed back.
  if (c.action === 'recordClaim')
    return recordClaim(g, actor, c, now, (by, step, run) =>
      executeLogged(g, by, step, now, run),
    );
  // One undo takes the whole dawn back; its steps are decisions of their own.
  if (c.action === 'announceDawn')
    return announceDawn(g, c, now, (step) =>
      executeLogged(g, actor, step, now, () => stepCommand(g, step, now)),
    );
  const result = hmsAction(g, actor, c, now);
  if (result === 'END_DAY') {
    if (g.phase === 'discovery') rulesFor(g).endDiscovery?.(g, now);
    // The night waits for what the Storyteller still has to pick. The
    // day is over all the same: nothing is left to rule on in its review.
    if (pendingDeath(g) || missingForNight(g)) {
      setPhase(g, 'dayReview', now);
      if (!g.execution) g.noExecution = { day: g.day };
      return 'The day ends early. Settle what tonight needs to begin the night.';
    }
    beginNight(g, now);
    return `The day ends early. ${g.phase === 'night' ? 'Night begins.' : NIGHT_SKIPPED}`;
  }
  if (result !== null) return result;
  const setupCommandResult = setupCommand(g, actor, c, now);
  if (setupCommandResult !== undefined) return setupCommandResult;
  const statusCommandResult = statusCommand(g, actor, c, now);
  if (statusCommandResult !== undefined) return statusCommandResult;
  const phaseCommandResult = phaseCommand(g, actor, c, now);
  if (phaseCommandResult !== undefined) return phaseCommandResult;
  const voteCommandResult = voteCommand(g, actor, c, now);
  if (voteCommandResult !== undefined) return voteCommandResult;
  const nominationResult = nominationCommand(g, c, now);
  if (nominationResult !== undefined) return nominationResult;
  throw new UserError('Unknown action.');
}
export function execute(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
): string {
  const summary = executeLogged(g, actor, claimCommand(g, c), now);
  // Whatever the command changed (a phase, a seat, a restored snapshot),
  // nobody keeps a conversation the new state does not allow.
  settleOnline(g, now);
  return summary;
}
/** Every player a command names, whichever field they stand in. */
function playersNamed(g: Game, c: Command): string[] {
  const guesses = (Array.isArray(c.guesses) ? c.guesses : []).map(
    (guess) => guess?.player,
  );
  const fields = [
    'player',
    'by',
    'target',
    'target2',
    'target3',
    'redirect',
    'successor',
  ].map((key) => c[key]);
  const numbered = Object.entries(c).map(([key, value]) =>
    /^g\d+player$/.test(key)
      ? value
      : key.startsWith('also_') && value === true
        ? key.slice('also_'.length)
        : '',
  );
  return [
    ...fields,
    ...guesses,
    ...(Array.isArray(c.also) ? c.also : []),
    ...numbered,
  ].filter((id): id is string => g.players.some((p) => p.id === id));
}
/** What a command changed about the players, in words. Adds each of them to the
 * players it involved. */
function playerChanges(
  g: Game,
  before: readonly Player[],
  involved: Set<string>,
) {
  const changes: string[] = [];
  for (const p of g.players) {
    const old = before.find((q) => q.id === p.id);
    if (!old) continue;
    for (const [key, on, off] of [
      ['alive', 'revived', 'died'],
      ['poisoned', 'feared', 'no longer feared'],
      ['protected', 'protected', 'protection ended'],
      ['drunk', 'drunk', 'sober'],
      ['marked', 'marked for death', 'death mark removed'],
    ] as const) {
      if (!!old[key] !== !!p[key]) {
        involved.add(p.id);
        changes.push(`${p.name}: ${p[key] ? on : off}.`);
      }
    }
    if (old.role !== p.role) {
      involved.add(p.id);
      changes.push(`${p.name} became ${role(p.role)?.name ?? p.role}.`);
    }
  }
  return changes;
}
// Capture the session's complete activity independently of daily ballot resets.
function executeLogged(
  g: Game,
  actor: Actor,
  c: Command,
  now: number,
  run = () => executeCommand(g, actor, c, now),
): string {
  const before = g.players.map((p) => ({ ...p }));
  const logIds = new Set(g.log.map((l) => l.id));
  const task =
    c.action === 'night' ? tasks(g).find((t) => t.key === c.task) : null;
  const ballot = g.active;
  const filled =
    c.action === 'fillVotes' ? stillWaiting(g).map((p) => p.id) : [];
  const day = g.day,
    night = g.night;
  // A corrected winner rewrites the ending the recap already tells.
  const correcting = c.action === 'end' && g.phase === 'ended';
  const death = c.action === 'resolveDeath' ? pendingDeath(g) : null;
  const summary = run();
  if ((c.action === 'undo' || c.action === 'rewind') && g.rite)
    g.rite.epoch = uuid();
  if (
    [
      'chat',
      // Who read what is between the two of them, never in a recap.
      'readMessages',
      'returnLobby',
      'mvpVote',
      'saveNotebook',
      'setAvatar',
      'claimSeat',
      'leaveSeat',
      'undo',
      'rewind',
      // Their steps are recorded one by one.
      'announceDawn',
      'recordClaim',
      // Asking for more time, or for another try, is not a game decision.
      'reopenChoice',
      'directorRetry',
      'cancelRound',
    ].includes(c.action) ||
    // Who met whom is not a game decision and never reaches a recap.
    isOnlineAction(c.action) ||
    correcting ||
    g.phase === 'lobby'
  )
    return summary;
  const involved = new Set<string>(actor.host ? [] : [actor.id]);
  if (task?.player) involved.add(task.player);
  for (const id of playersNamed(g, c)) involved.add(id);
  const changes = playerChanges(g, before, involved);
  let text = summary;
  if (c.action === 'nightChoice') {
    const choice = g.nightChoices?.[clean(c.task)];
    if (choice?.text) text += `\nQuestion: ${choice.text}`;
    if (choice?.guesses?.length)
      text += `\nGuesses: ${choice.guesses.map((guess) => guessLine(g, guess)).join('; ')}.`;
    if (choice?.use)
      text += `\n${nameOf(g, actor.id)} ${usedLine(g, choice.use)}.`;
  }
  if (
    ballot &&
    ['withdrawNomination', 'clearVote', 'fillVotes'].includes(c.action)
  ) {
    involved.add(ballot.target);
    if (c.action === 'withdrawNomination') involved.add(ballot.by);
    for (const id of filled) involved.add(id);
  }
  if (c.action === 'noExecution' && g.noExecution?.spared)
    involved.add(g.noExecution.spared);
  if (c.action === 'vote' || c.action === 'correctVote') {
    const voter = actor.host ? clean(c.player) : actor.id;
    involved.add(voter);
    const target = ballot?.target ?? g.ballots.at(-1)?.target;
    if (target) involved.add(target);
    text = `${nameOf(g, voter)} voted ${c.yes === true ? 'yes' : c.yes === false ? 'no' : 'abstain'} on ${nameOf(g, target ?? '')}.`;
  }
  const targets = [...involved].filter(
    (id) => id !== actor.id && id !== task?.player,
  );
  if (['night', 'nightChoice'].includes(c.action) && targets.length)
    text = `${task?.name ?? nameOf(g, actor.id)} — selected ${targets.map((id) => nameOf(g, id)).join(', ')}. ${text}`;
  const lines = g.log.filter((l) => !logIds.has(l.id));
  const told = recapOfDeath(death, lines);
  if (told) text = told.join('\n');
  const logs = told ?? lines.map((l) => l.text);
  const entry = [text, ...changes, ...logs.filter((l) => !text.includes(l))]
    .filter(Boolean)
    .join('\n');
  // The recap has no line for a step that is the Storyteller's alone.
  if (!entry) return summary;
  (g.decisions ??= []).push({
    id: uuid(),
    at: now,
    actor: actor.host ? g.hostName : nameOf(g, actor.id),
    text: entry,
    playerIds: [...involved],
    day,
    night,
  });
  return summary;
}
