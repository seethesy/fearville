import { phaseName, type Actor, type Command, type Game } from '../types.ts';
import { claimRule } from '../rules/claims.ts';
import { tasks } from './lifecycle.ts';
import { RITE_RUN, ROLE_SET_RUN } from './phase.ts';
import { clean } from './shared.ts';

/** What a decision is called whatever it was about. */
const NAMES: Record<string, string> = {
  start: 'Start the first night',
  setScript: 'Change the script',
  setRoleDistribution: 'Change the role counts',
  resetRoleDistribution: 'Use the standard role counts',
  setRoleSet: ROLE_SET_RUN,
  choosePreset: 'Choose a preset',
  randomAssign: 'Deal the roles at random',
  shuffleRoles: 'Shuffle the roles',
  saveSetup: 'Save the setup choices',
  configure: 'Change the timers',
  setRanked: 'Change whether the game is rated',
  addDummy: 'Add a dummy player',
  removeDummy: 'Remove a dummy player',
  pause: 'Pause the timer',
  resume: 'Resume the timer',
  extend: 'Change the time left',
  dawn: 'Announce dawn',
  announceDawn: 'Announce dawn',
  eclipseFalls: 'Solar Eclipse',
  redTulip: 'Choose a curse to break',
  tulipHolder: 'Choose whose curse breaks',
  newLover: 'Choose a lover',
  isisRevives: 'Choose who Isis revives',
  finishDay: 'End the day',
  noExecution: 'No execution',
  resolveDeath: 'Resolve a death',
  newTarget: 'Choose a new target',
  withdrawNomination: 'Withdraw a nomination',
  fillVotes: 'Answer for everyone waiting',
  ruleClaim: 'Rule on a declaration',
  magistrate: 'Record a pardon',
  magistrateDeclare: 'A player declares a pardon',
  vigilante: 'Record a declared kill',
  vigilanteDeclare: 'A player declares a kill',
  polestar: 'A player declares a shield',
  dyingStar: 'A player declares a supernova',
  amaterasu: 'A player skips the night',
  wukongGuess: 'A player names every role',
  hagDeclare: 'A Vengeful player declares',
  researcherDeclare: 'The Researcher declares',
  configureRite: RITE_RUN,
  riteForce: 'Close the Night Rite',
  riteRedeal: 'Give a vigil a new puzzle',
  ritePassTurn: 'Pass the turn in a vigil',
};

/** "monsterFear" → "Monster fear". */
const words = (action: string) => {
  const text = action.replace(/([A-Z])/g, ' $1').toLowerCase();
  return text[0].toUpperCase() + text.slice(1);
};

/**
 * How a decision is named where the Storyteller can go back to it: what it
 * did, and to whom. Storyteller only, because it names players and tasks.
 */
export function decisionName(g: Game, actor: Actor, c: Command): string {
  const named = (id: unknown) =>
    g.players.find((p) => p.id === clean(id))?.name ?? 'a player';
  const task = () =>
    tasks(g).find((t) => t.key === clean(c.task))?.name ?? 'a night task';
  switch (c.action) {
    case 'edit':
      return `Edit ${named(c.player)}`;
    case 'assignRole':
      return c.role
        ? `Give ${named(c.player)} a role`
        : `Take back ${named(c.player)}’s role`;
    case 'setPlayerStatus':
      return `Change ${named(c.player)}’s status`;
    case 'night':
      return `Night: ${task()}`;
    case 'nightSkip':
      return `Skip at night: ${task()}`;
    case 'advance':
      return `End ${phaseName[g.phase]}`;
    case 'overridePhase':
      return `Go to ${phaseName[clean(c.phase) as Game['phase']] ?? 'another phase'}`;
    case 'nominate':
      return `${named(actor.host ? c.by : actor.id)} nominates ${named(c.target)}`;
    case 'execute':
      return `Execute ${named(c.target)}`;
    case 'correctVote':
      return `Correct ${named(c.player)}’s vote`;
    // Called what the player's own declaration is.
    case 'recordClaim':
      return NAMES[claimRule(g, clean(c.role))?.action ?? 'vigilanteDeclare'];
    case 'end':
      return g.phase === 'ended' ? 'Correct the winner' : 'Announce winners';
    default:
      return NAMES[c.action] ?? words(c.action);
  }
}
