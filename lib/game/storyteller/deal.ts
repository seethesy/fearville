// The server's own deal for a table it runs: the eight Lanterns roles on
// eight seats, the Amnesiac curse, the Detective's Sinful Villager and the
// Horror's three masks.
//
// A deal is worked out from the match's secret and the seat numbers alone.
// Nothing here reads a name, an account, who organizes, a profile or
// anything a player did before. The parts of a deal that impair a seat or
// are a target (which Villager role is Amnesiac and where it sits, which is
// the Sinful Villager and where, the masks) are pinned from the secret
// before any arrangement is compared, so no weight can move them. Only the
// seats of the other six roles are compared, among a small fixed number of
// arrangements, each dealt on a copy through the Storyteller's own setup
// commands with no override.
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
import { presetById, type RolePreset } from '../hof/presets.ts';
import {
  AUTOMATIC_SEATS,
  fitsTable,
  HOF_RETIRED_ROLES,
  role,
  scriptRoles,
  type Command,
  type Game,
} from '../types.ts';
import { clueOptions } from './clues.ts';
import { AUTOMATIC_PRESET, AUTOMATIC_SCRIPT } from './table.ts';

/** Names this exact way of pinning, sampling, scoring and breaking ties. */
export const DEAL_VERSION = 'lanterns-deal-1';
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

/** What is decided by the secret alone, before any comparison. */
export type DealPins = {
  /** The Villager role that carries the Amnesiac curse, and its seat. */
  cursedRole: string;
  cursedSeat: number;
  /** The Detective's Sinful Villager: an uncursed Villager role, and its seat. */
  sinfulRole: string;
  sinfulSeat: number;
  /** The Horror's three masks: Villager roles nobody holds. */
  masks: string[];
};
/** A complete deal. `roles[n - 1]` is the role on seat `n`. */
export type Deal = DealPins & { roles: string[] };
export type ScoredDeal = {
  deal: Deal;
  total: number;
  features: Record<DealFeature, number>;
};

const STORYTELLER = { id: 'host', host: true };
const SEATS = Array.from({ length: AUTOMATIC_SEATS }, (_, i) => i + 1);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const team = (id: string) => role(id)?.team ?? '';

function lanterns(): RolePreset {
  const preset = presetById(AUTOMATIC_PRESET);
  if (!preset || preset.players !== AUTOMATIC_SEATS)
    throw Error('The Lanterns preset is missing.');
  return preset;
}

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
 * The parts of a deal no comparison may touch. Each is a pick among all
 * the options the setup rules allow, made by the secret alone: any Villager
 * role may be Amnesiac on any seat, any other Villager role may be the
 * Sinful Villager on any other seat, and any three Villager roles nobody
 * holds may be the masks.
 */
export function dealPins(seed: string): DealPins {
  const preset = lanterns();
  const villagers = preset.roles
    .filter((id) => team(id) === 'townsfolk')
    .sort(byText);
  const cursedRole = villagers[draw(seed, 'curse-role', villagers.length)];
  const cursedSeat = SEATS[draw(seed, 'curse-seat', SEATS.length)];
  const uncursed = villagers.filter((id) => id !== cursedRole);
  const sinfulRole = uncursed[draw(seed, 'sinful-role', uncursed.length)];
  const free = SEATS.filter((n) => n !== cursedSeat);
  const sinfulSeat = free[draw(seed, 'sinful-seat', free.length)];
  const spare = scriptRoles(AUTOMATIC_SCRIPT)
    .filter(
      (r) =>
        r.team === 'townsfolk' &&
        fitsTable(r, AUTOMATIC_SEATS) &&
        !preset.roles.includes(r.id) &&
        !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
    )
    .map((r) => r.id)
    .sort(byText);
  const masks = shuffled(spare, seed, 'masks').slice(0, 3);
  return { cursedRole, cursedSeat, sinfulRole, sinfulSeat, masks };
}

/**
 * At most `count` different complete deals that share the pins: the other
 * six roles on the other six seats, in orders decided by the secret.
 */
