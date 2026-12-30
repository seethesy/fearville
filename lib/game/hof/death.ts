// Horrors of Fearville rules. Divine
// Celestials and Horrors of Fearville share the queued engine in hms.ts,
// which calls in here for everything specific to this script.
//
// Key terms (see lib/game/glossary.ts):
//   Fear  — the ability malfunctions, like poison. Basilisk fear lasts that
//           night; Banshee and Monster fear is carried to a later night
//           (Player.fearNight) and applied when it begins.
//   Visit — every ability that chooses a player visits them. Visits are kept
//           for the whole game (Mortician). A Wraith may stay hidden.
//   Save  — a saved player cannot die that night, whatever kills them.
//
// Order of operations for a death (see resolveDeath in hms.ts):
//   1. Prevention: an impaired killer, the Doctor's save (night only), or a
//      condition such as the Hag's "if they are Good".
//   2. The Guardian dies in place of their ward (once per death).
//   3. Death, then triggers: Executioner, Banshee, Hag, Hunter, Monster.
import {
  type Game,
  type Player,
  type Command,
  type DeathItem,
} from '../types.ts';
import { travelerSuffix, winningSide } from '../winner.ts';
import type { TravelerGoal } from '../engine/script.ts';
import {
  requireThat,
  person,
  nameOf,
  log,
  tell,
  healthy,
} from '../engine/shared.ts';
import { messageCard, words } from '../message-card.ts';
import { hms, seats, team, livingNeighbors } from '../rules/shared.ts';
import { enqueueDeath } from '../rules/night.ts';
import { loseTarget } from '../rules/target.ts';
import { clean, roleName } from './shared.ts';
export const savedTonight = (g: Game, id: string) =>
  !!g.hms?.saves?.includes(id);
import { winTraveler } from './traveler.ts';
import { vengefulDied } from '../rules/vengeful.ts';
export { vengefulDied } from '../rules/vengeful.ts';
import { jurorExecution } from './votes.ts';
import { isJester, jesterExecuted } from './jester.ts';
// ---------------------------------------------------------------- deaths

export function hofPrevented(g: Game, d: DeathItem) {
  if (d.spare) return d.spare;
  if (d.night && savedTonight(g, d.player)) return 'the Doctor’s save';
  const pastor = pastorFor(g, d);
  if (pastor) return `the Pastor (${pastor.name})`;
  return '';
}
// The Pastor's living neighbors: the nearest player on each side
// who was alive when the night began, so a death earlier tonight never
// moves the protection to someone else.
export function pastorNeighbors(g: Game, pastor: Player) {
  const dead = hms(g).nightStartDead;
  const s = seats(g);
  const at = s.findIndex((q) => q.id === pastor.id);
  if (at < 0) return [];
  const found: Player[] = [];
  for (const dir of [1, -1])
    for (let i = 1; i < s.length; i++) {
      const q = s[(at + dir * i + s.length * i) % s.length];
      if (q.id === pastor.id) break;
      if (!dead.includes(q.id)) {
        if (!found.includes(q)) found.push(q);
        break;
      }
    }
  return found;
}
// The Pastor who stops this night kill: only kills made by an Evil
// role (a Haunt or Horror). The Hunter's kill, a Guardian dying in their
// ward's place and a Vengeful declaration carry no Evil killer and are never
// blocked. A Pastor alive when the night began protects all night, even if
// killed earlier the same night; a feared or Drunk Pastor does nothing.
export function pastorFor(g: Game, d: DeathItem) {
  if (!d.night || !d.by || !['minion', 'demon'].includes(team(d.by))) return;
  const dead = hms(g).nightStartDead;
  return g.players.find(
    (q) =>
      q.role === 'pastor' &&
      q.id !== d.player &&
      !q.departed &&
      !dead.includes(q.id) &&
      healthy(q) &&
      pastorNeighbors(g, q).some((n) => n.id === d.player),
  );
}
export function guardianFor(g: Game, victim: Player) {
  return g.players.find(
    (q) =>
      q.role === 'guardian' &&
      q.charge === victim.id &&
      q.alive &&
      q.id !== victim.id &&
      healthy(q),
  );
}
// Retired Bodyguard: only on tables saved mid-game.
export function bodyguardFor(g: Game, victim: Player) {
  return g.players.find(
    (q) =>
      q.role === 'bodyguard' && q.alive && !q.departed && q.id !== victim.id,
  );
}
// A night death that triggers the Hunter, when a Haunt is alive to take.
export const hunterTriggers = (g: Game, v: Player, d: DeathItem) =>
  v.role === 'hunter' &&
  d.night &&
  healthy(v) &&
  g.players.some((q) => q.alive && team(q.role) === 'minion');
// A working Monster kill: the Storyteller picks a living neighbor to fear.
export const monsterFearOptions = (g: Game, v: Player, d: DeathItem) =>
  d.by === 'monster' && !d.impaired ? livingNeighbors(g, v) : [];
