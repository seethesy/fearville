import {
  isHorrorsScript,
  type Command,
  type DeathItem,
  type Game,
  type Player,
} from '../types.ts';
import { log, message, requireThat, person, tell } from '../engine/shared.ts';
import { messageCard, words } from '../message-card.ts';
import { hms, noteDeclaration } from './shared.ts';
import { running, isDay, isSinful, checkedAlignment } from './identity.ts';
import { enqueueDeath } from './night.ts';
// Vengeful curse: reuses the Hag's owed declaration (s.hag). Both
// scripts.

/** All that everybody is told of a declaration that kills nobody. */
export const NO_ONE_DIED = 'No one died.';
const OUTCOME =
  'A Good player dies at once. Otherwise, everyone sees only that no one died.';

/** Whether this player's death leaves them a declaration to make. Each player
 * makes one a game, however often they return and die again. */
export const willDeclare = (g: Game, v: Player) =>
  v.curse === 'vengeful' && !g.hms?.avenged?.includes(v.id);
export function vengefulDied(g: Game, v: Player, d: DeathItem, now: number) {
  if (!willDeclare(g, v)) return;
  const s = hms(g);
  (s.hag ??= {})[v.id] = true;
  // A declaration is made by day: one owed from a night death can first be
  // made at dawn, and that is when its time starts.
  (s.owedSince ??= {})[v.id] = now;
  log(g, `${v.name} (Vengeful) died and must declare a player.`, now);
  const owed = `${
    d.night
      ? 'You are Vengeful: when morning comes, declare a player on your Game page.'
      : 'You are Vengeful: declare a player now on your Game page.'
  } ${OUTCOME}`;
  tell(
    g,
    v.id,
    `You died. ${owed}`,
    messageCard('You died', [words(owed)]),
    now,
  );
}
/** Why this player outlives a Vengeful declaration, or ''. The Storyteller's
 * alone. A Sinful Villager counts as Evil. */
function outlives(g: Game, target: Player) {
  const side = checkedAlignment(g, target);
  if (side === 'good') return '';
  return isSinful(g, target)
    ? `they are Sinful and ${isHorrorsScript(g.script) ? 'register' : 'count'} as Evil`
    : `they are ${side === 'evil' ? 'Evil' : 'Neutral'}`;
}
/**
 * Every declaration becomes a death for the Storyteller to settle, whoever it
 * names, so nothing at the table tells a Good target from another one before
 * the outcome does.
 */
function declareVengeful(g: Game, owner: Player, target: Player, now: number) {
  const said = `${owner.name}: “I am Vengeful and I declare that ${target.name} will die.”`;
  const spare = outlives(g, target);
  (hms(g).avenged ??= []).push(owner.id);
  message(g, 'all', said, now);
  log(g, said, now, true);
  enqueueDeath(g, target.id, 'Vengeful', {
    ready: true,
    night: false,
    by: 'vengeful',
    ...(spare && { spare }),
  });
}
export function declare(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string | null {
  const s = hms(g);

  requireThat(running(g), 'The game is not running.');
  const owner = actor.host ? person(g, c.player) : person(g, actor.id);
  const vengeful = owner.curse === 'vengeful';
  requireThat(
    (owner.role === 'hag' || vengeful) && s.hag && owner.id in s.hag,
    'This player has no declaration to make.',
  );
  // Declarations are public and made by day, even one owed from an
  // earlier night's death.
  requireThat(isDay(g), 'Wait until morning to make your declaration.');
  const target = person(g, c.target);
  requireThat(
    target.alive && target.id !== owner.id && !target.departed,
    'Choose another living player.',
  );
  const working = s.hag[owner.id];
  delete s.hag[owner.id];
  delete s.owedSince?.[owner.id];
  noteDeclaration(g, owner, 'death', target.id);
  if (vengeful) {
    declareVengeful(g, owner, target, now);
    return actor.host
      ? 'Declaration made. Resolve what follows.'
      : 'Declaration made.';
  }
  const hag = owner;
  const ready = g.phase === 'night' && g.done.includes('deaths');
  const spare = !working
    ? 'the Hag’s ability is impaired'
    : checkedAlignment(g, target) !== 'good'
      ? 'they are not Good'
      : '';
  enqueueDeath(g, target.id, 'Hag', {
    ready,
    night: true,
    by: 'hag',
    ...(spare ? { spare } : {}),
  });
  message(
    g,
    'all',
    `${hag.name}: “I am the Hag and I declare that ${target.name} will die.”`,
    now,
  );
  log(
    g,
    `Hag ${hag.name} declares ${target.name}. They may die tonight${spare ? ` (suggested: survives, ${spare})` : ''}.`,
    now,
  );
  return actor.host
    ? `${target.name} is queued to die tonight${spare ? `; suggested to survive because ${spare}` : ''}.`
    : 'Declaration made.';
}
