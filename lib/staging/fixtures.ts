// Named table states for UI review on staging. Each fixture is a
// Sandbox table (dummy seats, no timers) driven through the real engine, so
// what Art sees is a state the game can actually reach. The Sandbox host can
// switch to any seat's point of view from the table screen.
import { UserError } from '../http/response.ts';
import { eligibleVoters, execute, tasks, tick } from '../game/engine.ts';
import { introduce } from '../game/engine/night-run.ts';
import { newSandboxGame } from '../game/sandbox.ts';
import {
  role,
  scriptRoles,
  fitsTable,
  cursedCount,
  curseKey,
  curseKeys,
  FIRST_NIGHTS,
  ownCurses,
  SECOND_ROLES,
  takeCurses,
  maxPlayers,
  minPlayers,
  playerRange,
  SCRIPTS,
  type Actor,
  type Command,
  type Game,
} from '../game/types.ts';
import { CHARGED } from '../game/hof.ts';
import { needsVillager } from '../game/rules/charges.ts';
import { fracturedPlayers } from '../game/rules/curses.ts';
import { isHms } from '../game/rules/shared.ts';
import { configureRite } from '../rite/engine.ts';
import { oracleApprovals } from './oracle-questions.ts';
import { dealCommands } from './role-set.ts';
import { DEFAULT_CONFIG, type Pattern } from '../rite/types.ts';

export type FixtureId =
  | 'lobby'
  | 'lobby-oversized'
  | 'deal-roles'
  | 'night-1'
  | 'discovery'
  | 'discussion'
  | 'nomination'
  | 'defense'
  | 'voting'
  | 'day-review'
  | 'rite-board'
  | 'rite-grid'
  | 'rite-ritual'
  | 'rite-lab'
  | 'ended-traveler'
  | 'recap'
  | 'hms-night-1'
  | 'hms-discovery'
  | 'night-2-no-rite'
  | 'voting-no-rite'
  | 'ended-no-rite';

export type Fixture = {
  id: FixtureId;
  code: string; // fixed 6-letter code, letters only so it never collides with generated numeric codes
  title: string;
  description: string;
};

export const FIXTURES: Fixture[] = [
  {
    id: 'lobby',
    code: 'QALOBY',
    title: 'Lobby',
    description:
      'Twelve seats, Night Rite configured with all four patterns, roles not yet assigned.',
  },
  {
    id: 'lobby-oversized',
    code: 'QAOVER',
    title: 'Oversized Standard lobby',
    description:
      'A Horrors of Fearville (Standard) lobby saved before the 10-player cap, with twelve seats: dealing asks the Storyteller to switch to Plus.',
  },
  {
    id: 'deal-roles',
    code: 'QADEAL',
    title: 'Deal roles',
    description:
      'Lobby with characters on every seat, one of them an Executioner; curses, bluffs and the target are still the Storyteller’s to pick.',
  },
  {
    id: 'night-1',
    code: 'QANGTA',
    title: 'Night 1 · choices',
    description:
      'Game just started; Evil has met and every player with a night choice is choosing.',
  },
  {
    id: 'discovery',
    code: 'QADISC',
    title: 'Day 1 · Discovery',
    description: 'Night 1 resolved; Discovery is open.',
  },
  {
    id: 'discussion',
    code: 'QADISS',
    title: 'Day 1 · Discussion',
    description: 'Discussion phase.',
  },
  {
    id: 'nomination',
    code: 'QANOMI',
    title: 'Day 1 · Nominations',
    description: 'Nominations open, none made yet.',
  },
  {
    id: 'defense',
    code: 'QADEFN',
    title: 'Day 1 · Defense',
    description: 'A nomination was made; the nominee is defending.',
  },
  {
    id: 'voting',
    code: 'QAVOTE',
    title: 'Day 1 · Voting',
    description: 'Voting is open on the nomination; half the table has voted.',
  },
  {
    id: 'day-review',
    code: 'QAREVW',
    title: 'Day 1 · Execution review',
    description: 'Votes tallied; the Storyteller reviews the execution.',
  },
  {
    id: 'rite-board',
    code: 'QARBRD',
    title: 'Night 2 · Escape Fearville',
    description: 'Night Rite open with only Escape Fearville vigils.',
  },
  {
    id: 'rite-grid',
    code: 'QARGRD',
    title: 'Night 2 · Crack the Case',
    description: 'Night Rite open with only Crack the Case vigils.',
  },
  {
    id: 'rite-ritual',
    code: 'QARRTL',
    title: 'Night 2 · Ritual of Divination',
    description: 'Night Rite open with only Ritual vigils.',
  },
  {
    id: 'rite-lab',
    code: 'QARLAB',
    title: 'Night 2 · Alchemist’s Laboratory',
    description: 'Night Rite open with only Laboratory vigils.',
  },
  {
    id: 'ended-traveler',
    code: 'QAENDT',
    title: 'Game end · Traveler win',
    description:
      'Good wins and the Guardian (Traveler) also wins because the ward lived.',
  },
  {
    id: 'recap',
    code: 'QARCAP',
    title: 'Session recap',
    description: 'The finished game returned to the lobby with its recap.',
  },
  {
    id: 'hms-night-1',
    code: 'QAHMSN',
    title: 'Divine Celestials · Night 1',
    description: 'Divine Celestials script, first night.',
  },
  {
    id: 'hms-discovery',
    code: 'QAHMSD',
    title: 'Divine Celestials · Discovery',
    description: 'Divine Celestials script, Day 1 Discovery.',
  },
  // The same states with the Night Rite turned off, for the night
  // and game-end browser tests.
  {
    id: 'night-2-no-rite',
    code: 'QANGTW',
    title: 'Night 2 · no Night Rite',
    description:
      'A quiet Day 1 led to Night 2 with the Night Rite off; the Horror’s kill is the active night task.',
  },
  {
    id: 'voting-no-rite',
    code: 'QAVOTQ',
    title: 'Day 1 · Voting · no Night Rite',
    description:
      'Voting is open with the Night Rite off; half the table has voted.',
  },
  {
    id: 'ended-no-rite',
    code: 'QAENDQ',
    title: 'Game end · no Night Rite',
    description:
      'The Night Rite is off. Good wins and the Guardian (Traveler) also wins because the ward lived.',
  },
];

