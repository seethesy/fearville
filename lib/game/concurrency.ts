import type { Actor, Command, Game } from './types.ts';
import { controls } from './view.ts';

// These commands either express an explicit correction or identify the exact
// task, death, or ballot they act on. The engine checks the current game state.
const safeHostActions = new Set([
  'pause',
  'resume',
  'extend',
  'assignRole',
  // Names one preset, checked against the current table size.
  'choosePreset',
  // Carries the whole role set, so the last one sent is the one kept.
  'setRoleSet',
  // Names the player and the seat they end in; the others keep their order.
  'moveSeat',
  // The Storyteller's own picture.
  'setAvatar',
  // Names one message, and only ever moves forward.
  'readMessages',
  'setPlayerStatus',
  'setRanked',
  'correctVote',
  // Each names the nomination it was pressed for.
  'withdrawNomination',
  'clearVote',
  'fillVotes',
  'night',
  'nightSkip',
  'nightDefer',
  'resolveDeath',
  'announceDawn',
]);
// These commands are decided from the whole table as the Storyteller saw
// it: who is seated, what is set up, how the game stands. The lobby is one
// phase from the first seat to the deal, so a phase alone cannot show that
// the table is still the one they decided on. They need a revision no older
// than the last change to what they are decided on (`decidedOn`).
const revisionHostActions = new Set([
  'configure',
  'start',
  'setScript',
  'setRoleDistribution',
  'randomAssign',
  'shuffleRoles',
  'end',
  'overridePhase',
]);
// The organizer's start at a table the server runs is decided the same
// way, on who is seated, and is held to the same revision rule.
const revisionPlayerActions = new Set(['startAutomatic']);
const playerActions = new Set([
  'claimSeat',
  'leaveSeat',
  'setAvatar',
  'saveNotebook',
  'chat',
  'readMessages',
  'nightChoice',
  'reopenChoice',
  'nominate',
  'vote',
  'mvpVote',
  'returnLobby',
  // Names the answer it leaves: asked or not asked, whoever is seated.
  'automaticListening',
  // Names the choice it leaves; only a table's organizer has it.
  'setRanked',
  'bodyguardAccept',
  'bodyguardDecline',
  'vigilanteDeclare',
  'researcherDeclare',
  'hagDeclare',
  'astrophage',
  'amaterasu',
  'reap',
  'wukongGuess',
  'redTulip',
  'fateweaverPref',
  'magistrateDeclare',
  'polestar',
  'dyingStar',
]);

export function canApplyLatest(actor: Actor, command: Command): boolean {
  if (!actor.host) return playerActions.has(command.action);
  if (command.action === 'undo' || command.action === 'rewind')
    return typeof command.history === 'string' && command.history.length > 0;
  // A control that runs the game belongs to a phase, not a global table
  // revision. Chat, notes, puzzle moves and other players' choices cannot
  // invalidate that control.
  if (
    command.action !== 'edit' &&
    !revisionHostActions.has(command.action) &&
    typeof command.phaseToken === 'string' &&
    command.phaseToken.length > 0
  )
    return true;
  if (!safeHostActions.has(command.action)) return false;
  switch (command.action) {
    case 'pause':
    case 'resume':
    case 'extend':
      return (
        typeof command.phaseToken === 'string' && command.phaseToken.length > 0
      );
    case 'night':
    case 'nightSkip':
    case 'nightDefer':
      return (
        typeof command.task === 'string' &&
        command.task.length > 0 &&
        Number.isInteger(command.night)
      );
    case 'announceDawn':
      return Array.isArray(command.deaths) && Number.isInteger(command.night);
    case 'setPlayerStatus':
      return Number.isInteger(command.night);
    case 'resolveDeath':
      return typeof command.death === 'string' && command.death.length > 0;
    case 'correctVote':
    case 'withdrawNomination':
    case 'clearVote':
    case 'fillVotes':
      return typeof command.ballot === 'string' && command.ballot.length > 0;
    default:
      return true;
  }
}

/**
 * What a setup or lifecycle command is decided on, as one comparable string:
 * the whole table but what moves without changing that decision. Chat and who
 * read it, the log and history, notes, recaps, MVP votes, puzzle and Online
 * Play state, a running countdown and anyone's avatar or death effect are left
 * out.
 * Two tables with the same string are the same table to the Storyteller
 * setting one up, starting it, ending it or moving its phase.
 */
export function decidedOn(g: Game): string {
  const table: Partial<Game> = { ...g };
  for (const key of [
    'messages',
    'messageReads',
    'log',
    'history',
    'notebooks',
    'recaps',
    'mvpVotes',
    'rite',
    'online',
    'squareKept',
    'deadline',
    'remaining',
    'nominationRemaining',
    'nightChoiceDeadline',
    'nightChoicePausedAt',
    'nightChoiceDeadlines',
    'hostAvatar',
    'hostBackdrop',
  ] as const)
    delete table[key];
  return JSON.stringify({
    ...table,
    players: g.players.map((p) => ({
      ...p,
      notes: undefined,
      avatar: undefined,
      backdrop: undefined,
      deathEffect: undefined,
    })),
  });
}

/**
 * A setup or lifecycle command from an older revision still applies when
 * nothing it is decided on has changed since: `revised` is the revision of
 * the last such change, `version` the table's current one.
 */
export function sawTableAsItStands(
  actor: Actor,
  command: Command,
  revised: number,
  version: number,
): boolean {
  const seen = command.version;
  return (
    (actor.host ? revisionHostActions : revisionPlayerActions).has(
      command.action,
    ) &&
    typeof seen === 'number' &&
    Number.isInteger(seen) &&
    seen >= revised &&
    seen <= version
  );
}

// A stale edit is safe when this seat's editable fields have not changed.
// Player choices or timer updates elsewhere need not discard the form.
export function canApplyUnchangedEdit(
  g: Game,
  actor: Actor,
  command: Command,
): boolean {
  if (
    !actor.host ||
    command.action !== 'edit' ||
    !command.base ||
    typeof command.base !== 'object' ||
    Array.isArray(command.base)
  )
    return false;
  const fields = controls(g, actor).find(
    (control) =>
      control.action === 'edit' && control.fields[0]?.value === command.player,
  )?.fields;
  if (!fields) return false;
  const base = command.base as Record<string, unknown>;
  return (
    Object.keys(base).length === fields.length &&
    fields.every(
      (field) =>
        Object.hasOwn(base, field.key) &&
        base[field.key] === (field.value ?? ''),
    )
  );
}
