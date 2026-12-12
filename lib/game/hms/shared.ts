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
  isCelestialsScript,
  type Game,
  type Player,
  type Command,
  type HmsState,
} from '../types.ts';
import { requireThat, person, healthy, evil } from '../engine.ts';
import { checkedAlignment } from '../hof/shared.ts';
import { hardRule, type Verdict } from '../eligibility.ts';
// The queued engine: Divine Celestials and Horrors of Fearville share
// night tasks with player choices, visits, the death queue and dawn changes.
// isMoon is Divine Celestials only.
export const isHms = (g: Game) =>
  isCelestialsScript(g.script) ||
  g.script === 'horrors' ||
  g.script === 'horrorsPlus';
export const isMoon = (g: Game) => isCelestialsScript(g.script);
// FEAR-99: feared now and until the dawn after night `until` (tonight by
// default).
export function fearUntilDawn(g: Game, p: Player, until = g.night) {
  p.poisoned = true;
  (hms(g).fearUntilDawn ??= []).push({ player: p.id, night: until });
}
export const fearedToDawn = (g: Game, p: Player, night: number) =>
  !!g.hms?.fearUntilDawn?.some((e) => e.player === p.id && e.night >= night);
// FEAR-99: the Werewolf kills up to 2 at 8-10 players and up to 3 at 11 or
// more, by the starting player count.
export const werewolfCap = (g: Game) => (g.players.length >= 11 ? 3 : 2);
export const ST = 'storyteller';
export function hms(g: Game): HmsState {
  g.hms ??= {
    visits: [],
    nightStartDead: [],
    deathQueue: [],
    dawnChanges: [],
    stargazer: {},
    astrologist: {},
    questions: {},
  };
  return g.hms;
}
export type Task = {
  key: string;
  role: string;
  player: string;
  name: string;
  done: boolean;
};
// The character whose night slot a player takes. A Lost Soul acts as a
// hidden Villager; the Drunk, Dazed and Moonshiner Fools act as their shown
// Villager.
export const actsAs = (p: Player) => p.acts || p.shown || p.role;
export const team = (id: string) => role(id)?.team ?? '';
export const isGood = (p: Player) => !evil(p);
// Every alignment check: a Sinful Villager registers as Evil (FEAR-33,
// FEAR-88). Their team and win condition don't change.
export const registersEvil = (g: Game, p: Player) =>
  checkedAlignment(g, p) === 'evil';
