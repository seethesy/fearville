// Offline only: the coverage report for the setups the server deals. A
// rehearsal plays each listed setup to the end from fixed secrets; this
// module turns those plays into the committed report
// (docs/storyteller-standard-coverage.md): by table size, how many games
// finished, how long they ran, which roles acted and how often, which
// events each rule met, and how evenly the deal spreads seats. Nothing here
// runs at a live table.
import { healthy } from '../engine.ts';
import { HOF_RETIRED_ROLES, role, scriptRoles } from '../types.ts';
import type { Game } from '../types.ts';
import { INTRODUCTIONS } from '../rules/waking.ts';
import { AUTOMATIC_SCRIPT } from './table.ts';
import { planDeal, type Deal } from './deal.ts';
import type { DirectorState } from './director.ts';
import type { Step } from './effects.ts';
import { standardLobby } from './fixture.ts';
import { AUTOMATIC_SETUPS, type AutomaticSetup } from './setups.ts';

/** One server step of a rehearsed game, with the game it was taken from. */
export type RehearsedStep = {
  step: Step;
  before: Game;
  /** The server's state the step was worked out from. */
  director?: DirectorState;
};
/** One rehearsed game: the setup, how the table voted, and what happened. */
export type Rehearsal = {
  setup: AutomaticSetup;
  /** Whom the table executed each day: the Horror, or anybody else but the
   * Jester, whose execution ends the game. */
  executed: 'monster' | 'others';
  secret: string;
  steps: RehearsedStep[];
  /** The game as it ended, or as it stood when the play stopped. */
  game: Game;
  /** The server's state as the table last held it. */
  director?: DirectorState;
};

const team = (id: string) => role(id)?.team ?? '';
const taskRole = (task: string) =>
  task.includes(':') ? task.slice(0, task.indexOf(':')) : task;
