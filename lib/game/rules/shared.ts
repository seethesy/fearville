import {
  role,
  isCelestialsScript,
  type Game,
  type Player,
  type Claim,
  type Command,
  type DeclarationKind,
  type HmsState,
} from '../types.ts';
import { requireThat, person, healthy, alignment } from '../engine/shared.ts';
import { checkedAlignment } from './identity.ts';
import { hardRule, type Verdict } from '../eligibility.ts';
// The queued engine: Divine Celestials and Horrors of Fearville share
// night tasks with player choices, visits, the death queue and dawn changes.
// isMoon is Divine Celestials only.
export const isHms = (g: Game) =>
  isCelestialsScript(g.script) ||
  g.script === 'horrors' ||
  g.script === 'horrorsPlus';
export const isMoon = (g: Game) => isCelestialsScript(g.script);
// Feared now and until the dawn after night `until` (tonight by
// default).
export function fearUntilDawn(g: Game, p: Player, until = g.night) {
  p.poisoned = true;
  (hms(g).fearUntilDawn ??= []).push({ player: p.id, night: until });
}
export const fearedToDawn = (g: Game, p: Player, night: number) =>
  !!g.hms?.fearUntilDawn?.some((e) => e.player === p.id && e.night >= night);
/** Keep that `p` declared this to the whole table today. */
export function noteDeclaration(
  g: Game,
  p: Player,
  what: DeclarationKind,
  target?: string,
) {
  (hms(g).declared ??= {})[p.id] = { day: g.day, what, target };
}
/**
 * The public declarations that wait for a ruling, in the order they were
 * made. A table saved before `claims` held them may still have one of each
 * kind, from a player who had the role: those spent the ability already.
 */
export function waitingClaims(g: Game): Claim[] {
  const s = g.hms;
  const saved = (['magistrate', 'vigilante'] as const).flatMap((role) => {
    const c = s?.[role];
    return c
      ? [{ ...c, id: `${role}:${c.player}`, role, spent: true as const }]
      : [];
  });
  return [...saved, ...(s?.claims ?? [])];
}
/** Nobody is executed, and no day ends, while a declaration waits: it may be
 * a pardon, or change who lives. */
export function requireNoWaitingClaim(g: Game) {
  requireThat(!waitingClaims(g).length, WAITING_CLAIM);
}
/** Declarations belong to the day they were made on. */
export function forgetClaims(g: Game) {
  const s = hms(g);
  delete s.claims;
  delete s.vigilante;
  delete s.magistrate;
}
export const WAITING_CLAIM = 'Rule on the waiting declaration first.';
// The Werewolf kills up to 2 at 8-10 players and up to 3 at 11 or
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
export const isGood = (p: Player) => alignment(p) === 'good';
// Every alignment check: a Sinful Villager registers as Evil. Their team and
// win condition don't change.
export const registersEvil = (g: Game, p: Player) =>
  checkedAlignment(g, p) === 'evil';
