// The Prophet: once per game, at night, they name three Villager roles and
// learn who has one of those that are in play.
import {
  scriptRoles,
  type Command,
  type Game,
  type NightChoice,
  type Player,
} from '../types.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { requireThat } from '../engine/shared.ts';
import { isAmnesiac } from '../rules/identity.ts';
import { requireSettled } from '../rules/answers.ts';
import { clean, enforce, roleName, team } from '../rules/shared.ts';
import type { ChoiceSpec } from '../rules/choices.ts';
import { answerPart, playersPart, roleAnswer, words } from '../message-card.ts';
import { NAMED } from '../types/night.ts';
import { usedTonight } from './used.ts';

/**
 * The roles a Prophet may name: every Villager role of this version but their
 * own. An Amnesiac is offered all of them, as a missing one would be theirs.
 */
export function prophetRoles(g: Game, p: Player) {
  const own = isAmnesiac(p) ? [] : [p.role, p.fractured];
  return scriptRoles(g.script)
    .filter((r) => r.team === 'townsfolk' && !own.includes(r.id))
    .map((r) => r.id);
}
/** Who has one of these roles, alive or dead. */
export const holdersOf = (g: Game, roles: readonly string[]) =>
  g.players.filter((q) => !q.departed && roles.includes(q.role));

export const namedRoles = (choice: NightChoice | null | undefined) =>
  choice?.pass ? [] : (choice?.guesses ?? []).map((x) => x.role);

export const prophetSpec = (
  g: Game,
  me: Player,
  base: Omit<ChoiceSpec, 'label' | 'eligible'>,
  lost: boolean,
): ChoiceSpec => ({
  ...base,
  guesses: 'roles',
  guessRoles: { count: NAMED.length, roles: prophetRoles(g, me) },
  optional: true,
  label: lost
    ? 'Name 3 different Villager roles, or pass.'
    : 'Once per game: name 3 Villager roles you think are in play. If you are right about any, you learn who has one of them. Or pass to save it.',
  once: { ask: 'Name {pick}?' },
  eligible: () => false,
});

/** The role and the player the Prophet is told, as the form sends them. */
function told(g: Game, c: Command) {
  const [role, player = clean(c.learnplayer)] = clean(c.learn).split(':');
  return { role, player: g.players.find((q) => q.id === player) };
}

/** Tells them who has this role. */
const tellRole = (
  { send }: ResolveAbilityContext,
  player: Player,
  role: string,
) =>
  send(
    `${player.name} is the ${roleName(role)}.`,
    [playersPart([player]), roleAnswer(role, 'They are the')],
    [
      `${player.name}: ${roleName(role)}`,
      [playersPart([player]), roleAnswer(role)],
    ],
  );
/** The Villagers a visit to the Prophet may name to Wukong. */
export const teachable = (g: Game) =>
  g.players.filter(
    (q) => !q.departed && team(q.role) === 'townsfolk' && q.role !== 'prophet',
  );
/** Wukong names no roles: the Storyteller picks the one they learn. */
export function teachRole(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, came } = context;
  const { role, player } = told(g, c);
  requireSettled(g, p, fine, role);
  requireThat(
    team(role) === 'townsfolk' && player,
    'Choose a Villager role and the player they are told has it.',
  );
  const holds = player!.role === role;
  enforce(!fine || holds, `${player!.name} does not have that role.`, c);
  came?.({ to: [player!.id], answer: roleName(role), untrue: !holds });
  tellRole(context, player!, role);
  return `${p.name} learns that ${player!.name} is the ${roleName(role)}.`;
}

export function resolveProphet(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send, once } = context;
  if (!usedTonight(c, context, 'Prophet')) {
    context.came?.({ answer: 'Not used' });
    const text = 'You keep your prophecy for another night.';
    send(text, [words(text)], ['Passed', [answerPart('Passed')]]);
    return 'Prophet passed.';
  }
  const sent = namedRoles(context.choice);
  const named = NAMED.map((key, i) => clean(c[key]) || (sent[i] ?? ''));
  const offered = prophetRoles(g, p);
  requireThat(
    named.every((r) => offered.includes(r)) &&
      new Set(named).size === NAMED.length,
    'Name three different Villager roles, none of them the Prophet’s own.',
  );
  const right = holdersOf(g, named);
  const names = named.map(roleName).join(', ');
  let { role, player } = told(g, c);
  requireSettled(g, p, fine, role);
  // One right guess leaves nothing to pick.
  if (!role && right.length < 2) {
    player = right[0];
    role = player?.role ?? 'none';
  }
  requireThat(
    role === 'none' || (named.includes(role) && player),
    fine
      ? 'Choose which of their right guesses they learn.'
      : 'Choose one of the roles they named and a player, or that none is in play.',
  );
  const holds =
    role === 'none'
      ? !right.length
      : right.some((q) => q.id === player!.id && q.role === role);
  enforce(!fine || holds, 'That is not one of their right guesses.', c);
  once();
  if (role === 'none') {
    context.came?.({ answer: 'None of them', untrue: !holds });
    const text = 'None of the three roles you named is in play.';
    send(text, [words(text)], ['None', [answerPart('None')]]);
    return `Prophet named ${names}: told that none is in play.`;
  }
  context.came?.({
    to: [player!.id],
    answer: roleName(role),
    untrue: !holds,
  });
  tellRole(context, player!, role);
  return `Prophet named ${names}: learns that ${player!.name} is the ${roleName(role)}.`;
}
