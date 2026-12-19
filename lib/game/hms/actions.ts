// Divine Celestials rules. Uses the shared queued night engine.
//
// Order of operations for any death (see resolveDeath):
//   1. Targeting: the Nightmare's redirect is applied when the ability
//      resolves, so a queued death already names the final target.
//   2. Prevention: Extra Life, then the Celestial (day only).
//   3. Death, then triggers: Priest self-revival, Celestial execution,
//      Nightmare execution, the Vengeful curse.
// Retired roles (Fateweaver, Constellation, Zealot, Moonshiner) keep their
// death handling only for tables saved mid-game.
import { role, scriptRoles, type Game, type Command } from '../types.ts';
import { isHof, hofAction, pardonedToday, pardonPending } from '../hof.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  candidate,
} from '../engine.ts';
import {
  hms,
  clean,
  team,
  roleName,
  stActor,
  ok,
  enforce,
  actsAs,
  polestarShielded,
  usageHolder,
} from './shared.ts';
import { enqueueDeath, requireNoPendingDeath } from './night.ts';
import { resolveDeath } from './death.ts';
// Day and anytime actions. Returns null when the action is not an HMS one.
export function hmsAction(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string | null {
  const s = hms(g);
  // Divine Celestials shares the Vengeful curse's declaration.
  if (isHof(g) || c.action === 'hagDeclare') {
    const result = hofAction(g, actor, c, now);
    if (result !== null) return result;
  }
  const me = actor.host ? null : person(g, actor.id);
  const day = [
    'discovery',
    'discussion',
    'nomination',
    'defense',
    'voting',
    'dayReview',
  ].includes(g.phase);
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
    case 'astrophage': {
      const p = actor.host ? stActor(g) : me;
      requireThat(
        p &&
          (actor.host
            ? p.role === 'astrophage' && !s.stUsed
            : p.role === 'astrophage' && p.alive && !p.used),
        'You cannot end the day.',
      );
      requireThat(day, 'You can only end the day during the day.');
      requireThat(c.confirm === true, 'Confirm that you want to end the day.');
      requireThat(
        g.players.filter((q) => q.alive).length > 4,
        'Not available with 4 or fewer living players.',
      );
      requireNoPendingDeath(g);
      if (actor.host) s.stUsed = true;
      else p.used = true;
      if (!ok(p)) {
        log(g, `${p.name} tried to end the day early, but is impaired.`, now);
        return 'Nothing happens.';
      }
      // Nominations stop at once; an execution already decided
      // still happens. The announcement never names the Astrophage.
      g.active = null;
      message(g, 'all', 'The day ends early.', now);
      log(g, 'The day ends early.', now, true);
      log(g, `${p.name} (Astrophage) ended the day.`, now);
      return 'END_DAY';
    }
    case 'reap': {
      const p = actor.host ? stActor(g) : me;
      requireThat(p && p.role === 'grimreaper' && p.alive, 'You cannot reap.');
      requireThat(
        c.confirm === true,
        'Confirm that you want to kill every marked player.',
      );
      // A secret day action; every mark clears and the deaths are
      // announced without naming the Reaper.
      requireThat(day, 'You can only reap during the day.');
      const marked = g.players.filter((q) => q.marked && q.alive);
      requireThat(marked.length, 'No living player is marked.');
      for (const q of g.players) q.marked = false;
      for (const q of marked)
        enqueueDeath(g, q.id, 'reaped', { ready: true, impaired: !ok(p) });
      log(g, `${p.name} reaps: ${marked.map((q) => q.name).join(', ')}.`, now);
      return actor.host
        ? `Reaping ${marked.map((q) => q.name).join(', ')}. Resolve the deaths now.`
        : 'You reap your marks.';
    }
    case 'polestar': {
      // Once per game, public, before the vote closes.
      // A Gravedigger who adopted it spends the source's use.
      const u = me ? usageHolder(g, me, 'polestar') : null;
      requireThat(
        me &&
          u &&
          (me.role === 'polestar' || me.copy?.role === 'polestar') &&
          me.alive &&
          !u.used,
        'You cannot declare a player.',
      );
      requireThat(
        day && g.phase !== 'dayReview',
        'Declare before the day’s votes close.',
      );
      requireThat(c.confirm === true, 'Confirm your declaration.');
      const target = person(g, clean(c.target));
      requireThat(
        target.alive && target.id !== me.id,
        'Choose another living player.',
      );
      u!.used = true;
      // An Amnesiac never sees their role's name, even in public text, so
      // their declaration names them rather than the Polestar.
      const who = me.curse === 'amnesiac' ? me.name : 'The Polestar';
      if (!ok(me)) {
        log(
          g,
          `${me.name} (Polestar) declared ${target.name}, but is impaired.`,
          now,
        );
        message(
          g,
          'all',
          `${who} declares that ${target.name} can’t be executed today.`,
          now,
        );
        return 'Your declaration is made.';
      }
      s.polestar = { player: me.id, target: target.id, day: g.day };
      const text = `${who} declares that ${target.name} can’t be executed today.`;
      message(g, 'all', text, now);
      log(g, text, now, true);
      return 'Your declaration is made.';
    }
    case 'fateweaverPref': {
      requireThat(
        me && actsAs(me) === 'fateweaver',
        'Only the Fateweaver can do that.',
      );
      const t = clean(c.target);
      requireThat(!t || g.players.some((q) => q.id === t), 'Choose a player.');
      me.pref = t;
      return t
        ? `If a neighbor dies, you ask to redirect it to ${nameOf(g, t)}.`
        : 'Preference cleared.';
    }
    case 'execute': {
      requireThat(actor.host, 'Only the Storyteller can do that.');
      requireThat(
        g.phase === 'dayReview' && !g.execution,
        'Execution is decided once, in the day review.',
      );
      requireNoPendingDeath(g);
      requireThat(
        !pardonPending(g),
        'Resolve the Magistrate’s pardon before executing.',
      );
      enforce(
        !pardonedToday(g),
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
