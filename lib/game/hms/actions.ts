import type { Game, Command, Player } from '../types.ts';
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
  dayIsUsed,
  knownMarks,
  marksOf,
  spendToday,
  takeDay,
} from '../rules/shared.ts';
import {
  declareClaim,
  dropClaims,
  failsToday,
  holding,
  holdsClaim,
} from '../rules/claims.ts';
import { enqueueDeath, requireNoPendingDeath } from '../rules/night.ts';
import { declare } from '../rules/vengeful.ts';
import { judgeTogether } from './death.ts';
import { chooseCurse, chooseHolder } from './red-tulip.ts';
import { eclipseFalls, eclipsedToday } from './solar-eclipse.ts';
import { chooseReturns } from './isis.ts';
import { giveLover } from './star-crossed.ts';
import { guessEveryRole, stateOf } from './wukong.ts';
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
  const night = g.night + 1;
  const fails = failsToday(g, p, 'amaterasu');
  const who = holding(g, p, 'amaterasu');
  spendToday(g, p, 'amaterasu');
  if (!fails) hms(g).skipNight = night;
  log(
    g,
    fails
      ? `${who}${fails}. Night ${night} goes ahead.`
      : `${p.name} (Amaterasu) skips night ${night}.`,
    now,
  );
  tell(g, p.id, RECORDED, messageCard('Tonight', [words(RECORDED)]), now);
  return RECORDED;
}

/** The Astrophage, or whoever has the ability, ends the day. */
function endDay(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
) {
  const p = actor.host ? stActor(g) : person(g, actor.id);
  requireThat(
    p &&
      (actor.host
        ? p.role === 'astrophage' && !hms(g).stUsed
        : holdsClaim(g, p, 'astrophage')),
    'You cannot end the day.',
  );
  requireThat(isDay(g), 'You can only end the day during the day.');
  requireThat(c.confirm === true, 'Confirm that you want to end the day.');
  requireThat(
    g.players.filter((q) => q.alive && !q.departed).length > 4,
    'Not available with 4 or fewer living players.',
  );
  requireNoPendingDeath(g);
  const fails = !actor.host && !!failsToday(g, p, 'astrophage');
  if (actor.host) hms(g).stUsed = true;
  else spendToday(g, p, 'astrophage');
  if (fails) {
    log(g, `${p.name} tried to end the day early, but is impaired.`, now);
    return 'Nothing happens.';
  }
  // Nominations stop at once; an execution already decided still happens. The
  // announcement never names the Astrophage.
  g.active = null;
  dropClaims(g, now);
  message(g, 'all', 'The day ends early.', now);
  log(g, 'The day ends early.', now, true);
  log(g, `${p.name} (Astrophage) ended the day.`, now);
  return 'END_DAY';
}
/** Whether this player may reap now: the Shinigami as often as they like,
 * Wukong for one of their days. */
export const mayReap = (g: Game, p: Player) =>
  p.alive &&
  (p.role === 'grimreaper' || (p.role === 'wukong' && !dayIsUsed(g, p)));
/** Everyone they marked dies. It is told without naming who did it. */
function reap(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
) {
  const p = actor.host ? stActor(g) : person(g, actor.id);
  requireThat(p && mayReap(g, p), 'You cannot reap.');
  requireThat(
    c.confirm === true,
    'Confirm that you want to kill every marked player.',
  );
  requireThat(isDay(g), 'You can only reap during the day.');
  const marked = [...new Set(marksOf(g, p).map((m) => m.player))];
  requireThat(
    knownMarks(g, p).length || (actor.host && marked.length),
    'No living player is marked.',
  );
  if (p.role === 'wukong') {
    delete stateOf(g, p).marks;
    takeDay(g, p);
  } else {
    for (const q of g.players) q.marked = false;
    delete hms(g).sentMarks;
  }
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
  const names = marked.map((q) => q.name).join(', ');
  log(
    g,
    `${p.name} reaps: ${names || 'nobody, because every mark had failed'}.`,
    now,
  );
  if (!actor.host) return 'You reap your marks.';
  return names
    ? `Reaping ${names}. Resolve the deaths now.`
    : 'Every mark had failed, so nobody dies.';
}

export function celestialAction(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string | null {
  if (c.action === 'hagDeclare') return declare(g, actor, c, now);
  const me = actor.host ? null : person(g, actor.id);
  switch (c.action) {
    case 'astrophage':
      return endDay(g, actor, c, now);
    case 'reap':
      return reap(g, actor, c, now);
    case 'wukongGuess':
      return guessEveryRole(g, actor, c, now);
    case 'eclipseFalls': {
      requireThat(
        eclipsedToday(g).length,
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
