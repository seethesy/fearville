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
import { HMS_FIRST, HMS_OTHER, type Game, type Player } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import {
  type Task,
  taskFor,
  hofActs,
  hms,
  knownMark,
  ONCE,
  GRANTABLE,
  usageHolder,
  livingNeighbors,
  stActor,
  seats,
  startsTonight,
  team,
} from '../rules/shared.ts';
import { mayPull } from './black-hole.ts';
import { horrorWaits } from './horror-wait.ts';
import { spent } from './quasar.ts';
import { lokiChooses } from './loki.ts';
import { learnsLover } from './star-crossed.ts';
import { listTask, roundOf } from './vayu.ts';
import { wukongSteps } from './wukong.ts';
// ---------------------------------------------------------------- tasks

export function canAct(g: Game, p: Player, r: string) {
  const s = hms(g);
  // An adopted ability's limited uses are the source player's.
  const u = usageHolder(g, p, r);
  if (ONCE.includes(r) && p.used) return false;
  if (team(r) === 'demon' && horrorWaits(g)) return false;
  if ((ONCE.includes(r) || r === 'medium') && !s.nightStartDead.length)
    return false;
  // The Werewolf acts only on full moons (nights 3, 6, 9...).
  if (r === 'werewolf') return p.alive && g.night % 3 === 0;
  // With every other living player marked there is nobody left to visit.
  if (
    r === 'grimreaper' &&
    !g.done.includes(r + ':' + p.id) &&
    !g.players.some(
      (q) => q.alive && !q.departed && q.id !== p.id && !knownMark(g, p, q.id),
    )
  )
    return false;
  // One prophecy, one Quasar, one Comet.
  if (r === 'quasar' && spent(u)) return false;
  if (['comet', 'prophet'].includes(r) && u.used) return false;
  // Chosen once: on Night 1, or the first night of a later Black Hole.
  if (r === 'blackhole' && !g.done.includes(r + ':' + p.id) && !mayPull(g, p))
    return false;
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
  if (r === 'starcrossed' && !learnsLover(g, p)) return false;
  if (r === 'loki' && !lokiChooses(g, p)) return false;
  if (p.alive) return true;
  return (
    s.medium?.night === g.night &&
    s.medium.target === p.id &&
    GRANTABLE.includes(r)
  );
}
/** Who learns tonight what their role learns only on a first night. */
const startOnly = (g: Game) =>
  g.night === 1
    ? []
    : g.players.filter(
        (p) =>
          startsTonight(g, p) &&
          HMS_FIRST.includes(p.role) &&
          !HMS_OTHER.includes(p.role),
      );
export function hmsTasks(g: Game): Task[] {
  const s = hms(g);
  // A role somebody got this morning has its first night now. One with no slot
  // on later nights acts before the others.
  const late = startOnly(g);
  const again = refreshedInfoRoles(g);
  const order =
    g.night === 1
      ? HMS_FIRST
      : [
          ...again,
          ...late.map((p) => p.role).filter((r) => !again.includes(r)),
          ...HMS_OTHER,
        ];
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
  for (const [at, r] of order.entries()) {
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
    // Wukong's own step, and the abilities it opened for tonight.
    out.push(...wukongSteps(g, order, at));
    if (r === 'wukong') continue;
    // A Fractured player acts only once told tonight's role (hofActs). A
    // Gravedigger's adopted ability acts in its own slot.
    // A Vayu whose ability fails is shown what the Storyteller picks.
    if (r === 'vayu')
      for (const p of seats(g))
        if (roundOf(g, p)?.fails)
          out.push({
            key: listTask(p),
            role: r,
            player: p.id,
            name: 'Vayu’s visitors · ' + p.name,
            done: g.done.includes(listTask(p)),
          });
    for (const p of seats(g))
      if (
        (hofActs(p) === r || (p.copy?.role === r && p.alive)) &&
        (HMS_OTHER.includes(r) ||
          g.night === 1 ||
          again.includes(r) ||
          late.includes(p)) &&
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
