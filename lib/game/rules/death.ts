import { rulesFor } from '../engine/script.ts';
import {
  type Game,
  type Player,
  type Command,
  type DeathItem,
  type Log,
} from '../types.ts';
import {
  requireThat,
  person,
  log,
  message,
  tell,
  healthy,
} from '../engine/shared.ts';
import { messageCard, playersPart, words } from '../message-card.ts';
import { winnerSentence } from '../winner.ts';
import { livingNeighbors, hms, clean, enforce } from './shared.ts';
import { pendingDeath, enqueueDeath } from './night.ts';
import { NO_ONE_DIED } from './vengeful.ts';
// ---------------------------------------------------------------- deaths

export function fateweaverFor(g: Game, victim: Player) {
  return livingNeighbors(g, victim).find(
    (q) => q.role === 'fateweaver' && !q.used && q.id !== victim.id,
  );
}
export function preventedBy(g: Game, d: DeathItem) {
  const v = person(g, d.player);
  if (d.certain) return '';
  if (d.impaired) return 'the killing ability is impaired';
  if (d.night && v.protected) return 'Storyteller protection';
  if (d.spare) return d.spare;
  return rulesFor(g).prevent(g, d);
}
/** A declaration that kills nobody ends in one public line without a reason. */
function nobodyDied(g: Game, d: DeathItem, now: number) {
  if (d.claim) message(g, 'all', 'Nothing happens.', now);
  if (d.by !== 'vengeful') return;
  message(g, 'all', NO_ONE_DIED, now);
  log(g, NO_ONE_DIED, now, true);
}
/** What a death keeps when somebody else dies in the first player's place. */
const inPlace = (d: DeathItem): Partial<DeathItem> => ({
  redirected: true,
  ...(d.claim && { claim: true }),
  ...(d.by === 'vengeful' && { by: d.by }),
});
/**
 * What the game's recap keeps of a death, from the lines the log gained: why
 * somebody outlived a Vengeful declaration, or who died in their place, is the
 * Storyteller's alone. Undefined for any other death, which tells all of it.
 */
export const recapOfDeath = (d: DeathItem | null, lines: readonly Log[]) =>
  d?.by === 'vengeful'
    ? lines.filter((l) => l.public).map((l) => l.text)
    : undefined;
