import { refreshedInfoRoles } from '../../rite/engine.ts';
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
  role,
  HMS_FIRST,
  HMS_OTHER,
  type Game,
  type Player,
} from '../types.ts';
import { isHof, hofTasks, hofActs } from '../hof.ts';
import { nameOf } from '../engine.ts';
import {
  type Task,
  ST,
  hms,
  ONCE,
  GRANTABLE,
  usageHolder,
  livingNeighbors,
  stActor,
  seats,
  heldMarks,
} from './shared.ts';
// ---------------------------------------------------------------- tasks

export function taskFor(r: string, p: Player, done: string[]): Task {
  return {
    key: r + ':' + p.id,
    role: r,
    player: p.id,
    name:
      (p.id === ST ? 'Storyteller (Zealot)' : role(r)?.name + ' · ' + p.name) +
      (p.role === 'lostsoul' && p.acts === r ? ' (Lost Soul)' : ''),
    done: done.includes(r + ':' + p.id),
  };
}
export function canAct(g: Game, p: Player, r: string) {
  const s = hms(g);
  // An adopted ability's limited uses are the source player's.
  const u = usageHolder(g, p, r);
  if (ONCE.includes(r) && p.used) return false;
  if ((ONCE.includes(r) || r === 'medium') && !s.nightStartDead.length)
    return false;
  // The Werewolf acts only on full moons (nights 3, 6, 9...).
  if (r === 'werewolf') return p.alive && g.night % 3 === 0;
  // A Grim Reaper holding 3 marks can't mark again, nor when
  // every other living player is already marked.
  if (
    r === 'grimreaper' &&
    !g.done.includes(r + ':' + p.id) &&
    (heldMarks(g) >= 3 ||
      !g.players.some(
        (q) => q.alive && !q.departed && q.id !== p.id && !q.marked,
      ))
  )
    return false;
  // Two Quasar checks, one Comet, the Oracle from night 2 when
  // someone is dead.
  if (r === 'quasar' && (u.uses ?? 0) >= 2) return false;
  if (r === 'comet' && u.used) return false;
  if (r === 'oracle' && (g.night < 2 || !s.nightStartDead.length)) return false;
  if (r === 'eclipse' && g.night < 2) return false;
  if (r === 'dreameater' && g.night < 2) return false;
  if (r === 'nova' && (g.night < 2 || u.used)) return false;
  // A Sunspot with both adjacent seats dead has no valid target.
  if (
    r === 'sunspot' &&
    !g.done.includes(r + ':' + p.id) &&
    !livingNeighbors(g, p).length
  )
    return false;
  if (r === 'illomen' && p.used) return false;
  // The Astrologist learns on the first 5 nights only.
  if (r === 'astrologist' && g.night > 5) return false;
  if (p.alive) return true;
  return (
    s.medium?.night === g.night &&
    s.medium.target === p.id &&
    GRANTABLE.includes(r)
  );
}
export function hmsTasks(g: Game): Task[] {
  if (isHof(g)) return hofTasks(g);
  const s = hms(g);
  const order =
    g.night === 1 ? HMS_FIRST : [...refreshedInfoRoles(g), ...HMS_OTHER];
  const st = stActor(g);
  const out: Task[] = [];
  const special = (key: string, name: string, player = '') =>
    out.push({
      key,
      role: key.split(':')[0],
      player,
      name,
      done: g.done.includes(key),
    });
  // Each Fractured player learns tonight's role before any step, a dead one
  // the Medium reached tonight included.
  const reached = (p: Player) =>
    s.medium?.night === g.night && s.medium.target === p.id;
  for (const p of seats(g))
    if (p.curse === 'fractured' && p.fractured && (p.alive || reached(p)))
      special('fractured:' + p.id, 'Fractured · ' + p.name, p.id);
  for (const r of order) {
    if (r === 'minioninfo' || r === 'demoninfo') {
      if (g.players.length >= 7)
        special(
          r,
          r === 'minioninfo' ? 'Haunt introductions' : 'Horror introductions',
        );
      continue;
    }
    if (r === 'plague') {
      if (
        s.infected &&
        s.infected.night === g.night - 1 &&
        g.players.some((p) => p.id === s.infected!.target && p.alive)
      )
        special('plague', 'Plague · ' + nameOf(g, s.infected.target));
      continue;
    }
    if (r === 'nightmare' || r === 'nightmarediscovery') {
      // An executed Nightmare picks a player until they find one
      // who picks players at night, then may redirect that player's visit
      // once on a later night. The redirect comes before anyone
      // visits; the discovery after the Ill Omen.
      const n = s.nightmare;
      const nightmare = n && g.players.find((p) => p.id === n.player);
      if (
        n &&
        nightmare &&
        !nightmare.departed &&
        (r === 'nightmarediscovery'
          ? !n.bound
          : !!n.bound && !n.used && g.night > (n.night ?? 0))
      )
        special(
          'nightmare:' + n.player,
          'Nightmare · ' + nameOf(g, n.player),
          n.player,
        );
      continue;
    }
    if (r === 'deaths') {
      if (s.deathQueue.some((d) => d.night) || g.done.includes('deaths'))
        special('deaths', 'Resolve night deaths');
      continue;
    }
    // A Fractured player acts only once told tonight's role (hofActs). A
    // Gravedigger's adopted ability acts in its own slot.
    for (const p of seats(g))
      if (
        (hofActs(p) === r || (p.copy?.role === r && p.alive)) &&
        canAct(g, p, r)
      )
        out.push(taskFor(r, p, g.done));
    if (
      st &&
      st.role === r &&
      g.night > (s.stNight ?? 0) &&
      (!ONCE.includes(r) || !s.stUsed)
    )
      out.push(taskFor(r, st, g.done));
  }
  return out;
}
