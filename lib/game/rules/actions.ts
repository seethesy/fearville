import { rulesFor } from '../engine/script.ts';
import { role, scriptRoles, type Game, type Command } from '../types.ts';
import { executePlayer } from '../engine/ruling.ts';
import { requireThat, log, tell } from '../engine/shared.ts';
import { team, roleName } from './shared.ts';
import { ruleClaim } from './claims.ts';
import { resolveDeath } from './death.ts';
import { giveTarget } from './target.ts';
import { messageCard, words } from '../message-card.ts';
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
    case 'ruleClaim':
      requireThat(actor.host, 'Only the Storyteller can do that.');
      return ruleClaim(g, c, now);
    case 'resolveDeath':
      requireThat(actor.host, 'Only the Storyteller can do that.');
      return resolveDeath(g, c, now);
    case 'newTarget':
      requireThat(actor.host, 'Only the Storyteller can do that.');
      return giveTarget(g, c, now);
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
        tell(
          g,
          p.id,
          `You have sobered up. Your real character is ${roleName(p.role)}.\n${role(p.role)?.description}`,
          messageCard('You have sobered up', [
            words('This is your real character.'),
            { kind: 'role', role: p.role },
          ]),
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
      return executePlayer(g, c, now);
    }
  }
  return null;
}
export function scriptRoleOptions(g: Game, t?: string) {
  return scriptRoles(g.script)
    .filter((r) => !t || r.team === t)
    .map((r) => ({ value: r.id, label: r.name }));
}