export const fixture = (id: unknown) => FIXTURES.find((f) => f.id === id);

const host = { id: 'host', host: true };
const teamOf = (id: string) => role(id)?.team ?? '';
const SEATS = 12; // divisible by three so a Ritual-only Rite plans cleanly
export const MIN_SEATS = 5;
export const MAX_SEATS = 20;
export type FixtureScript =
  | 'horrors'
  | 'horrorsPlus'
  | 'holyMoonStars'
  | 'celestialsPlus';

/** Admin sandbox tables reuse the fixtures with their own code, script and seats. */
export type FixtureOptions = {
  code?: string;
  script?: FixtureScript;
  seats?: number;
  hostName?: string;
};

class Driver {
  g: Game;
  t: number;
  seats: number;
  constructor(code: string, now: number, seats: number, hostName: string) {
    this.seats = seats;
    this.g = newSandboxGame(code, hostName, Math.min(6, seats));
    // Every action is stamped in the recent past and strictly ordered.
    this.t = now - 120_000;
  }
  run(c: Command, actor: Actor = host) {
    this.t += 1000;
    // The server ticks before every action; it also selects certified Rite puzzles.
    tick(this.g, this.t);
    return execute(this.g, actor, c, this.t);
  }
  seat() {
    for (let i = this.g.players.length + 1; i <= this.seats; i++)
      this.run({ action: 'addDummy', name: `Player ${i}` });
  }
  rite(patterns: Pattern[], enabled = true) {
    // Vigils are the Storyteller's picks; the fixture presses
    // Shuffle so its teams are preset test data.
    configureRite(this.g, {
      action: 'configureRite',
      config: { ...DEFAULT_CONFIG, patterns, enabled },
      redeal: true,
    });
  }
  // A fixture deals a fixed role set: it chooses the first preset for its
  // size (Horrors of Fearville) or a roster-order role set and places it in
  // seat order.
  deal() {
    for (const c of dealCommands({
      script: this.g.script,
      players: this.g.players,
      roleDistribution: this.g.roleDistribution ?? null,
      customRoleDistribution: !!this.g.roleDistribution,
      ownCurses: ownCurses(this.g),
    }))
      this.run(c);
  }
  approve() {
    for (const c of oracleApprovals(this.g)) this.run(c);
  }
  start(prepare?: () => void) {
    this.deal();
    prepare?.();
    const g = this.g;
    // A deal leaves Horror masks, Executioner targets and
    // Guardian wards to the Storyteller, so the fixture picks them here.
    // Holy Moon and Stars hidden Villagers (the role shown to a
    // Dazed or Moonshiner Fool, the Lost Soul's Villager) are picks too.
    const hidden: Record<string, string> = {};
    const used = (id: string) =>
      g.players.some((p) => [p.role, p.shown, p.acts].includes(id)) ||
      Object.values(hidden).includes(id);
    if (g.script === 'holyMoonStars') {
      const moon = g.players.some((p) => p.role === 'moonshiner');
      for (const p of g.players.slice().sort((a, b) => a.seat - b.seat)) {
        const key =
          p.role === 'lostsoul'
            ? 'acts_' + p.id
            : p.role === 'dazed' || (moon && teamOf(p.role) === 'outsider')
              ? 'shown_' + p.id
              : '';
        if (!key) continue;
        hidden[key] = scriptRoles(g.script).find(
          (r) => r.team === 'townsfolk' && !used(r.id),
        )!.id;
      }
    }
    const bluffs = scriptRoles(g.script)
      .filter(
        (r) =>
          ['townsfolk', 'outsider'].includes(r.team) &&
          fitsTable(r, g.players.length) &&
          !used(r.id),
      )
      .map((r) => r.id);
    const charges = Object.fromEntries(
      g.players
        .filter((p) => CHARGED.includes(p.role))
        .map((p) => [
          'charge_' + p.id,
          g.players.find(
            (q) =>
              q.id !== p.id &&
              (needsVillager(p.role)
                ? teamOf(q.role) === 'townsfolk'
                : teamOf(q.role) !== 'demon'),
          )!.id,
        ]),
    );
    // Curses (both scripts) and the Detective's Sinful
    // Villager are the Storyteller's picks too, placed on the last-seated
    // Villagers here.
    const curses: Record<string, string> = {};
    let sinful = '';
    {
      const villagers = g.players
        .filter((p) => teamOf(p.role) === 'townsfolk')
        .sort((a, b) => b.seat - a.seat);
      const order = ['vengeful', 'sinful', 'drunk', 'amnesiac', 'fractured'];
      curseKeys(takeCurses(order, ownCurses(g), cursedCount(g))).forEach(
        (key, i) => {
          curses[key] = villagers[i].id;
        },
      );
      // From the end of the list: the Horror masks are its first roles.
      SECOND_ROLES.forEach((key, copy) => {
        if (!curses[curseKey('fractured', copy)]) return;
        const at = bluffs.findLastIndex((id) => teamOf(id) === 'townsfolk');
        [curses[key]] = bluffs.splice(at, 1);
        curses[FIRST_NIGHTS[copy]] = curses[key];
      });
      if (g.players.some((p) => p.role === 'detective'))
        sinful =
          villagers.find((p) => !Object.values(curses).includes(p.id))?.id ??
          '';
    }
    this.run({
      action: 'configure',
      bluff1: bluffs[0],
      bluff2: bluffs[1],
      bluff3: bluffs[2],
      redHerring: sinful || g.redHerring,
    });
    // The page saves these before the start, and an Oracle's questions are
    // approved for the table as saved.
    const picks = { ...charges, ...curses, ...hidden };
    if (isHms(g)) this.run({ action: 'saveSetup', ...picks });
    this.approve();
    this.run({ action: 'start', ...picks });
    // Evil meets as the first night falls, as at any table.
    introduce(g, this.t);
  }
  finishNight() {
    for (let guard = 0; guard < 60; guard++) {
      const next = tasks(this.g).find((t) => !t.done);
      if (!next) break;
      this.run({ action: 'nightSkip', task: next.key, night: this.g.night });
    }
    this.run({ action: 'dawn' });
  }
  toNominations() {
    this.run({ action: 'advance' }); // discovery -> discussion
    this.run({ action: 'advance' }); // discussion -> nomination
  }
  nominate() {
    const alive = this.g.players.filter((p) => p.alive);
    this.run({ action: 'nominate', by: alive[0].id, target: alive[1].id });
  }
  vote(count: number) {
    // Each on their own phone; the vote stays open for the Storyteller.
    for (const p of eligibleVoters(this.g).slice(0, count))
      this.run({ action: 'vote', yes: true }, { id: p.id, host: false });
  }
  // A quiet day: no nomination, so no execution to resolve.
  finishDay() {
    this.toNominations();
    this.run({ action: 'advance' }); // nomination -> dayReview
    this.approve();
    this.run({ action: 'finishDay', ...tonightPicks(this.g) });
  }
}

