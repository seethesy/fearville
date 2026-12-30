// The Star-crossed is tied to one other Villager, their lover, whom the
// Storyteller picks before the game and who is never told. Nothing kills the
// Star-crossed while their lover lives, and once the lover has died the
// Star-crossed carries on their ability from the next dawn.
import type { ResolveAbilityContext } from '../engine/script.ts';
import { healthy, log, requireThat, tell } from '../engine/shared.ts';
import {
  answerPart,
  messageCard,
  playersPart,
  roleAnswer,
  words,
} from '../message-card.ts';
import { keepStartInformation } from '../introductions.ts';
import { requireSettled } from '../rules/answers.ts';
import { roleNow } from '../rules/identity.ts';
import {
  COPYABLE,
  clean,
  enforce,
  hms,
  roleName,
  team,
} from '../rules/shared.ts';
import {
  uuid,
  type Command,
  type DeathItem,
  type Game,
  type Player,
} from '../types.ts';

/** Why the Star-crossed outlives a death, for the Storyteller. */
export const LOVER_LIVES = 'their living lover';

/** The lover the Storyteller picked for this Star-crossed player. */
export const loverOf = (g: Game, p: Player) =>
  g.players.find((q) => q.id === p.charge && q.id !== p.id);
const isStarCrossed = (g: Game, p: Player) =>
  p.role === 'starcrossed' && roleNow(g, p) === p.role;

/**
 * Whether their lover keeps this player from dying. A lover lost earlier in
 * the same night still counts, so when both would die only the lover does,
 * whichever death is settled first.
 */
export function keptByLover(g: Game, p: Player, d: DeathItem): boolean {
  if (!isStarCrossed(g, p) || !healthy(p)) return false;
  const lover = loverOf(g, p);
  if (!lover) return false;
  const lost = hms(g).loversLost?.[p.id];
  if (lost) return !!d.night && lost.night === g.night && !lost.day;
  return lover.alive && !lover.departed;
}

/**
 * Somebody has died, or left the table, which counts as dying. If they were a
 * lover, the protection ends for good, and what they leave is decided now: the
 * ability of one that can't be passed on, or for an impaired Star-crossed, is
 * nothing. An impaired one is told what one whose ability works would be, about
 * the lover they were told of.
 */
export function loverLost(g: Game, lost: Player, now: number) {
  const s = hms(g);
  for (const p of g.players) {
    if (p.role !== 'starcrossed' || p.departed || p.id === lost.id) continue;
    const real = p.charge === lost.id && !s.loversLost?.[p.id];
    const works = real && p.alive && isStarCrossed(g, p) && healthy(p);
    if (real) {
      (s.loversLost ??= {})[p.id] = {
        night: g.night,
        ...(g.phase !== 'night' && { day: true }),
      };
      log(g, lossLine(p, lost, works), now);
    }
    if (works) hearLoss(g, p, lost.id, lost.role);
    else if (p.alive && toldLover(g, p)?.player === lost.id)
      hearLoss(g, p, lost.id, toldLover(g, p)!.role, true);
  }
}
/** The Storyteller's line about it. */
function lossLine(p: Player, lover: Player, works: boolean) {
  const ability = `the ${roleName(lover.role)} ability`;
  const gains = !p.alive
    ? ', and is dead already'
    : !works
      ? ' while impaired: they gain nothing, and don’t know it'
      : COPYABLE.includes(lover.role)
        ? ` and gains ${ability} at the next dawn`
        : `: ${ability} can’t be passed on`;
  return `${p.name} (Star-crossed) lost their lover ${lover.name}${gains}. They can be killed now.`;
}
/** The lover this player was told of, true or not, for as long as they have not
 * heard that they are lost. */
export function toldLover(g: Game, p: Player) {
  const s = hms(g);
  if (!s.loversTold?.includes(p.id) || s.loversHeard?.[p.id]) return;
  const lover = loverOf(g, p);
  return (
    s.loversNamed?.[p.id] ?? (lover && { player: lover.id, role: lover.role })
  );
}
/** They learn at the next dawn that their lover is lost, and what it gives. */
function hearLoss(
  g: Game,
  p: Player,
  from: string,
  role: string,
  hollow?: true,
) {
  const s = hms(g);
  const passes = COPYABLE.includes(role);
  (s.loversHeard ??= {})[p.id] = passes ? {} : { nothing: true };
  if (passes)
    s.dawnChanges.push({
      id: uuid(),
      kind: 'copy',
      player: p.id,
      role,
      from,
      by: p.id,
      ...(hollow && { hollow }),
    });
}