export function resolveDeath(g: Game, c: Command, now: number): string {
  const s = hms(g);
  const d = pendingDeath(g);
  requireThat(
    d && d.id === c.death,
    'The pending death changed. Review it again.',
  );
  const v = person(g, d.player);
  const remove = () =>
    (s.deathQueue = s.deathQueue.filter((x) => x.id !== d.id));
  if (!v.alive) {
    remove();
    nobodyDied(g, d, now);
    return `${v.name} is already dead.`;
  }
  const reason = preventedBy(g, d);
  const outcome = clean(c.outcome) || (reason ? 'spare' : 'kill');
  enforce(
    outcome === (reason ? 'spare' : 'kill'),
    'This differs from the suggested outcome.',
    c,
  );
  if (outcome === 'spare') {
    if (reason === 'an extra life') v.extraLife = (v.extraLife ?? 1) - 1;
    if (reason === 'the Celestial') {
      const shield = rulesFor(g).shield?.(g, v);
      requireThat(shield, 'No shield is available.');
      shield.used = true;
      log(g, `The Celestial’s shield saves ${v.name}; it is now spent.`, now);
    }
    remove();
    log(
      g,
      `${v.name} survives (${d.cause}; ${reason || 'Storyteller ruling'}).`,
      now,
    );
    nobodyDied(g, d, now);
    return `${v.name} does not die.`;
  }
  // Horrors of Fearville: the Guardian dies in place of their ward.
  const guardian =
    !d.redirected && c.guardian !== false
      ? rulesFor(g).guardian?.(g, v)
      : undefined;
  if (guardian) {
    remove();
    enqueueDeath(
      g,
      guardian.id,
      `${d.cause}, the Guardian took ${v.name}’s place`,
      {
        ready: true,
        night: d.night,
        ...inPlace(d),
      },
      true,
    );
    log(g, `Guardian ${guardian.name} dies in place of ${v.name}.`, now);
    return `The Guardian dies in place of ${v.name}. Resolve it next.`;
  }
  if (
    rulesFor(g).bodyguard &&
    d.night &&
    !d.redirected &&
    v.role !== 'bodyguard'
  ) {
    if (!d.bodyguard) {
      const bodyguard = rulesFor(g).bodyguard?.(g, v);
      if (bodyguard) {
        d.bodyguard = { player: bodyguard.id };
        tell(
          g,
          bodyguard.id,
          `${v.name} will die tonight. You may die in their place.`,
          messageCard('Will die tonight', [
            playersPart([v]),
            words('You may die in their place.'),
          ]),
          now,
        );
        log(
          g,
          `Bodyguard ${bodyguard.name} is offered ${v.name}’s death.`,
          now,
        );
        return `The death is confirmed. ${bodyguard.name} has been told that ${v.name} will die and may take their place.`;
      }
    } else {
      requireThat(
        d.bodyguard.decision !== undefined,
        'Wait for the Bodyguard’s decision.',
      );
      const bodyguard = person(g, d.bodyguard.player);
      if (d.bodyguard.decision && bodyguard.alive && healthy(bodyguard)) {
        remove();
        enqueueDeath(
          g,
          bodyguard.id,
          `${d.cause}, the Bodyguard took ${v.name}’s place`,
          { ready: true, night: true, redirected: true },
          true,
        );
        log(g, `Bodyguard ${bodyguard.name} dies in place of ${v.name}.`, now);
        return `The Bodyguard takes ${v.name}’s place. Resolve their death next.`;
      }
    }
  }
  const weaver = !d.redirected ? fateweaverFor(g, v) : undefined;
  const to = weaver ? clean(c.fateweaver) : '';
  if (to) {
    const next = person(g, to);
    requireThat(
      next.alive && next.id !== v.id,
      'Choose a different living player.',
    );
  } else rulesFor(g).validateDeath(g, v, d, c);
  if (weaver && to) {
    const next = person(g, to);
    weaver.used = true;
    remove();
    enqueueDeath(
      g,
      next.id,
      d.cause + ', redirected by the Fateweaver',
      { ready: true, night: d.night, ...inPlace(d) },
      true,
    );
    log(
      g,
      `Fateweaver ${weaver.name} redirects ${v.name}’s death to ${next.name}.`,
      now,
    );
    return `The Fateweaver redirects the death to ${next.name}. Resolve it next.`;
  }
  if (weaver) weaver.used = true;
  remove();
  kill(g, v, d, c, now);
  // A declaration, and a secret ability by day, end in one public line that
  // gives no reason.
  if (d.claim || d.quiet) message(g, 'all', `${v.name} dies.`, now);
  // The Vigilante's declared target died of the declaration itself.
  const declared = s.declaredKill;
  if (declared?.target === v.id && !d.redirected && !d.night)
    declared.died = ['Vigilante', 'a declaration'].includes(d.cause);
  if (g.phase === 'ended')
    return `${v.name} dies (${d.cause}). ${winnerSentence(g.winner)}.`;
  return `${v.name} dies (${d.cause}).${d.night ? ' Night deaths stay private until dawn.' : ''}`;
}
export function kill(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
  now: number,
) {
  v.alive = false;
  v.marked = false;
  v.nightDeath = g.phase === 'night' ? g.night : 0;
  if (g.phase !== 'night') v.publicAlive = false;
  if (d.cause === 'execution') {
    v.executed = true;
    (hms(g).executed ??= []).push(v.id);
  }
  // Who took whose place at a declared kill is the Storyteller's to know, and
  // so is what a secret day ability did.
  const hushed = d.quiet || (d.redirected && (d.claim || d.by === 'vengeful'));
  if (hushed) log(g, `${v.name} died.`, now, true);
  log(g, `${v.name} died (${d.cause}).`, now, g.phase !== 'night' && !hushed);
  rulesFor(g).afterKill(g, v, d, c, now);
}