export const roleName = (id: string) => role(id)?.name ?? id;
// FEAR-65: abilities whose chosen players must be living, or dead. Matches
// the player's own choice rules (choiceSpec) on life; the Storyteller's night
// task greys out the others and hmsResolve refuses them with the same reason.
// A hard rule: the Storyteller override never unlocks it.
export const TARGET_LIFE: Record<string, 'living' | 'dead'> = {
  // Divine Celestials (FEAR-89 to FEAR-100)
  stargazer: 'living',
  eclipse: 'living',
  nova: 'living',
  sunspot: 'living',
  blackhole: 'living',
  illomen: 'living',
  quasar: 'living',
  oracle: 'dead',
  halo: 'living',
  comet: 'living',
  supernova: 'living',
  miasma: 'living',
  grimreaper: 'living',
  werewolf: 'living',
  nightmare: 'living',
  nightmareRedirect: 'living',
  nightmareRuling: 'living',
  medium: 'dead',
  gravedigger: 'dead',
  priest: 'dead',
  necromancer: 'dead',
  // Horrors of Fearville
  basilisk: 'living',
  lostwanderer: 'living',
  doctor: 'living',
  watchman: 'living',
  monster: 'living',
  wraith: 'living',
  mortician: 'dead',
  apothecary: 'living',
  tracker: 'living',
  bodydouble: 'living',
  exorcist: 'living',
  hexer: 'living',
  succubus: 'living',
  ghoul: 'living',
  hofmedium: 'dead',
};
/** Why this ability can't choose the player, or null. */
export function targetLifeVerdict(ability: string, p: Player): Verdict {
  const need = TARGET_LIFE[ability];
  if (!need) return null;
  if (p.departed) return hardRule(`${p.name} has left the table.`);
  if (need === 'living' && !p.publicAlive)
    return hardRule(`${p.name} is dead. This ability needs a living player.`);
  if (need === 'dead' && p.publicAlive)
    return hardRule(`${p.name} is alive. This ability needs a dead player.`);
  return null;
}
// Abilities that choose players. These are "visits" and can be redirected by
// the Dazed or the Nightmare.
export const TARGETING = [
  'stargazer',
  'medium',
  'gravedigger',
  'priest',
  'necromancer',
  'miasma',
  'grimreaper',
  'werewolf',
  'nightmare',
  'eclipse', // FEAR-92
  // FEAR-93
  'sunspot',
  'blackhole',
  'illomen',
  // FEAR-91
  'quasar',
  'oracle',
  'halo',
  'comet',
  'supernova', // FEAR-100
  // Horrors of Fearville
  'basilisk',
  'lostwanderer',
  'doctor',
  'monster',
  'wraith',
  'detective',
  'judge',
  'watchman',
  'mortician',
  'apothecary',
  'tracker',
  'psychic',
  'hofmedium',
  'bodydouble',
  // FEAR-42
  'succubus',
  'ghoul',
  'exorcist',
  'hexer',
];
// FEAR-98: the active night information and protection abilities of
// Villagers. The Medium can restore one of these to a dead Villager for a
// night; not starting, passive, death-triggered, day, revival,
// transformation or Medium abilities.
export const GRANTABLE = [
  'astrologist',
  'insomniac',
  'quasar',
  'oracle',
  'halo',
  'comet',
  'eclipse',
  'nova',
];
// FEAR-98: abilities a Gravedigger can adopt: the Medium's list plus active
// day abilities.
export const COPYABLE = [...GRANTABLE, 'polestar'];
export const ONCE = ['gravedigger', 'priest', 'necromancer', 'medium'];
// FEAR-98: a Gravedigger's adopted ability shares the source player's
// limited uses, so that player holds the ledger for it.
export function usageHolder(g: Game, p: Player, r: string): Player {
  if (p.copy?.role !== r || actsAs(p) === r) return p;
  return g.players.find((q) => q.id === p.copy!.from) ?? p;
}
// The Ghoul (FEAR-42) kills a second player after a day with no execution
// (a tie or a Magistrate's pardon included). g.execution holds the day's
// execution until dawn.
// The Stargazer visits only on night 1; after that they learn who visits the
// watched player (FEAR-89). The Astrologist is shown a role, no choice.
// FEAR-100: a Supernova whose second kill is spent (`p.used`) picks one.
export const targetCount = (r: string, g: Game, p?: Player | null) =>
  r === 'supernova'
    ? p?.used
      ? 1
      : 2
    : r === 'stargazer'
      ? g.night === 1
        ? 1
        : 0
      : r === 'detective' || r === 'judge'
        ? 2
        : r === 'werewolf'
          ? g.night % 3 === 0
            ? isMoon(g)
              ? werewolfCap(g)
              : 3
            : 0
          : ['insomniac', 'astronaut', 'prophet', 'dreameater'].includes(r)
            ? 0
            : TARGETING.includes(r) || r === 'nightmareRedirect'
              ? r === 'ghoul' && !g.execution
                ? 2
                : 1
              : 0;
// The Storyteller's own seat once a Zealot grants them an ability. It cannot
// be targeted and never appears in the player list.
export function stActor(g: Game): Player | null {
  const r = g.hms?.stRole;
  if (!r) return null;
  return {
    id: ST,
    name: 'Storyteller',
    seat: 0,
    role: r,
    shown: r,
    alive: true,
    publicAlive: true,
    ghost: true,
    poisoned: false,
    protected: false,
    master: '',
    used: !!g.hms?.stUsed,
    nightDeath: 0,
    notes: '',
  };
}
export const actorOf = (g: Game, id: string) =>
  id === ST ? stActor(g)! : person(g, id);