const round = (x: number, places = 1) => Number(x.toFixed(places));
const share = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}%` : '-';

/** Every active Standard role, Villagers first, in roster order. */
export const standardRoleIds = () =>
  scriptRoles(AUTOMATIC_SCRIPT)
    .filter((r) => !HOF_RETIRED_ROLES.some((x) => x.id === r.id))
    .map((r) => r.id);

/** What one table size's rehearsals add up to. */
export type SizeCoverage = {
  players: number;
  setups: number;
  games: number;
  finished: number;
  /** Games that stopped or never reached a result. */
  failed: number;
  nights: { mean: number; least: number; most: number };
  days: { mean: number; least: number; most: number };
  winners: Record<string, number>;
  /** By role: games it was dealt in, and night steps taken for it. */
  roles: Record<string, { dealt: number; acted: number; impaired: number }>;
  /** Rule events met by the server's steps. */
  events: Record<string, number>;
};

const EVENT_NAMES: Record<string, string> = {
  deaths: 'Night deaths settled',
  prevented: 'Deaths prevented',
  fears: "Monster's fear picked",
  fractured: 'Fractured role told',
  introductions: 'Evil introductions',
  executions: 'Executions',
  declarations: 'Vengeful declarations made',
  kills: "Vigilante's kills declared",
};

export function coverageFor(
  players: number,
  rehearsals: readonly Rehearsal[],
): SizeCoverage {
  const mine = rehearsals.filter((r) => r.setup.players === players);
  const roles: SizeCoverage['roles'] = {};
  for (const id of standardRoleIds())
    roles[id] = { dealt: 0, acted: 0, impaired: 0 };
  const events: Record<string, number> = {};
  for (const key of Object.keys(EVENT_NAMES)) events[key] = 0;
  const winners: Record<string, number> = {};
  const nights: number[] = [];
  const days: number[] = [];
  let finished = 0;
  for (const r of mine) {
    const g = r.game;
    if (g.phase === 'ended') {
      finished++;
      const winner = (g.winner ?? '').split(' ')[0] || 'None';
      winners[winner] = (winners[winner] ?? 0) + 1;
    }
    nights.push(g.night);
    days.push(g.day);
    for (const id of r.setup.roles) if (roles[id]) roles[id].dealt++;
    events.executions += g.hms?.executed?.length ?? 0;
    events.declarations += g.messages.filter(
      (m) => m.to === 'all' && /I am Vengeful and I declare/.test(m.text),
    ).length;
    // Told with the start of the game, before the server's first step.
    events.introductions += new Set(
      Object.values(g.startTold ?? {})
        .flat()
        .map((told) => told.task)
        .filter((task) => INTRODUCTIONS.includes(task)),
    ).size;
    if (g.players.some((p) => p.curse === 'fractured')) events.fractured++;
    for (const { step, before } of r.steps) {
      if (step.kind === 'death') {
        events.deaths++;
        if (step.fields.monsterFear) events.fears++;
        if (!step.fields.monsterFear) {
          const item = before.hms?.deathQueue.find((d) => d.id === step.death);
          const victim = before.players.find((p) => p.id === item?.player);
          if (victim?.alive && item && before.hms?.saves?.includes(victim.id))
            events.prevented++;
        }
        continue;
      }
      if (step.kind === 'declaration') {
        if (step.role === 'vigilante') events.kills++;
        continue;
      }
      if (step.kind === 'day-end')
        events.fractured += Object.keys(step.roles ?? {}).length;
      if (step.kind !== 'night-task') continue;
      const id = taskRole(step.task);
      if (id === 'fractured') {
        events.fractured++;
        continue;
      }
      const seat = step.task.slice(step.task.indexOf(':') + 1);
      const me = before.players.find((p) => p.id === seat);
      const acting =
        roles[me && me.curse === 'fractured' ? id : (me?.role ?? id)];
      if (!acting) continue;
      acting.acted++;
      if (me && !healthy(me)) acting.impaired++;
    }
  }
  const spread = (xs: number[]) => ({
    mean: xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0,
    least: xs.length ? Math.min(...xs) : 0,
    most: xs.length ? Math.max(...xs) : 0,
  });
  return {
    players,
    setups: AUTOMATIC_SETUPS.filter((s) => s.players === players).length,
    games: mine.length,
    finished,
    failed: mine.length - finished,
    nights: spread(nights),
    days: spread(days),
    winners,
    roles,
    events,
  };
}

/**
 * How evenly the deal spreads one setup over `secrets` (each of which draws
 * that setup): the share of deals that put each role, curse and the Sinful
 * Villager on each seat, and each pair of them each distance apart,
 * against an even spread. 1 is even; the worst cell in each direction is
 * reported.
 */
export function concentrationFor(
  setup: AutomaticSetup,
  secrets: readonly string[],
) {
  const players = setup.players;
  const seats = new Map<string, number[]>();
  const apart = new Map<string, number[]>();
  const count = (m: Map<string, number[]>, key: string, i: number) => {
    const row = m.get(key) ?? Array<number>(players).fill(0);
    row[i]++;
    m.set(key, row);
  };
  const dealt: Deal[] = [];
  for (const secret of secrets) {
    const plan = planDeal(standardLobby(players), secret, 0);
    if (plan && plan.chosen.deal.setup === setup.id)
      dealt.push(plan.chosen.deal);
  }
  const sinfulAlways = dealt.every((d) => d.sinfulSeat);
  for (const d of dealt) {
    const at = new Map(d.roles.map((id, i) => [id, i]));
    for (const c of d.curses) at.set(`${c.curse} curse`, c.seat - 1);
    if (sinfulAlways) at.set('Sinful Villager', d.sinfulSeat - 1);
    for (const [a, i] of at) {
      count(seats, a, i);
      for (const [b, j] of at)
        if (a < b && i !== j)
          count(apart, `${a} to ${b}`, (j - i + players) % players);
    }
  }
  const worst = (m: Map<string, number[]>, from: number, even: number) => {
    let out = { what: '-', ratio: 1 };
    for (const [key, row] of m) {
      const total = row.reduce((s, x) => s + x, 0);
      row.slice(from).forEach((x, i) => {
        const ratio = x / total / even;
        if (Math.abs(ratio - 1) > Math.abs(out.ratio - 1))
          out = { what: `${key} @${i + from}`, ratio: round(ratio, 2) };
      });
    }
    return out;
  };
  return {
    setup: setup.id,
    players,
    deals: dealt.length,
    seat: worst(seats, 0, 1 / players),
    apart: worst(apart, 1, 1 / (players - 1)),
  };
}
export type Concentration = ReturnType<typeof concentrationFor>;

/** The committed report, from the rehearsals and the concentration counts. */
export function coverageReport(
  rehearsals: readonly Rehearsal[],
  concentration: readonly Concentration[],
): string {
  const sizes = [...new Set(AUTOMATIC_SETUPS.map((s) => s.players))].sort(
    (a, b) => a - b,
  );
  const covered = sizes.map((n) => coverageFor(n, rehearsals));
  const ids = standardRoleIds();
  const lines: string[] = [
    '<!-- GENERATED by scripts/generate-standard-coverage.mjs. Do not edit by hand. -->',
    '',
    '# Standard coverage report',
    '',
    'Every setup the server deals, rehearsed from fixed secrets at a table with',
    'a migrated database, each seat answering from its own view: at night the',
    'first players it is offered, by day one nomination of the planned seat',
    'and every vote yes. Each setup is played executing the Horror and',
    'executing others, though never the Jester, whose execution ends the game.',
    'With others executed, a Vigilante also declares a kill on day two. A game',
    'counts as finished when it ended with a winner; anything else is a failure,',
    'whatever stopped it.',
    '',
    '## Setups',
    '',
    '| Id | Seats | Roles | Curses |',
    '| -- | ----- | ----- | ------ |',
    ...AUTOMATIC_SETUPS.map(
      (s) =>
        `| \`${s.id}\` | ${s.players} | ${s.roles.map((id) => role(id)?.name ?? id).join(', ')} | ${s.curses.join(', ') || '-'} |`,
    ),
    '',
    '## By table size',
    '',
    '| Seats | Setups | Games | Finished | Failed | Nights (mean, least, most) | Days (mean, least, most) | Winners |',
    '| ----- | ------ | ----- | -------- | ------ | -------------------------- | ------------------------ | ------- |',
    ...covered.map(
      (c) =>
        `| ${c.players} | ${c.setups} | ${c.games} | ${c.finished} | ${c.failed} (${share(c.failed, c.games)}) | ${c.nights.mean}, ${c.nights.least}, ${c.nights.most} | ${c.days.mean}, ${c.days.least}, ${c.days.most} | ${
          Object.entries(c.winners)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([w, n]) => `${w} ${n}`)
            .join(', ') || '-'
        } |`,
    ),
    '',
    '## Role coverage',
    '',
    'Games the role was dealt in, and the night steps the server took for it',
    '(of them, taken while the role was impaired), by table size. A role that',
    'acts only at the start of the game or never at night shows its deals.',
    '',
    `| Role | ${sizes.map((n) => `${n} seats`).join(' | ')} |`,
    `| ---- | ${sizes.map(() => '-----').join(' | ')} |`,
    ...ids.map((id) => {
      const cells = covered.map((c) => {
        const r = c.roles[id];
        if (!r.dealt) return '-';
        const impaired = r.impaired ? ` (${r.impaired})` : '';
        return `${r.dealt} dealt, ${r.acted} steps${impaired}`;
      });
      return `| ${role(id)?.name ?? id} (${team(id)}) | ${cells.join(' | ')} |`;
    }),
    '',
    '## Legal opportunities',
    '',
    'Rule events the server settled, by table size.',
    '',
    `| Event | ${sizes.map((n) => `${n} seats`).join(' | ')} |`,
    `| ----- | ${sizes.map(() => '-----').join(' | ')} |`,
    ...Object.entries(EVENT_NAMES).map(
      ([key, name]) =>
        `| ${name} | ${covered.map((c) => c.events[key]).join(' | ')} |`,
    ),
    '',
    '## Seat concentration',
    '',
    'Over the deals of each setup from fixed secrets, the cell furthest from',
    'an even spread: a role, a curse or the Sinful Villager on one seat (even',
    'is 1 in the number of seats) and a pair of them one distance apart (even',
    'is 1 in the seats less one). `tests/storyteller-deal.test.ts` bounds',
    'both over more deals; the Sinful Villager is counted only where every',
    'deal of the setup has one.',
    '',
    '| Setup | Deals | Worst seat | Worst distance |',
    '| ----- | ----- | ---------- | -------------- |',
    ...concentration.map(
      (c) =>
        `| \`${c.setup}\` | ${c.deals} | ${c.seat.what}: ${c.seat.ratio} | ${c.apart.what}: ${c.apart.ratio} |`,
    ),
    '',
  ];
  return lines.join('\n');
}
