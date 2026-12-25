import { rulesFor } from '../engine/script.ts';
import { role, scriptRoles, type Game, type Command } from '../types.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  candidate,
} from '../engine/shared.ts';
import { clean, team, roleName, enforce, polestarShielded } from './shared.ts';
import { enqueueDeath, requireNoPendingDeath } from './night.ts';
import { resolveDeath } from './death.ts';
// Day and anytime actions. Returns null when the action is not an HMS one.
export function hmsAction(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string | null {
  const result = rulesFor(g).action(g, actor, c, now);
  if (result !== null) return result;
  switch (c.action) {
    case 'resolveDeath':
      requireThat(actor.host, 'Only the Storyteller can do that.');
      return resolveDeath(g, c, now);
    case 'soberFools': {
      requireThat(actor.host, 'Only the Storyteller can do that.');
      const fools = g.players.filter(
        (p) =>
          team(p.role) === 'outsider' &&
          p.shown !== p.role &&
          p.role !== 'lostsoul',
      );
      const lost = g.players.filter(
        (p) => p.role === 'lostsoul' && p.shown !== 'lostsoul',
      );
      for (const p of [...fools, ...lost]) {
        p.shown = p.role;
        p.drunk = p.role === 'dazed' || p.role === 'lostsoul';
        message(
          g,
          p.id,
          `You have sobered up. Your real character is ${roleName(p.role)}.\n${role(p.role)?.description}`,
          now,
        );
      }
      log(
        g,
        `Fools sobered up: ${[...fools, ...lost].map((p) => p.name).join(', ') || 'none'}.`,
        now,
      );
      return 'The Fools learn their real characters.';
    }
    case 'execute': {
      requireThat(actor.host, 'Only the Storyteller can do that.');
      requireThat(
        g.phase === 'dayReview' && !g.execution,
        'Execution is decided once, in the day review.',
      );
      requireNoPendingDeath(g);
      requireThat(
        !rulesFor(g).pardonPending?.(g),
        'Resolve the Magistrate’s pardon before executing.',
      );
      enforce(
        !rulesFor(g).pardoned?.(g),
        'The Magistrate pardoned today’s execution: nobody is executed today.',
        c,
      );
      const target = clean(c.target);
      const p = person(g, target);
      requireThat(p.alive, 'Choose a living player.');
      // The Polestar's player can't be executed today, and if they
      // lead the vote nobody is.
      const shielded = polestarShielded(g);
      enforce(
        !shielded || (shielded !== p.id && candidate(g).target !== shielded),
        `The Polestar shielded ${nameOf(g, shielded)} today: ${shielded === p.id ? 'they can’t be executed' : 'they lead the vote, so nobody is executed'}.`,
        c,
      );
      g.execution = p.id;
      enqueueDeath(g, p.id, 'execution');
      log(g, `${p.name} is executed.`, now, true);
      return `Execute ${p.name}. Resolve the death now.`;
    }
  }
  return null;
}
export function scriptRoleOptions(g: Game, t?: string) {
  return scriptRoles(g.script)
    .filter((r) => !t || r.team === t)
    .map((r) => ({ value: r.id, label: r.name }));
}