export function validateHofTriggers(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
) {
  const haunt = clean(c.hunterHaunt);
  if (hunterTriggers(g, v, d))
    requireThat(
      g.players.some(
        (q) => q.id === haunt && q.alive && team(q.role) === 'minion',
      ),
      'Choose a living Haunt for the Hunter.',
    );
  const near = monsterFearOptions(g, v, d);
  if (near.length)
    requireThat(
      near.some((q) => q.id === clean(c.monsterFear)),
      'Choose one of their living neighbors for the Monster to fear.',
    );
}
// After a Horrors of Fearville death.
export function hofAfterKill(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
  now: number,
) {
  const s = hms(g);
  const working = healthy(v);
  if (d.cause === 'execution') {
    (s.executed ??= []).push(v.id);
    for (const q of g.players.filter(
      (q) => q.role === 'executioner' && q.charge === v.id,
    ))
      winTraveler(g, q, now, `${v.name} was executed`);
    jurorExecution(g, v, now);
    if (v.role === 'banshee' && working) {
      const next = g.night + 1;
      for (const q of g.players.filter((q) => team(q.role) === 'townsfolk'))
        q.fearNight = next;
      log(
        g,
        `Banshee executed: every Villager is feared on Night ${next}.`,
        now,
      );
    }
  } else loseTarget(g, v.id);
  if (v.role === 'hag') {
    (s.hag ??= {})[v.id] = working;
    log(
      g,
      `${v.name} (Hag) died and may declare another player to die${working ? '' : ' (impaired: it will not work)'}.`,
      now,
    );
  }
  vengefulDied(g, v, d, now);
  if (v.role === 'hunter' && d.night && working) {
    const haunt = clean(c.hunterHaunt);
    if (haunt) {
      enqueueDeath(g, haunt, 'Hunter', { ready: true, night: true });
      log(g, `Hunter: ${nameOf(g, haunt)} dies too.`, now);
    }
  }
  if (d.by === 'monster' && !d.impaired) {
    const feared = clean(c.monsterFear);
    if (feared && person(g, feared).alive) {
      person(g, feared).fearNight = g.night + 1;
      log(
        g,
        `Monster: ${nameOf(g, feared)} is feared on Night ${g.night + 1}.`,
        now,
      );
    }
  }
  for (const q of g.players.filter(
    (q) => q.role === 'guardian' && q.charge === v.id,
  ))
    log(g, `${q.name}’s ward ${v.name} died.`, now);
  // Last, so that everything else this death does is already done. Fear does
  // not stop it.
  if (d.cause === 'execution' && isJester(v)) jesterExecuted(g, v, now);
}
// ---------------------------------------------------------------- dawn & end

export function hofDawn(g: Game, now: number) {
  const s = hms(g);
  for (const p of g.players) {
    p.feared = false;
    delete p.fracturedTonight;
  }
  // Morning: every Vengeful declaration owed from the night can be made now.
  for (const id of Object.keys(s.hag ?? {}))
    if (g.players.some((p) => p.id === id && p.curse === 'vengeful'))
      (s.owedSince ??= {})[id] = now;
  s.saves = [];
  delete s.wanderer;
  delete s.bodyDouble;
}
/**
 * Every Traveler, and whether they win if the game ends as it stands: their
 * goal is met already, or the end itself meets it. `why` is there for the
 * second kind.
 */
export function travelerGoals(g: Game): TravelerGoal[] {
  const s = hms(g);
  const why = (p: Player) => {
    const ward =
      p.role === 'guardian' && g.players.find((q) => q.id === p.charge);
    if (ward && ward.alive)
      return `their ward ${ward.name} is alive at the end of the game`;
    // Retired Drifter: kept for tables saved mid-game.
    if (p.role === 'drifter' && p.alive) return 'alive at the end of the game';
    // Retired Researcher: kept for tables saved mid-game.
    if (p.role === 'researcher' && s.research?.[p.id]?.correct)
      return 'all three roles were correct';
    return undefined;
  };
  return g.players
    .filter((p) => team(p.role) === 'traveler')
    .map((p) => {
      const met = !!(s.goalsMet ?? s.travelerWins)?.includes(p.id);
      const reason = met ? undefined : why(p);
      return {
        id: p.id,
        name: p.name,
        role: roleName(p.role),
        won: met || !!reason,
        ...(reason && { why: reason }),
        ...(isJester(p) && { alone: true as const }),
      };
    });
}
function tellResearch(g: Game, to: string, correct: boolean, now: number) {
  const text = correct
    ? 'Your declaration was correct about all three players. You win.'
    : 'Your declaration was not correct about all three players.';
  tell(g, to, text, messageCard('Your declaration', [words(text)]), now);
}
// Traveler wins are added to the team result when the game ends, unless the
// Storyteller has named the winning Travelers already.
export function hofFinish(g: Game, now: number) {
  const s = hms(g);
  for (const p of g.players) {
    const r = p.role === 'researcher' && s.research?.[p.id];
    if (r) tellResearch(g, p.id, r.correct, now);
  }
  if (/Travelers?:/.test(g.winner) || winningSide(g.winner) === 'jester')
    return;
  const goals = travelerGoals(g);
  if (!goals.length) return;
  for (const t of goals.filter((t) => t.why))
    winTraveler(
      g,
      g.players.find((p) => p.id === t.id)!,
      now,
      t.why!,
    );
  g.winner += travelerSuffix(goals.filter((t) => t.won));
}
export function hofWinHints(g: Game) {
  const s = g.hms;
  const won = (s?.travelerWins ?? []).map((id) => nameOf(g, id));
  return won.length
    ? [`Travelers who have met their goal: ${won.join(', ')}.`]
    : [];
}
