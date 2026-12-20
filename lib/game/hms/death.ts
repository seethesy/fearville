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
import {
  uuid,
  HMS_ROLES,
  type Game,
  type Player,
  type Command,
  type DeathItem,
} from '../types.ts';
import {
  isHof,
  hofPrevented,
  guardianFor,
  bodyguardFor,
  validateHofTriggers,
  hofAfterKill,
  vengefulDied,
} from '../hof.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  message,
  healthy,
} from '../engine.ts';
import {
  livingNeighbors,
  isGood,
  hms,
  fearUntilDawn,
  clean,
  enforce,
  team,
  roleName,
} from './shared.ts';
import { pendingDeath, enqueueDeath } from './night.ts';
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
  if (isHof(g)) return hofPrevented(g, d);
  // The Eclipse stops every night death of their player tonight.
  const eclipse = hms(g).eclipse;
  if (d.night && eclipse?.target === v.id && eclipse.night === g.night)
    return 'the Eclipse';
  // The Nova saves both living neighbors tonight.
  const nova = hms(g).nova;
  if (d.night && nova?.night === g.night && nova.players.includes(v.id))
    return 'the Nova';
  if ((v.extraLife ?? 0) > 0) return 'an extra life';
  if (!d.night && isGood(v) && celestialShield(g, v)) return 'the Celestial';
  return '';
}
// A living, healthy Celestial saves the first other Good player who
// would die by day, once per game (the Celestial's `used`).
export function celestialShield(g: Game, v: Player) {
  return g.players.find(
    (q) =>
      q.role === 'celestial' &&
      q.id !== v.id &&
      q.alive &&
      healthy(q) &&
      !q.used,
  );
}
// The Priest never returns themselves.
// Players an executed Red Giant may fear.
export function redGiantOptions(g: Game, v: Player) {
  return g.players.filter((q) => q.id !== v.id && q.alive && !q.departed);
}
// Villagers an executed Celestial may make Drunk: uncursed, alive.
export function celestialDrunkOptions(g: Game, v: Player) {
  return g.players.filter(
    (q) =>
      q.id !== v.id &&
      q.alive &&
      !q.departed &&
      team(q.role) === 'townsfolk' &&
      !q.curse,
  );
}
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
      const shield = celestialShield(g, v)!;
      shield.used = true;
      log(g, `The Celestial’s shield saves ${v.name}; it is now spent.`, now);
    }
    remove();
    log(
      g,
      `${v.name} survives (${d.cause}; ${reason || 'Storyteller ruling'}).`,
      now,
    );
    return `${v.name} does not die.`;
  }
  // Horrors of Fearville: the Guardian dies in place of their ward.
  const guardian =
    isHof(g) && !d.redirected && c.guardian !== false
      ? guardianFor(g, v)
      : undefined;
  if (guardian) {
    remove();
    enqueueDeath(
      g,
      guardian.id,
      `${d.cause}, the Guardian took ${v.name}’s place`,
      { ready: true, night: d.night, redirected: true },
      true,
    );
    log(g, `Guardian ${guardian.name} dies in place of ${v.name}.`, now);
    return `The Guardian dies in place of ${v.name}. Resolve it next.`;
  }
  if (isHof(g) && d.night && !d.redirected && v.role !== 'bodyguard') {
    if (!d.bodyguard) {
      const bodyguard = bodyguardFor(g, v);
      if (bodyguard) {
        d.bodyguard = { player: bodyguard.id };
        message(
          g,
          bodyguard.id,
          `${v.name} will die tonight. You may die in their place.`,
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
  } else validateTriggers(g, v, d, c);
  if (weaver && to) {
    const next = person(g, to);
    weaver.used = true;
    remove();
    enqueueDeath(
      g,
      next.id,
      d.cause + ', redirected by the Fateweaver',
      { ready: true, night: d.night, redirected: true },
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
  // The Vigilante's declared target died of the declaration itself.
  const declared = s.declaredKill;
  if (declared?.target === v.id && !d.redirected && !d.night)
    declared.died = ['Vigilante', 'a declaration'].includes(d.cause);
  return `${v.name} dies (${d.cause}).${d.night ? ' Night deaths stay private until dawn.' : ''}`;
}
export function validateTriggers(g: Game, v: Player, d: DeathItem, c: Command) {
  if (isHof(g)) return validateHofTriggers(g, v, d, c);
  if (v.role === 'zealot')
    requireThat(
      HMS_ROLES.some((r) => r.id === clean(c.zealotRole)),
      'Choose the ability the Zealot grants the Storyteller.',
    );
  // An executed Red Giant's private pick, another living player.
  if (v.role === 'redgiant' && d.cause === 'execution' && healthy(v)) {
    const pick = clean(c.redGiantFear);
    requireThat(
      pick
        ? redGiantOptions(g, v).some((q) => q.id === pick)
        : !redGiantOptions(g, v).length,
      'Choose the living player the Red Giant fears.',
    );
  }
  const drunk = clean(c.celestialDrunk);
  if (v.role === 'celestial' && d.cause === 'execution' && healthy(v)) {
    const options = celestialDrunkOptions(g, v);
    requireThat(
      drunk ? options.some((q) => q.id === drunk) : !options.length,
      'Choose an uncursed Villager to become Drunk.',
    );
  }
}
export function kill(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
  now: number,
) {
  const s = hms(g);
  v.alive = false;
  v.marked = false;
  v.nightDeath = g.phase === 'night' ? g.night : 0;
  if (g.phase !== 'night') v.publicAlive = false;
  if (d.cause === 'execution') v.executed = true;
  log(g, `${v.name} died (${d.cause}).`, now, g.phase !== 'night');
  // Constellation link
  const con = s.constellation;
  if (con?.linked && con.members.includes(v.id))
    for (const m of con.members)
      if (m !== v.id && c['link_' + m] === true && person(g, m).alive)
        enqueueDeath(g, m, 'Constellation link', { ready: true });
  // The Zealot's death always grants the Storyteller an ability, even drunk.
  if (v.role === 'zealot') {
    const granted = clean(c.zealotRole);
    requireThat(
      HMS_ROLES.some((r) => r.id === granted),
      'Choose the ability the Zealot grants the Storyteller.',
    );
    s.stRole = granted;
    s.stUsed = false;
    s.stNight = g.night;
    log(
      g,
      `The Storyteller gains the ${roleName(granted)} ability (Zealot).`,
      now,
    );
  }
  if (v.role === 'celestial' && d.cause === 'execution' && healthy(v)) {
    // One uncursed Villager the Storyteller picks gets
    // the Drunk curse. Nobody else is feared.
    const drunk = clean(c.celestialDrunk);
    if (drunk) person(g, drunk).curse = 'drunk';
    log(
      g,
      `Celestial executed: ${drunk ? nameOf(g, drunk) + ' is now Drunk.' : 'no uncursed Villager is left to make Drunk.'}`,
      now,
    );
  }
  // The Guardian Angel's ward returns once, at the next dawn (after
  // a night death, or the start of the next day after an execution), with
  // their role, alignment and curse. An Angel alive when the night began
  // still works for a ward who dies that night, even if the Angel died first,
  // as the Horrors Pastor does.
  const startedNight = (q: Player) =>
    !!d.night &&
    g.phase === 'night' &&
    !q.departed &&
    !s.nightStartDead.includes(q.id);
  const angel = g.players.find(
    (q) =>
      q.role === 'guardianangel' &&
      q.charge === v.id &&
      q.id !== v.id &&
      (q.alive || startedNight(q)) &&
      healthy(q) &&
      !q.used,
  );
  if (angel) {
    angel.used = true;
    s.dawnChanges.push({
      id: uuid(),
      kind: 'revive',
      player: v.id,
      role: v.role,
      by: angel.id,
    });
    log(g, `${v.name} returns at the next dawn (Guardian Angel).`, now);
  }
  // An executed Nightmare's ability works only if they are not impaired,
  // like the Celestial's and the Red Giant's.
  if (v.role === 'nightmare' && d.cause === 'execution') {
    if (healthy(v)) s.nightmare = { player: v.id, bound: '', used: false };
    else log(g, 'Nightmare executed while impaired: no ability.', now);
  }
  // An executed Red Giant fears their pick for the rest of the
  // day and the following night, until the next dawn.
  const giant = clean(c.redGiantFear);
  if (v.role === 'redgiant' && d.cause === 'execution' && giant) {
    if (healthy(v)) fearUntilDawn(g, person(g, giant), g.night + 1);
    log(
      g,
      `Red Giant executed: ${nameOf(g, giant)} ${healthy(v) ? 'is feared until the next dawn' : 'is not feared (impaired)'}.`,
      now,
    );
  }
  if (v.role === 'moonshiner')
    log(g, 'The Moonshiner died: you may sober up the Fools at any time.', now);
  if (isHof(g)) hofAfterKill(g, v, d, c, now);
  else vengefulDied(g, v, d, now);
}
