import {
  uuid,
  HMS_ROLES,
  type Game,
  type Player,
  type DeathItem,
  type Command,
} from '../types.ts';
import { person, log, nameOf, requireThat, healthy } from '../engine/shared.ts';
import {
  hms,
  team,
  clean,
  roleName,
  isGood,
  fearUntilDawn,
} from '../rules/shared.ts';
import { enqueueDeath } from '../rules/night.ts';
import { vengefulDied } from '../rules/vengeful.ts';
import { keptByLover, loverLost, LOVER_LIVES } from './star-crossed.ts';
export function prevent(g: Game, d: DeathItem) {
  const v = person(g, d.player);
  // The Eclipse stops every night death of their player tonight.
  const eclipse = hms(g).eclipse;
  if (d.night && eclipse?.target === v.id && eclipse.night === g.night)
    return 'the Eclipse';
  // The Nova saves both living neighbors tonight.
  const nova = hms(g).nova;
  if (d.night && nova?.night === g.night && nova.players.includes(v.id))
    return 'the Nova';
  if (keptByLover(g, v, d)) return LOVER_LIVES;
  if ((v.extraLife ?? 0) > 0) return 'an extra life';
  if (!d.night && isGood(v) && celestialShield(g, v)) return 'the Celestial';
  return '';
}
/** What keeps a player alive, as the Storyteller reads it, where one act may
 * kill whoever does it. */
const KEPT: Record<string, string> = {
  [LOVER_LIVES]: 'their lover was alive',
};
/** Several deaths by one act are judged as things stood before the first. */
export function judgeTogether(g: Game, deaths: readonly DeathItem[]) {
  for (const d of deaths) {
    const kept = KEPT[prevent(g, d)];
    if (kept) d.spare = kept;
  }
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
export function validateTriggers(g: Game, v: Player, d: DeathItem, c: Command) {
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
export function afterKill(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
  now: number,
) {
  const s = hms(g);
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
  loverLost(g, v, now);
  if (v.role === 'moonshiner')
    log(g, 'The Moonshiner died: you may sober up the Fools at any time.', now);
  vengefulDied(g, v, d, now);
}