/** The coming night's role of every Fractured player: the dealt one. */
export const tonightPicks = (g: Game) =>
  Object.fromEntries(
    fracturedPlayers(g).map((p) => ['fractured_' + p.id, p.role]),
  );

/** Fixtures that only exist for some scripts (the Guardian is a Horrors of Fearville Plus Traveler). */
export function fixtureScripts(id: FixtureId): FixtureScript[] {
  if (id.startsWith('hms-')) return ['holyMoonStars', 'celestialsPlus'];
  // A fixed legacy state with no script to choose; buildFixture
  // gives it Horrors of Fearville (Standard). The admin console leaves it out.
  if (id === 'lobby-oversized') return [];
  if (id === 'ended-traveler' || id === 'recap' || id === 'ended-no-rite')
    return ['horrorsPlus'];
  if (id === 'deal-roles') return ['horrors', 'horrorsPlus'];
  return ['horrors', 'horrorsPlus', 'holyMoonStars', 'celestialsPlus'];
}

/** Build a fresh game for a fixture. `now` is the server clock. */
export function buildFixture(
  id: FixtureId,
  now: number,
  options: FixtureOptions = {},
): Game {
  const f = fixture(id);
  if (!f) throw new UserError('Unknown fixture.');
  const seats = options.seats ?? SEATS;
  if (!Number.isInteger(seats) || seats < MIN_SEATS || seats > MAX_SEATS)
    throw new UserError(`Choose ${MIN_SEATS} to ${MAX_SEATS} players.`);
  // An old saved Standard lobby with more than 10 seats.
  // The engine doesn't seat one, so the fixture seats it as Plus and then
  // writes the old script back, as such a save would load.
  if (id === 'lobby-oversized') {
    if (options.script && options.script !== 'horrors')
      throw new UserError('That state is not available for this script.');
    if (seats <= maxPlayers('horrors') || seats > maxPlayers('horrorsPlus'))
      throw new UserError(
        `Choose ${maxPlayers('horrors') + 1}–${maxPlayers('horrorsPlus')} players for an oversized ${SCRIPTS.horrors} lobby.`,
      );
    const d = new Driver(
      options.code ?? f.code,
      now,
      seats,
      options.hostName ?? 'QA Storyteller',
    );
    d.run({ action: 'setScript', script: 'horrorsPlus' });
    d.seat();
    d.rite(DEFAULT_CONFIG.patterns);
    d.g.script = 'horrors';
    return d.g;
  }
  // Horrors fixtures default to Standard when it seats the table, else Plus.
  const script =
    options.script ??
    (id.startsWith('hms-')
      ? seats <= maxPlayers('holyMoonStars')
        ? 'holyMoonStars'
        : 'celestialsPlus'
      : seats <= maxPlayers('horrors') && fixtureScripts(id).includes('horrors')
        ? 'horrors'
        : 'horrorsPlus');
  if (!fixtureScripts(id).includes(script))
    throw new UserError('That state is not available for this script.');
  if (seats < minPlayers(script) || seats > maxPlayers(script))
    throw new UserError(
      `Choose ${playerRange(script)} players for ${SCRIPTS[script]}.`,
    );
  const d = new Driver(
    options.code ?? f.code,
    now,
    seats,
    options.hostName ?? 'QA Storyteller',
  );
  // Choose the script first: Standard seats only 10.
  if (script !== 'horrors') d.run({ action: 'setScript', script });
  d.seat();
  const pattern = id.startsWith('rite-') ? (id.slice(5) as Pattern) : undefined;
  // The `-no-rite` fixtures turn the Night Rite off.
  const noRite = id.endsWith('-no-rite');
  d.rite(pattern ? [pattern] : DEFAULT_CONFIG.patterns, !noRite);
  if (id === 'lobby') return d.g;
  if (id === 'deal-roles') {
    // The Deal roles dialog's pickers, with an Executioner whose
    // target is still blank (the Horror is greyed out as a soft rule).
    d.deal();
    const p = d.g.players.find((q) => teamOf(q.role) === 'traveler');
    if (p && !d.g.players.some((q) => q.role === 'executioner'))
      d.run({ action: 'assignRole', player: p.id, role: 'executioner' });
    return d.g;
  }
  const ending =
    id === 'ended-traveler' || id === 'recap' || id === 'ended-no-rite';
  d.start(
    ending
      ? () => {
          // Swap a Traveler seat to Guardian so team counts stay standard.
          const p = d.g.players.find((q) => teamOf(q.role) === 'traveler');
          if (p)
            d.run({ action: 'assignRole', player: p.id, role: 'guardian' });
        }
      : undefined,
  );
  if (id === 'night-1' || id === 'hms-night-1') return d.g;
  d.finishNight();
  if (id === 'discovery' || id === 'hms-discovery') return d.g;
  if (id === 'discussion') {
    d.run({ action: 'advance' });
    return d.g;
  }
  if (id === 'nomination') {
    d.toNominations();
    return d.g;
  }
  if (
    id === 'defense' ||
    id === 'voting' ||
    id === 'voting-no-rite' ||
    id === 'day-review'
  ) {
    d.toNominations();
    d.nominate();
    if (id === 'defense') return d.g;
    d.run({ action: 'advance' });
    if (id === 'voting' || id === 'voting-no-rite') {
      d.vote(Math.floor(eligibleVoters(d.g).length / 2));
      return d.g;
    }
    d.vote(Infinity);
    d.run({ action: 'advance' }); // voting -> nomination
    d.run({ action: 'advance' }); // nomination -> dayReview
    return d.g;
  }
  if (pattern || id === 'night-2-no-rite') {
    d.finishDay(); // Night 2: the Rite opens unless it is off
    return d.g;
  }
  // ended-traveler, ended-no-rite and recap
  d.run({ action: 'end', winner: 'good' });
  if (id === 'recap') d.run({ action: 'returnLobby' });
  return d.g;
}
