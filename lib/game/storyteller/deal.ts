// The server's own deal for a table it runs: one of the listed setups for
// the table's size, its roles on the seats, its curses, the Fractured
// player's second role, the Detective's Sinful Villager, the Executioner's
// target and the Horror's masks.
//
// A deal is worked out from the match's secret and the seat numbers alone.
// Nothing here reads a name, an account, who organizes, a profile or
// anything a player did before. The parts of a deal that impair a seat or
// are a target (which setup, which Villager role carries each curse and
// where it sits, the second role, which is the Sinful Villager and where,
// whose role the Executioner is after, the masks) are pinned from the
// secret before any arrangement is compared, so no weight can move them.
// Only the seats of the other roles are compared, among a small fixed
// number of arrangements, each dealt on a copy through the Storyteller's
// own setup commands with no override.
//
// What is compared is kept deliberately coarse. Every preference between
// arrangements is something a player who knows the rules of the comparison
// could reason from, so the comparison asks only two yes-or-no questions
// about the first night's clues and prefers nothing about where the evil
// seats are: how far apart they sit is exactly what the Carpenter is told.
import { createHash } from 'node:crypto';
import { UserError } from '../../http/response.ts';
import { setupCommand } from '../engine/setup.ts';
import { statusCommand } from '../engine/status.ts';
import { tasks } from '../engine.ts';
import { bluffsNeeded } from '../hof/setup.ts';
import { chargeVerdict } from '../rules/picks.ts';
import {
  fitsTable,
  HOF_RETIRED_ROLES,
  role,
  scriptRoles,
  type Command,
  type Curse,
  type Game,
} from '../types.ts';
import { clueOptions } from './clues.ts';
import { setupById, setupsFor, type AutomaticSetup } from './setups.ts';
import { AUTOMATIC_SCRIPT } from './table.ts';

/** Names this exact way of pinning, sampling, scoring and breaking ties. */
export const DEAL_VERSION = 'standard-deal-1';
/** How many arrangements are compared for one deal. Never more. */
export const DEAL_CANDIDATES = 8;
export const DEAL_WEIGHTS = {
  /** The Teacher's and the Librarian's first clues can name the same role. */
  connection: 0.5,
  /** A Teacher's clue can name a role no Librarian's clue can. */
  coverage: 0.5,
};
export type DealWeights = typeof DEAL_WEIGHTS;
export type DealFeature = keyof DealWeights;

/** One curse of the setup: the Villager role that carries it and its seat. */
export type CursePin = { curse: Curse; role: string; seat: number };
/** What is decided by the secret alone, before any comparison. */
export type DealPins = {
  /** The setup dealt, by id. */
  setup: string;
  /** The setup's curses, each on a different Villager role and seat. */
  curses: CursePin[];
  /** The Fractured player's second role, or '' without that curse. */
  fracturedRole: string;
  /** Which of their two roles they have on the first night, or ''. */
  fracturedFirst: string;
  /**
   * The Detective's Sinful Villager: an uncursed Villager role and its
   * seat, or '' and 0 when no Detective is in play.
   */
  sinfulRole: string;
  sinfulSeat: number;
  /** The role the Executioner's target holds, or '' without an Executioner. */
  chargeRole: string;
  /** The Guardian's ward is drawn independently of every other pick. */
  wardRole?: string;
  /** The Horror's masks: Villager roles nobody holds. None below seven seats. */
  masks: string[];
};
/** A complete deal. `roles[n - 1]` is the role on seat `n`. */
export type Deal = DealPins & { roles: string[] };
export type ScoredDeal = {
  deal: Deal;
  total: number;
  features: Record<DealFeature, number>;
};

/**
 * What an AI game may ask of its deal that no real table can: a setup that
 * is on no list, and roles that sit where the admin put them.
 */
export type AskedSetup = {
  setup: AutomaticSetup;
  /** The role each of these seats must hold, by seat number. */
  fixed?: Readonly<Record<number, string>>;
};

const STORYTELLER = { id: 'host', host: true };
const seatsOf = (players: number) =>
  Array.from({ length: players }, (_, i) => i + 1);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const team = (id: string) => role(id)?.team ?? '';
/**
 * How many masks a table of `players` seats draws before any game exists:
 * none below seven seats, else three, as `bluffsNeeded` says. The dealt copy
 * is checked against `bluffsNeeded` itself.
 */