export const ok = (p: Player) => p.id === ST || healthy(p);
export function seats(g: Game) {
  return g.players.filter((p) => !p.departed).sort((a, b) => a.seat - b.seat);
}
// Nearest living neighbors in seat order (one each way).
export function livingNeighbors(g: Game, p: Player) {
  // Divine Celestials (FEAR-97): a living neighbor is an immediately
  // adjacent seat held by a living player; dead seats are not skipped.
  if (isMoon(g)) return seatNeighbors(g, p).filter((q) => q.alive);
  const s = seats(g);
  const at = s.findIndex((q) => q.id === p.id);
  if (at < 0) return [];
  const found: Player[] = [];
  for (const dir of [1, -1]) {
    for (let i = 1; i < s.length; i++) {
      const q = s[(at + dir * i + s.length * i) % s.length];
      if (q.id === p.id) break;
      if (q.alive) {
        if (!found.includes(q)) found.push(q);
        break;
      }
    }
  }
  return found;
}
export function seatNeighbors(g: Game, p: Player) {
  const s = seats(g);
  const at = s.findIndex((q) => q.id === p.id);
  if (at < 0 || s.length < 2) return [];
  return [
    ...new Set([s[(at + 1) % s.length], s[(at - 1 + s.length) % s.length]]),
  ];
}
// Seats to the nearest player who registers as Evil, counted the short way
// round. A Sinful Villager registers as Evil (FEAR-88).
export function evilDistance(g: Game, p: Player) {
  const s = seats(g);
  const at = s.findIndex((q) => q.id === p.id);
  let best = Infinity;
  s.forEach((q, i) => {
    if (q.id === p.id || !registersEvil(g, q)) return;
    const d = Math.abs(i - at);
    best = Math.min(best, d, s.length - d);
  });
  return best;
}
// FEAR-89: Villager roles in play the Astrologist may still be shown: not
// their own, and not shown on an earlier night.
export function astrologistOptions(g: Game, p: Player) {
  const shown = hms(g).astrologist[p.id] ?? [];
  return [
    ...new Set(
      g.players
        .filter((q) => !q.departed && team(q.role) === 'townsfolk')
        .map((q) => q.role),
    ),
  ].filter((r) => r !== p.role && !shown.includes(r));
}
// FEAR-89: the names of tonight's visitors to the player a Stargazer
// watches. Hidden visits stay hidden.
export function stargazerVisitors(g: Game, p: Player) {
  const s = hms(g);
  const watched = s.stargazer[p.id];
  if (!watched) return null;
  return [
    ...new Set(
      s.visits
        .filter((v) => v.to === watched && v.from !== watched && !v.hidden)
        .map((v) =>
          v.from === ST ? 'an unseen visitor' : person(g, v.from).name,
        ),
    ),
  ];
}
// FEAR-90: Grim Reaper marks held: living marked players plus tonight's
// marks, which take effect at dawn.
export function heldMarks(g: Game) {
  const pending = hms(g).pendingMarks ?? [];
  return g.players.filter(
    (p) => p.alive && !p.departed && (p.marked || pending.includes(p.id)),
  ).length;
}
// FEAR-90: where the Nightmare sends the haunted player's visit tonight.
export function nightmareRedirect(g: Game) {
  const s = hms(g);
  return s.nightmareRedirectTarget &&
    (s.nightmareRedirectNight ?? g.night) === g.night
    ? s.nightmareRedirectTarget
    : '';
}
// FEAR-91: a Quasar reads a Villager unless they register as Evil (Sinful).
// FEAR-97: the Quasar checks the actual role type, so a Sinful Villager is
// still a Villager.
export const readsVillager = (_g: Game, p: Player) =>
  team(p.role) === 'townsfolk';
// FEAR-92: the player the Polestar shielded from execution today.
export const polestarShielded = (g: Game) =>
  g.hms?.polestar?.day === g.day ? g.hms.polestar.target : '';
export function clean(x: unknown, max = 500) {
  return (typeof x === 'string' || typeof x === 'number' ? String(x) : '')
    .trim()
    .slice(0, max);
}
export const overridden = (c: Command) => !!c.override;
export function enforce(condition: unknown, text: string, c: Command) {
  requireThat(
    condition || overridden(c),
    text + ' Use a Storyteller override if needed.',
  );
}