export function dealCandidates(
  seed: string,
  pins = dealPins(seed),
  count = DEAL_CANDIDATES,
): Deal[] {
  const rest = lanterns()
    .roles.filter((id) => id !== pins.cursedRole && id !== pins.sinfulRole)
    .sort(byText);
  const open = SEATS.filter(
    (n) => n !== pins.cursedSeat && n !== pins.sinfulSeat,
  );
  const deals = new Map<string, Deal>();
  // A fixed number of tries, so the work is bounded whatever the secret.
  for (let i = 0; i < count * 2 && deals.size < count; i++) {
    const order = shuffled(rest, seed, `arrangement\n${i}`);
    const roles = SEATS.map((n) =>
      n === pins.cursedSeat
        ? pins.cursedRole
        : n === pins.sinfulSeat
          ? pins.sinfulRole
          : order[open.indexOf(n)],
    );
    deals.set(roles.join(','), { ...pins, roles });
  }
  return [...deals.values()];
}

const seatOrder = (g: Game) => [...g.players].sort((a, b) => a.seat - b.seat);

/**
 * Deals `deal` onto the lobby `g` and begins the first night, through the
 * same setup commands a Storyteller sends: the preset, each role on its
 * seat, then the start with its picks. No command carries an override, so
 * a deal the setup rules refuse throws exactly as it would for a person,
 * and the caller discards the copy.
 */
export function applyDeal(g: Game, deal: Deal, now: number) {
  const seated = seatOrder(g);
  if (
    seated.length !== AUTOMATIC_SEATS ||
    seated.some((p, i) => p.seat !== i + 1 || p.departed) ||
    deal.roles.length !== AUTOMATIC_SEATS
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
  send({ action: 'choosePreset', preset: AUTOMATIC_PRESET });
  deal.roles.forEach((id, i) =>
    send({ action: 'assignRole', player: seated[i].id, role: id }),
  );
  send({
    action: 'start',
    curse_amnesiac: seated[deal.cursedSeat - 1].id,
    redHerring: seated[deal.sinfulSeat - 1].id,
    bluff1: deal.masks[0],
    bluff2: deal.masks[1],
    bluff3: deal.masks[2],
  });
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length &&
  [...a].sort(byText).join() === [...b].sort(byText).join();

/**
 * Whether the dealt game `g` is exactly `deal` and a complete Lanterns
 * setup: the preset's eight roles, one on each seat as the deal says, the
 * Amnesiac curse on its seat and nowhere else, the Sinful Villager an
 * uncursed Villager on another seat, and three different masks nobody
 * holds. Checked on the copy after the setup commands accepted it, so a
 * deal is never kept on the strength of the commands alone.
 */
export function dealtAs(g: Game, deal: Deal): boolean {
  const seated = seatOrder(g);
  const cursed = seated.filter((p) => p.curse);
  const sinful = seated[deal.sinfulSeat - 1];
  return (
    seated.length === AUTOMATIC_SEATS &&
    same(deal.roles, lanterns().roles) &&
    seated.every((p, i) => p.seat === i + 1 && p.role === deal.roles[i]) &&
    cursed.length === 1 &&
    cursed[0].seat === deal.cursedSeat &&
    cursed[0].curse === 'amnesiac' &&
    cursed[0].role === deal.cursedRole &&
    team(cursed[0].role) === 'townsfolk' &&
    deal.sinfulSeat !== deal.cursedSeat &&
    g.redHerring === sinful.id &&
    sinful.role === deal.sinfulRole &&
    team(sinful.role) === 'townsfolk' &&
    same(g.bluffs, deal.masks) &&
    new Set(deal.masks).size === 3 &&
    deal.masks.every(
      (id) => team(id) === 'townsfolk' && !deal.roles.includes(id),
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
 * to as likely to hold any role as it would be by chance.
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
 * secret's own unless a caller is checking what happens when none is legal. Each candidate is dealt on its own copy of the lobby,
 * so a refused one leaves nothing behind. The best total wins; deals that
 * score the same are told apart by the secret alone.
 */
export function planDeal(
  lobby: Game,
  seed: string,
  now: number,
  weights: DealWeights = DEAL_WEIGHTS,
  candidates: readonly Deal[] = dealCandidates(seed),
): { chosen: ScoredDeal; dealt: Game; compared: ScoredDeal[] } | null {
  const scored: (ScoredDeal & { dealt: Game })[] = [];
  for (const deal of candidates.slice(0, DEAL_CANDIDATES)) {
    const dealt = structuredClone(lobby);
    try {
      applyDeal(dealt, deal, now);
    } catch (e) {
      if (e instanceof UserError) continue;
      throw e;
    }
    if (!dealtAs(dealt, deal)) continue;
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