/** The dawn on which a Star-crossed player hears that they gain nothing. */
export function lossesAtDawn(g: Game, now: number) {
  for (const [id, heard] of Object.entries(g.hms?.loversHeard ?? {})) {
    const p = g.players.find((q) => q.id === id);
    if (!heard.nothing || !p) continue;
    delete heard.nothing;
    // An Amnesiac is told only what came of it.
    const why =
      p.curse === 'amnesiac'
        ? ''
        : 'Your lover has died. Their ability can’t be passed on. ';
    tell(
      g,
      p.id,
      `${why}You gain nothing.`,
      messageCard('You gain nothing', [words(`${why}You gain nothing.`)]),
      now,
    );
  }
}

/**
 * A living Star-crossed player who got the role during the game and has no
 * lover yet, while there is another living Villager to pick.
 */
export function awaitingLover(g: Game) {
  const p = g.players.find(
    (p) =>
      g.hms?.targetsOwed?.includes(p.id) &&
      p.role === 'starcrossed' &&
      p.alive &&
      !p.departed &&
      !p.charge,
  );
  const among = p ? newLovers(g, p) : [];
  return p && among.length ? { p, among } : null;
}
const newLovers = (g: Game, p: Player) =>
  g.players.filter(
    (q) =>
      q.id !== p.id && q.alive && !q.departed && team(q.role) === 'townsfolk',
  );
/** What the coming night waits for, or ''. */
export function missingLover(g: Game) {
  const waits = awaitingLover(g);
  return waits
    ? `Choose a lover for ${waits.p.name} (Star-crossed) first.`
    : '';
}
/** The Storyteller's pick. The player learns it tonight, as at a start. */
export function giveLover(g: Game, c: Command, now: number): string {
  const waits = awaitingLover(g);
  requireThat(waits, 'Nobody is waiting for a lover.');
  const { p, among } = waits!;
  const lover = among.find((q) => q.id === clean(c.lover));
  requireThat(lover, 'Choose another living Villager.');
  p.charge = lover!.id;
  log(g, `${p.name} (Star-crossed) has ${lover!.name} as their lover.`, now);
  return `${p.name}’s lover is ${lover!.name}. ${p.name} learns it tonight.`;
}

/** Whether they still have to learn who their lover is. */
export const learnsLover = (g: Game, p: Player) =>
  g.done.includes('starcrossed:' + p.id) || !hms(g).loversTold?.includes(p.id);

/** The first night, the Star-crossed learns their lover's name and role. One
 * whose ability fails may be told another player and another role. */
export function resolveStarCrossed(
  g: Game,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send, s } = context;
  const lover = loverOf(g, p);
  if (!lover && fine) {
    (s.loversTold ??= []).push(p.id);
    context.came?.({ answer: 'No lover' });
    send(
      'You have no lover.',
      [words('You have no lover.')],
      ['None', [answerPart('None')]],
    );
    return 'You have no lover.';
  }
  const [who, what] = [clean(c.lover), clean(c.reveal)];
  requireSettled(g, p, fine, who);
  requireSettled(g, p, fine, what);
  const named = who ? g.players.find((q) => q.id === who) : lover;
  const shown = what || lover?.role || '';
  requireThat(
    named && named.id !== p.id,
    'Choose the player to name as their lover.',
  );
  requireThat(
    team(shown) === 'townsfolk',
    'Choose a Villager role for the lover.',
  );
  const truth = named.id === lover?.id && shown === lover.role;
  enforce(
    !fine || truth,
    `The lover is ${lover?.name}, the ${roleName(lover?.role ?? '')}.`,
    c,
  );
  (s.loversTold ??= []).push(p.id);
  if (!truth) (s.loversNamed ??= {})[p.id] = { player: named.id, role: shown };
  context.came?.({
    to: [named.id],
    answer: roleName(shown),
    untrue: !truth,
  });
  send(
    `Your lover is ${named.name}, the ${roleName(shown)}. You can’t die until they do.`,
    [
      playersPart([named], 'Your lover'),
      roleAnswer(shown, 'They are the'),
      words('You can’t die until they do.'),
    ],
    [
      `${named.name}, ${roleName(shown)}`,
      [playersPart([named]), roleAnswer(shown)],
    ],
  );
  // Their character card says it for the rest of the game.
  keepStartInformation(g, p.id, 'starcrossed:' + p.id, context.info);
  return `Star-crossed learns that their lover is ${named.name}, the ${roleName(shown)}.`;
}