export const roleName = (id: string) => role(id)?.name ?? id;
// Abilities whose chosen players must be living, or dead. Matches
// the player's own choice rules (choiceSpec) on life; the Storyteller's night
// task greys out the others and hmsResolve refuses them with the same reason.
// A hard rule: the Storyteller override never unlocks it.
export const TARGET_LIFE: Record<string, 'living' | 'dead'> = {
  // Divine Celestials
  stargazer: 'living',
  eclipse: 'living',
  nova: 'living',
  sunspot: 'living',
  blackhole: 'living',
  phobos: 'living',
  illomen: 'living',
  halo: 'living',
  comet: 'living',
  supernova: 'living',
  miasma: 'living',
  grimreaper: 'living',
  solareclipse: 'living',
  werewolf: 'living',
  nightmare: 'living',
  nightmareRedirect: 'living',
  nightmareRuling: 'living',
  medium: 'dead',
  gravedigger: 'dead',
  loki: 'dead',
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
/** Whether a night task may choose nobody: its player keeps the ability. */
export const mayPass = (g: Game, r: string) =>
  (r === 'nightmare' && !!hms(g).nightmare?.bound) ||
  (r === 'grimreaper' && freeMarks(g).length > 0) ||
  [
    'gravedigger',
    'priest',
    'necromancer',
    'medium',
    'exorcist',
    'hexer',
    'comet',
    'illomen',
    'mortician',
  ].includes(r);
// Abilities that choose players. These are "visits" and can be redirected by
// the Dazed or the Nightmare.
export const TARGETING = [
  'stargazer',
  'medium',
  'gravedigger',
  'priest',
  'necromancer',
  'loki',
  'miasma',
  'grimreaper',
  'solareclipse',
  'werewolf',
  'nightmare',
  'eclipse',
  'sunspot',
  'phobos',
  'illomen',
  'halo',
  'comet',
  'supernova',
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
  'succubus',
  'ghoul',
  'exorcist',
  'hexer',
];
// The active night information and protection abilities of
// Villagers. The Medium can restore one of these to a dead Villager for a
// night; not starting, passive, death-triggered, day, revival,
// transformation or Medium abilities.
export const GRANTABLE = [
  'astrologist',
  'insomniac',
  'prophet',
  'quasar',
  'oracle',
  'halo',
  'comet',
  'eclipse',
  'nova',
];
// Abilities a Gravedigger can adopt: the Medium's list plus active
// day abilities.
export const COPYABLE = [...GRANTABLE, 'polestar', 'amaterasu'];
export const ONCE = ['gravedigger', 'priest', 'necromancer', 'medium'];
// A Gravedigger's adopted ability shares the source player's
// limited uses, so that player holds the ledger for it.
export function usageHolder(g: Game, p: Player, r: string): Player {
  if (p.copy?.role !== r || actsAs(p) === r) return p;
  return g.players.find((q) => q.id === p.copy!.from) ?? p;
}
/** The first night, or the first with a role somebody got during the game. */
export const startsTonight = (g: Game, p?: Player | null) =>
  g.night === 1 || (!!p && !!g.hms?.lateStart?.includes(p.id));
/** Abilities that may choose fewer players than their most. */
export const mayPickFewer = (r: string) =>
  ['werewolf', 'supernova'].includes(r);
// The Revenant kills a second player after a day with no execution
// (a tie or a Magistrate's pardon included). g.execution holds the day's
// execution until dawn.
// The Stargazer visits only on their first night; after that they learn who visits the
// watched player. The Astrologist is shown a role, no choice.
// A Supernova whose second kill is spent (`p.used`) picks one.
export const targetCount = (r: string, g: Game, p?: Player | null) =>
  r === 'supernova'
    ? p?.used
      ? 1
      : 2
    : r === 'blackhole'
      ? g.script === 'celestialsPlus'
        ? 2
        : 1
      : r === 'stargazer'
        ? startsTonight(g, p)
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
            : [
                  'insomniac',
                  'astronaut',
                  'prophet',
                  'quasar',
                  'oracle',
                  'dreameater',
                ].includes(r)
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
// The Carpenter's number: the fewest seats between two players who
// register as Evil, counted the short way round the table, so neighbors are
// 1 apart. A Sinful Villager counts; Travelers (Neutral) do not. Null when
// fewer than two players register as Evil.
export function carpenterGap(g: Game): number | null {
  const s = seats(g);
  const evil = s.flatMap((q, i) =>
    checkedAlignment(g, q) === 'evil' ? [i] : [],
  );
  let best = Infinity;
  for (const a of evil)
    for (const b of evil)
      if (a < b) best = Math.min(best, b - a, s.length - (b - a));
  return Number.isFinite(best) ? best : null;
}
// The nearest player each way that `counts`, past the seats of the others. A
// player nearest on both sides is there once.
function nearest(g: Game, p: Player, counts: (q: Player) => boolean) {
  const s = seats(g);
  const at = s.findIndex((q) => q.id === p.id);
  if (at < 0) return [];
  const found: Player[] = [];
  for (const dir of [1, -1]) {
    for (let i = 1; i < s.length; i++) {
      const q = s[(at + dir * i + s.length * i) % s.length];
      if (q.id === p.id) break;
      if (counts(q)) {
        if (!found.includes(q)) found.push(q);
        break;
      }
    }
  }
  return found;
}
/** The nearest living player on each side, past any dead seats. */
export const livingNeighbors = (g: Game, p: Player) =>
  nearest(g, p, (q) => q.alive);
/**
 * The nearest player on each side who was alive when the night began, so a
 * death earlier tonight never moves a count or a protection to someone else.
 */
export function duskNeighbors(
  g: Game,
  p: Player,
  dead = g.hms?.nightStartDead ?? [],
) {
  return nearest(g, p, (q) => !dead.includes(q.id));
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
// round. A Sinful Villager registers as Evil.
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
// Villager roles in play the Astrologist may still be shown: not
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
// The names of tonight's visitors to the player a Stargazer
// watches. Hidden visits stay hidden.
export function stargazerVisitorIds(g: Game, p: Player) {
  const s = hms(g);
  const watched = s.stargazer[p.id];
  if (!watched) return null;
  return [
    ...new Set(
      s.visits
        .filter((v) => v.to === watched && v.from !== watched && !v.hidden)
        .map((v) => v.from),
    ),
  ];
}
export const stargazerVisitors = (g: Game, p: Player) =>
  stargazerVisitorIds(g, p)?.map((id) =>
    id === ST ? 'an unseen visitor' : person(g, id).name,
  ) ?? null;
/** Whether this player has come back to life during this game. */
export const wasRevived = (g: Game, id: string) =>
  !!g.hms?.revived?.some((r) => r.player === id);
/** Whom the Shinigami may mark without a visit: everyone living who came back
 * to life during this game and is not marked. */
export const freeMarks = (g: Game) =>
  g.players.filter(
    (p) =>
      p.alive &&
      !p.departed &&
      !p.marked &&
      p.role !== 'grimreaper' &&
      wasRevived(g, p.id),
  );
/** Whether the Shinigami takes this player for marked. A mark they left on a
 * visit that Vayu sent on is where they believe it to be, so that nothing they
 * may still choose tells them otherwise. */
export function knownMark(g: Game, id: string) {
  const sent = g.hms?.sentMarks ?? [];
  return (
    sent.some((x) => x.as === id) ||
    (!sent.some((x) => x.mark === id) &&
      !!g.players.find((p) => p.id === id)?.marked)
  );
}
// Where the Nightmare sends the haunted player's visit tonight.
export function nightmareRedirect(g: Game) {
  const s = hms(g);
  return s.nightmareRedirectTarget &&
    (s.nightmareRedirectNight ?? g.night) === g.night
    ? s.nightmareRedirectTarget
    : '';
}
// The player the Polestar shielded from execution today.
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
// The role a player acts as tonight. A Fractured player acts only after the
// Storyteller has told them which of their two roles they have.
export const hofActs = (p: Player) =>
  p.curse === 'fractured' && p.fractured
    ? (p.fracturedTonight ?? '')
    : actsAs(p);
