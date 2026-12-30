import type { Game, Command } from '../types.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  tell,
} from '../engine/shared.ts';
import { messageCard, words } from '../message-card.ts';
import {
  hms,
  clean,
  stActor,
  ok,
  actsAs,
  usageHolder,
} from '../rules/shared.ts';
import {
  declareClaim,
  dropClaims,
  failsToday,
  holdsClaim,
} from '../rules/claims.ts';
import { enqueueDeath, requireNoPendingDeath } from '../rules/night.ts';
import { declare } from '../rules/vengeful.ts';
import { judgeTogether } from './death.ts';
import { chooseCurse, chooseHolder } from './red-tulip.ts';
import { eclipseFalls, eclipsedToday } from './solar-eclipse.ts';
import { chooseReturns } from './isis.ts';
import { giveLover } from './star-crossed.ts';
import { isDay } from '../rules/identity.ts';

const RECORDED = 'Your choice is recorded.';
/** The Amaterasu skips the coming night in secret. They are told the same when
 * the ability fails; the Storyteller's log says why. */
function skipTonight(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
) {
  requireThat(!actor.host, 'Only the player can skip the night.');
  const p = person(g, actor.id);
  requireThat(holdsClaim(g, p, 'amaterasu'), 'You cannot skip the night.');
  requireThat(isDay(g), 'You can only skip the night during the day.');
  requireThat(c.confirm === true, 'Confirm that you want to skip tonight.');
  usageHolder(g, p, 'amaterasu').used = true;
  const night = g.night + 1;
  const fails = failsToday(g, p, 'amaterasu');
  if (!fails) hms(g).skipNight = night;
  log(
    g,
    fails
      ? `${p.name} is the Amaterasu${fails}. Night ${night} goes ahead.`
      : `${p.name} (Amaterasu) skips night ${night}.`,
    now,
  );
  tell(g, p.id, RECORDED, messageCard('Tonight', [words(RECORDED)]), now);
  return RECORDED;
}

export function celestialAction(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string | null {
  if (c.action === 'hagDeclare') return declare(g, actor, c, now);
  const s = hms(g);
  const me = actor.host ? null : person(g, actor.id);
  const day = isDay(g);
  switch (c.action) {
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
      dropClaims(g, now);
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
      // announced without naming the Shinigami.
      requireThat(day, 'You can only reap during the day.');
      const marked = g.players.filter((q) => q.marked && q.alive);
      requireThat(marked.length, 'No living player is marked.');
      for (const q of g.players) q.marked = false;
      delete g.hms?.sentMarks;
      judgeTogether(
        g,
        marked.map((q) =>
          enqueueDeath(g, q.id, 'reaped', {
            ready: true,
            impaired: !ok(p),
            quiet: true,
          }),
        ),
      );
      log(g, `${p.name} reaps: ${marked.map((q) => q.name).join(', ')}.`, now);
      return actor.host
        ? `Reaping ${marked.map((q) => q.name).join(', ')}. Resolve the deaths now.`
        : 'You reap your marks.';
    }
    case 'eclipseFalls': {
      requireThat(
        eclipsedToday(g),
        'Nobody is waiting to die in this Discovery.',
      );
      return eclipseFalls(g, c, now);
    }
    case 'redTulip':
      return chooseCurse(g, actor, c, now);
    case 'tulipHolder':
      return chooseHolder(g, c, now);
    case 'newLover':
      return giveLover(g, c, now);
    case 'isisRevives':
      return chooseReturns(g, c, now);
    case 'amaterasu':
      return skipTonight(g, actor, c, now);
    case 'polestar':
      return declareClaim(g, actor, 'polestar', c, now);
    case 'dyingStar':
      return declareClaim(g, actor, 'dyingstar', c, now);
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
  }
  return null;
}
