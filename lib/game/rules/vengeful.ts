import type { Game, Player, DeathItem, Command } from '../types.ts';
import { log, message, requireThat, person, tell } from '../engine/shared.ts';
import { messageCard, words } from '../message-card.ts';
import { hms, noteDeclaration } from './shared.ts';
import { running, isDay, checkedAlignment } from './identity.ts';
import { enqueueDeath } from './night.ts';
// Vengeful curse: reuses the Hag's owed declaration (s.hag). Both
// scripts.
export function vengefulDied(g: Game, v: Player, d: DeathItem, now: number) {
  if (v.curse !== 'vengeful') return;
  const s = hms(g);
  (s.hag ??= {})[v.id] = true;
  // A declaration is made by day: one owed from a night death can first be
  // made at dawn, and that is when its time starts.
  (s.owedSince ??= {})[v.id] = now;
  log(g, `${v.name} (Vengeful) died and must declare a player.`, now);
  const owed = d.night
    ? 'You are Vengeful: when morning comes, declare a player on your Game page.'
    : 'You are Vengeful: declare a player now on your Game page.';
  tell(
    g,
    v.id,
    `You died. ${owed}`,
    messageCard('You died', [words(owed)]),
    now,
  );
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
    message(
      g,
      'all',
      `${owner.name}: “I am Vengeful and I declare that ${target.name} will die.”`,
      now,
    );
    // A Good target dies at once; a Sinful Villager registers as Evil.
    if (checkedAlignment(g, target) === 'good') {
      enqueueDeath(g, target.id, 'Vengeful', {
        ready: true,
        night: false,
        by: 'vengeful',
      });
      log(g, `Vengeful ${owner.name} declares ${target.name}.`, now);
      return actor.host
        ? `${target.name} is Good and dies now. Resolve the death.`
        : 'Declaration made.';
    }
    log(
      g,
      `${target.name} survives ${owner.name}’s Vengeful declaration: they are not Good.`,
      now,
      true,
    );
    return actor.host
      ? `${target.name} survives: they are not Good.`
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
