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
 * A lover has died, or left the table, which counts as dying. The protection
 * ends for good, and what they leave is decided now: what an ability that
 * can't be passed on, or an impaired Star-crossed, gains is nothing.
 */
export function loverLost(g: Game, lover: Player, now: number) {
  const s = hms(g);
  for (const p of g.players) {
    if (p.role !== 'starcrossed' || p.charge !== lover.id) continue;
    if (p.id === lover.id || p.departed || s.loversLost?.[p.id]) continue;
    const works = p.alive && isStarCrossed(g, p) && healthy(p);
    const passes = COPYABLE.includes(lover.role);
    (s.loversLost ??= {})[p.id] = {
      night: g.night,
      ...(g.phase !== 'night' && { day: true }),
      ...(works && !passes && { nothing: true }),
    };
    if (works && passes)
      s.dawnChanges.push({
        id: uuid(),
        kind: 'copy',
        player: p.id,
        role: lover.role,
        from: lover.id,
        by: p.id,
      });
    log(
      g,
      `${p.name} (Star-crossed) lost their lover ${lover.name}${
        !p.alive
          ? ', and is dead already'
          : !works
            ? ' while impaired: they gain nothing'
            : passes
              ? ` and gains the ${roleName(lover.role)} ability at the next dawn`
              : `: the ${roleName(lover.role)} ability can’t be passed on`
      }. They can be killed now.`,
      now,
    );
  }
}

/** The dawn on which a Star-crossed player hears that they gain nothing. */
export function lossesAtDawn(g: Game, now: number) {
  for (const [id, lost] of Object.entries(g.hms?.loversLost ?? {})) {
    const p = g.players.find((q) => q.id === id);
    if (!lost.nothing || !p) continue;
    delete lost.nothing;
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