const masksFor = (players: number) => (players < 7 ? 0 : 3);
/** The Villager roles a Horror of this table may wear as a mask. */
const maskable = (g: Game) =>
  scriptRoles(g.script)
    .filter((r) => r.team === 'townsfolk' && fitsTable(r, g.players.length))
    .map((r) => r.id);

/**
 * What the secret says about one labelled question. SHA-256, so every draw
 * is even and independent of the others, and no number of dealt seats lets
 * a player work back to the secret or forward to a seat they cannot see.
 */
const drawn = (seed: string, label: string) =>
  createHash('sha256').update(`${DEAL_VERSION}\n${seed}\n${label}`).digest();
/** A whole number from 0 to `n - 1`, decided by the secret and the label. */
const draw = (seed: string, label: string, n: number) =>
  drawn(seed, label).readUIntBE(0, 6) % n;
/** `items` in an order decided by the secret and the label. */
function shuffled<T>(items: readonly T[], seed: string, label: string): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = draw(seed, `${label}\n${i}`, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The setup a table of `players` seats is dealt: an even draw among the
 * listed setups for that size, by the secret alone. Null for a size with
 * none.
 */
export function chooseSetup(
  seed: string,
  players: number,
  script: string = AUTOMATIC_SCRIPT,
): AutomaticSetup | null {
  const list = setupsFor(players, script);
  return list.length ? list[draw(seed, 'setup', list.length)] : null;
}

/** Villager roles of the script nobody at a table of `players` holds. */
export function spareVillagers(
  held: readonly string[],
  players: number,
  script: string = AUTOMATIC_SCRIPT,
): string[] {
  return scriptRoles(script)
    .filter(
      (r) =>
        r.team === 'townsfolk' &&
        fitsTable(r, players) &&
        !held.includes(r.id) &&
        !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
    )
    .map((r) => r.id)
    .sort(byText);
}

/**
 * The parts of a deal no comparison may touch. Each is a pick among all
 * the options the setup rules allow, made by the secret alone: which setup
 * of the size; for each of its curses, any Villager role not yet cursed on
 * any seat not yet taken; any out-of-play Villager role as the Fractured
 * second role; any uncursed Villager role on any other seat as the
 * Detective's Sinful Villager, when a Detective is in play; any role but
 * the Horror's and the Executioner's own as the Executioner's target; and
 * any three Villager roles nobody holds as the masks, at seven seats or
 * more. Null for a size with no setup. `asked` is an AI game's own setup;
 * a role it fixes to a seat is cursed or Sinful there and nowhere else.
 */
export function dealPins(
  seed: string,
  players: number,
  script: string = AUTOMATIC_SCRIPT,
  asked?: AskedSetup,
): DealPins | null {
  const setup = asked?.setup ?? chooseSetup(seed, players, script);
  if (!setup) return null;
  const seats = seatsOf(players);
  const fixed = asked?.fixed ?? {};
  // The seats a role may still take: its own, or any that is nobody's.
  const seatsFor = (id: string, free: number[]) => {
    const own = free.filter((n) => fixed[n] === id);
    return own.length ? own : free.filter((n) => !fixed[n]);
  };
  const villagers = setup.roles
    .filter((id) => team(id) === 'townsfolk')
    .sort(byText);
  const curses: CursePin[] = [];
  const cursedRoles = () => curses.map((c) => c.role);
  const takenSeats = () => curses.map((c) => c.seat);
  for (const curse of setup.curses) {
    const roles = villagers.filter((id) => !cursedRoles().includes(id));
    const carrier = roles[draw(seed, `curse-role\n${curse}`, roles.length)];
    const free = seatsFor(
      carrier,
      seats.filter((n) => !takenSeats().includes(n)),
    );
    curses.push({
      curse,
      role: carrier,
      seat: free[draw(seed, `curse-seat\n${curse}`, free.length)],
    });
  }
  let fracturedRole = '';
  let fracturedFirst = '';
  if (setup.curses.includes('fractured')) {
    const spare = spareVillagers(setup.roles, players, script);
    fracturedRole = spare[draw(seed, 'fractured-role', spare.length)];
    const own = curses.find((c) => c.curse === 'fractured')!.role;
    fracturedFirst = [own, fracturedRole][draw(seed, 'fractured-first', 2)];
  }
  let sinfulRole = '';
  let sinfulSeat = 0;
  if (setup.roles.includes('detective') || fracturedRole === 'detective') {
    const uncursed = villagers.filter((id) => !cursedRoles().includes(id));
    sinfulRole = uncursed[draw(seed, 'sinful-role', uncursed.length)];
    const free = seatsFor(
      sinfulRole,
      seats.filter((n) => !takenSeats().includes(n)),
    );
    sinfulSeat = free[draw(seed, 'sinful-seat', free.length)];
  }
  let chargeRole = '';
  if (setup.roles.includes('executioner')) {
    const targets = setup.roles
      .filter(
        (id) => !['executioner', 'jester'].includes(id) && team(id) !== 'demon',
      )
      .sort(byText);
    chargeRole = targets[draw(seed, 'charge-role', targets.length)];
  }
  const spare = spareVillagers(
    [...setup.roles, fracturedRole],
    players,
    script,
  );
  const wards = setup.roles
    .filter((id) => id !== 'guardian' && team(id) !== 'demon')
    .sort(byText);
  const masks = shuffled(spare, seed, 'masks').slice(0, masksFor(players));
  return {
    setup: setup.id,
    curses,
    fracturedRole,
    fracturedFirst,
    sinfulRole,
    sinfulSeat,
    chargeRole,
    ...(setup.roles.includes('guardian') && {
      wardRole: wards[draw(seed, 'guardian-ward', wards.length)],
    }),
    masks,
  };
}

/**
 * At most `count` different complete deals that share the pins: the other
 * roles on the other seats, in orders decided by the secret. Empty for a
 * size with no setup.
 */
export function dealCandidates(
  seed: string,
  players: number,
  pins = dealPins(seed, players),
  count = DEAL_CANDIDATES,
  asked?: AskedSetup,
): Deal[] {
  const setup = asked?.setup ?? (pins && setupById(pins.setup));
  if (!pins || !setup) return [];
  const pinned = new Map<number, string>(
    pins.curses.map((c) => [c.seat, c.role]),
  );
  if (pins.sinfulSeat) pinned.set(pins.sinfulSeat, pins.sinfulRole);
  for (const [seat, id] of Object.entries(asked?.fixed ?? {}))
    pinned.set(Number(seat), id);
  const fixedRoles = [...pinned.values()];
  const rest = setup.roles
    .filter((id) => !fixedRoles.includes(id))
    .sort(byText);
  const seats = seatsOf(players);
  const open = seats.filter((n) => !pinned.has(n));
  const deals = new Map<string, Deal>();
  // A fixed number of tries, so the work is bounded whatever the secret.
  for (let i = 0; i < count * 2 && deals.size < count; i++) {
    const order = shuffled(rest, seed, `arrangement\n${i}`);
    const roles = seats.map((n) => pinned.get(n) ?? order[open.indexOf(n)]);
    deals.set(roles.join(','), { ...pins, roles });
  }
  return [...deals.values()];
}

// The setup a deal was made from: the AI game's own, or one on the list for
// the table's size.
function setupOf(g: Game, deal: Deal, asked?: AskedSetup) {
  if (asked) return asked.setup;
  const setup = setupById(deal.setup);
  return setup && setupsFor(g.players.length, g.script).includes(setup)
    ? setup
    : undefined;
}
const seatOrder = (g: Game) => [...g.players].sort((a, b) => a.seat - b.seat);

/**
 * Deals `deal` onto the lobby `g` and begins the first night, through the
 * same setup commands a Storyteller sends: the role set (the preset, or
 * the roles and curses by hand), each role on its seat, then the start
 * with its picks. No command carries an override, so a deal the setup
 * rules refuse throws exactly as it would for a person, and the caller
 * discards the copy.
 */
export function applyDeal(
  g: Game,
  deal: Deal,
  now: number,
  asked?: AskedSetup,
) {
  const seated = seatOrder(g);
  const setup = setupOf(g, deal, asked);
  if (
    !setup ||
    seated.length !== setup.players ||
    seated.some((p, i) => p.seat !== i + 1 || p.departed) ||
    deal.roles.length !== setup.players
  )
    throw new UserError('The seats changed. Nothing was dealt.');
  const send = (c: Command) => {
    if (Object.hasOwn(c, 'override'))
      throw new UserError('A server step cannot override a rule.');
    const done =
      setupCommand(g, STORYTELLER, c, now) ??
      statusCommand(g, STORYTELLER, c, now);
    if (done === undefined) throw new UserError('Unknown setup step.');
  };
  if (setup.preset) send({ action: 'choosePreset', preset: setup.preset });
  else
    send({
      action: 'setRoleSet',
      roles: [...setup.roles],
      curses: [...setup.curses],
    });
  deal.roles.forEach((id, i) =>
    send({ action: 'assignRole', player: seated[i].id, role: id }),
  );
  const at = (seat: number) => seated[seat - 1].id;
  const holder = (id: string) => seated.find((p) => p.role === id)?.id ?? '';
  const start: Command = { action: 'start' };
  for (const c of deal.curses) start['curse_' + c.curse] = at(c.seat);
  if (deal.fracturedRole) {
    start.fracturedRole = deal.fracturedRole;
    start.fracturedNext = deal.fracturedFirst;
  }
  if (deal.sinfulSeat) start.redHerring = at(deal.sinfulSeat);
  if (deal.chargeRole) {
    const executioner = holder('executioner');
    if (executioner) start['charge_' + executioner] = holder(deal.chargeRole);
  }
  if (deal.wardRole)
    start['charge_' + holder('guardian')] = holder(deal.wardRole);
  deal.masks.forEach((mask, i) => (start['bluff' + (i + 1)] = mask));
  send(start);
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length &&
  [...a].sort(byText).join() === [...b].sort(byText).join();

/**
 * Whether the dealt game `g` is exactly `deal` and a complete setup of its
 * list entry: the setup's roles, one on each seat as the deal says, each
 * curse on its seat and nowhere else, the Fractured second role an
 * out-of-play Villager, the Sinful Villager an uncursed Villager on another
 * seat exactly when a Detective is in play, the Executioner's target the
 * seat with the pinned role and never the Horror, and the masks the table
 * needs, all different and held by nobody. Checked on the copy after the
 * setup commands accepted it, so a deal is never kept on the strength of
 * the commands alone.
 */
export function dealtAs(g: Game, deal: Deal, asked?: AskedSetup): boolean {
  const setup = setupOf(g, deal, asked);
  if (!setup) return false;
  const seated = seatOrder(g);
  if (
    Object.entries(asked?.fixed ?? {}).some(
      ([seat, id]) => seated[Number(seat) - 1]?.role !== id,
    )
  )
    return false;
  const players = setup.players;
  const cursed = seated.filter((p) => p.curse);
  const pinnedCurses = [...deal.curses].sort((a, b) => a.seat - b.seat);
  const fractured = seated.find((p) => p.curse === 'fractured');
  const detective =
    deal.roles.includes('detective') || deal.fracturedRole === 'detective';
  const sinful = deal.sinfulSeat ? seated[deal.sinfulSeat - 1] : undefined;
  const guardian = seated.find((p) => p.role === 'guardian');
  const ward = guardian && seated.find((p) => p.id === guardian.charge);
  if (
    guardian
      ? !ward ||
        ward.id === guardian.id ||
        ward.role !== deal.wardRole ||
        team(ward.role) === 'demon'
      : deal.wardRole
  )
    return false;
  const executioner = seated.find((p) => p.role === 'executioner');
  const charge = executioner
    ? seated.find((p) => p.id === executioner.charge)
    : undefined;
  return (
    seated.length === players &&
    same(deal.roles, setup.roles) &&
    seated.every((p, i) => p.seat === i + 1 && p.role === deal.roles[i]) &&
    cursed.length === pinnedCurses.length &&
    same(
      pinnedCurses.map((c) => c.curse),
      setup.curses,
    ) &&
    cursed.every(
      (p, i) =>
        p.seat === pinnedCurses[i].seat &&
        p.curse === pinnedCurses[i].curse &&
        p.role === pinnedCurses[i].role &&
        team(p.role) === 'townsfolk',
    ) &&
    (fractured
      ? fractured.fractured === deal.fracturedRole &&
        fractured.fracturedTonight === deal.fracturedFirst &&
        team(deal.fracturedRole) === 'townsfolk' &&
        fitsTable(role(deal.fracturedRole), players) &&
        !deal.roles.includes(deal.fracturedRole)
      : !deal.fracturedRole) &&
    (detective
      ? !!sinful &&
        !sinful.curse &&
        g.redHerring === sinful.id &&
        sinful.role === deal.sinfulRole &&
        team(sinful.role) === 'townsfolk'
      : !deal.sinfulSeat && !g.redHerring) &&
    (executioner
      ? !!charge &&
        charge.id !== executioner.id &&
        charge.role === deal.chargeRole &&
        !chargeVerdict(executioner, charge)
      : !deal.chargeRole) &&
    same(g.bluffs, deal.masks) &&
    deal.masks.length === bluffsNeeded(g, maskable(g)) &&
    new Set(deal.masks).size === deal.masks.length &&
    deal.masks.every(
      (id) =>
        team(id) === 'townsfolk' &&
        !deal.roles.includes(id) &&
        id !== deal.fracturedRole,
    ) &&
    g.phase === 'night' &&
    g.night === 1
  );
}

/**
 * How a dealt first night compares, from the clues the setup makes legal
 * and never from who sits where. Both answers come from the clue lists the
 * night itself uses, which name seats only in relation to each other, so
 * turning the whole table by any number of seats, or mirroring it, changes
 * neither. The pins are not looked at. Each answer is 0 or 1: together they
 * prefer a Teacher with one neighbor the Librarian's clue can also be
 * about and one it cannot, which leaves every seat beside the Teacher close
 * to as likely to hold any role as it would be by chance. A setup without
 * both roles answers 0 and 0, so every arrangement ties.
 */
export function dealFeatures(g: Game): Record<DealFeature, number> {
  const open = tasks(g).filter((t) => !t.done);
  const named = (ability: string) => {
    const task = open.find((t) => t.role === ability);
    return new Set(
      task
        ? clueOptions(g, task.key).candidates.map((c) => c.proposition.role)
        : [],
    );
  };
  const teacher = [...named('teacher')];
  const librarian = named('hoflibrarian');
  return {
    connection: teacher.some((id) => librarian.has(id)) ? 1 : 0,
    coverage: teacher.some((id) => !librarian.has(id)) ? 1 : 0,
  };
}

/**
 * The deal for a lobby the server runs, or null when no candidate passes
 * the setup rules. `candidates` are the arrangements to compare: the
 * secret's own unless a caller is checking what happens when none is
 * legal. Each candidate is dealt on its own copy of the lobby, so a
 * refused one leaves nothing behind. The best total wins; deals that score
 * the same are told apart by the secret alone. `asked` deals an AI game's
 * own setup.
 */
export function planDeal(
  lobby: Game,
  seed: string,
  now: number,
  weights: DealWeights = DEAL_WEIGHTS,
  candidates?: readonly Deal[],
  asked?: AskedSetup,
): { chosen: ScoredDeal; dealt: Game; compared: ScoredDeal[] } | null {
  const scored: (ScoredDeal & { dealt: Game })[] = [];
  const players = lobby.players.length;
  const deals =
    candidates ??
    dealCandidates(
      seed,
      players,
      dealPins(seed, players, lobby.script, asked),
      DEAL_CANDIDATES,
      asked,
    );
  for (const deal of deals.slice(0, DEAL_CANDIDATES)) {
    const dealt = structuredClone(lobby);
    try {
      applyDeal(dealt, deal, now, asked);
    } catch (e) {
      if (e instanceof UserError) continue;
      throw e;
    }
    if (!dealtAs(dealt, deal, asked)) continue;
    const features = dealFeatures(dealt);
    const total = round(
      (Object.keys(weights) as DealFeature[]).reduce(
        (sum, f) => sum + weights[f] * features[f],
        0,
      ),
    );
    scored.push({ deal, total, features, dealt });
  }
  if (!scored.length) return null;
  const tie = (d: Deal) =>
    drawn(seed, `tie\n${d.roles.join(',')}`).toString('hex');
  scored.sort((a, b) => b.total - a.total || byText(tie(a.deal), tie(b.deal)));
  const [{ dealt, ...chosen }] = scored;
  return {
    chosen,
    dealt,
    compared: scored.map(({ deal, total, features }) => ({
      deal,
      total,
      features,
    })),
  };
}
