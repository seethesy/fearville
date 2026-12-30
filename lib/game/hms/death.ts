// What keeps a Divine Celestials player alive, and what a death sets off.
//
// A visit that was sent on is applied when the ability is settled, so a queued
// death already names whom it reached. Then the first of these that applies
// prevents it: the living lover of a Star-crossed player, the Celestial by
// day, an extra life. An ability that a role of older tables has to save
// somebody comes before all three.
import {
  uuid,
  HMS_ROLES,
  type Game,
  type Player,
  type DeathItem,
  type Command,
} from '../types.ts';
import { person, log, nameOf, requireThat, healthy } from '../engine/shared.ts';
import { hms, clean, roleName, fearUntilDawn } from '../rules/shared.ts';
import { enqueueDeath } from '../rules/night.ts';
import { vengefulDied } from '../rules/vengeful.ts';
import { auroraDied, missingNumber } from './aurora.ts';
import {
  CELESTIAL,
  celestialDrunkOptions,
  isWorkingCelestial,
  keptByCelestial,
} from './celestial.ts';
import { isisDied, isisReceives } from './isis.ts';
import { lokiFollows } from './loki.ts';
import { missingList, tulipDeath, tulipDied } from './red-tulip.ts';
import { dropMarks } from './wukong.ts';
import { keptByLover, loverLost, LOVER_LIVES } from './star-crossed.ts';
/** What prevents this death, or nothing. */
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
  if (keptByCelestial(g, v, d)) return CELESTIAL;
  if ((v.extraLife ?? 0) > 0) return 'an extra life';
  return '';
}
/** What keeps a player alive, as the Storyteller reads it, where one act may
 * kill whoever does it. */
const KEPT: Record<string, string> = {
  [LOVER_LIVES]: 'their lover was alive',
  [CELESTIAL]: 'the Celestial was alive',
};
/** Several deaths by one act are judged as things stood before the first. */
export function judgeTogether(g: Game, deaths: readonly DeathItem[]) {
  for (const d of deaths) {
    d.act = deaths[0].id;
    const kept = KEPT[prevent(g, d)];
    if (kept) d.spare = kept;
  }
}
// Players an executed Red Giant may fear.
export function redGiantOptions(g: Game, v: Player) {
  return g.players.filter((q) => q.id !== v.id && q.alive && !q.departed);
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
  if (tulipDeath(g, v, d) === 'fails')
    requireThat(!missingList(c), missingList(c));
  requireThat(!missingNumber(g, v, d, c), missingNumber(g, v, d, c));
  const drunk = clean(c.celestialDrunk);
  if (d.cause === 'execution' && isWorkingCelestial(g, v)) {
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
        enqueueDeath(g, m, 'Constellation link', { ready: true, act: d.id });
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
  if (d.cause === 'execution' && isWorkingCelestial(g, v)) {
    // Nobody is told, the new Drunk included.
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
  judgeTogether(g, isisDied(g, v, d, now));
  isisReceives(g, v, d, now);
  loverLost(g, v, now);
  lokiFollows(g, v, now);
  tulipDied(g, v, d, c, now);
  auroraDied(g, v, d, c, now);
  dropMarks(g, v.id);
  if (v.role === 'moonshiner')
    log(g, 'The Moonshiner died: you may sober up the Fools at any time.', now);
  vengefulDied(g, v, d, now);
}
