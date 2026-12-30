// A table the server runs, five to twenty seats (eight unless asked), with
// what a real table has around it: a database with every migration
// applied, accounts on some seats and the result sync the table object runs
// after a commit. Every seat is a device of its own: it reads its own view
// and sends only what that view offers. Which seat the group nominates is
// the test's plan, as it is the players' own business at a real table.
import { nextDeadline } from '../lib/game/engine.ts';
import { seatId, standardLobby } from '../lib/game/storyteller/fixture.ts';
import { role, type Actor, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import {
  effectful,
  prepareProgression,
  settleEffects,
} from '../lib/social/records.ts';
import { FakeTable } from './director-table.ts';
import { migratedD1 } from './sqlite-d1.ts';
import { playTurns } from './rite-play.ts';

export const SEATS = [1, 2, 3, 4, 5, 6, 7, 8];
export const seat = (n: number): Actor => ({ id: seatId(n), host: false });
export const host: Actor = { id: 'host', host: true };
export const accountOf = (n: number) => 'account-' + n;
/** What seat `n`'s device shows. */
export const seen = (table: FakeTable, n: number, now: number) =>
  view(table.game, seat(n), table.meta.version, now);

export type Pilot = ReturnType<typeof pilot>;
type Row = Record<string, string | number | null>;

/**
 * A full lobby of `seats` people (eight unless asked) at a table the server
 * runs. Seats in `accounts` are signed in (seat 1, the organizer, always
 * is); the others are guests. `secret` gives each start its match secret.
 */
export function pilot(
  options: {
    secret?: (round: number) => string;
    accounts?: number[];
    seats?: number;
    plus?: boolean;
    /** The organizer turned Rated off before the first game. */
    unrated?: boolean;
    /** The admin's switch that leaves rated games to the AI Storyteller. */
    needsAi?: boolean;
  } = {},
) {
  const { db, sqlite } = migratedD1();
  const seats = Array.from(
    { length: options.seats ?? SEATS.length },
    (_, i) => i + 1,
  );
  const accounts = [
    ...new Set(
      [1, ...(options.accounts ?? [2, 3, 4, 5, 6])].filter((n) =>
        seats.includes(n),
      ),
    ),
  ];
  const lobby = standardLobby(seats.length, 1, undefined, accountOf(1));
  if (options.unrated) lobby.unrated = true;
  if (options.plus) {
    lobby.script = 'horrorsPlus';
    lobby.automatic!.plus = true;
  }
  sqlite
    .prepare(
      'INSERT INTO sessions (code,state,version,created) VALUES (?,?,1,0)',
    )
    .run(lobby.code, JSON.stringify(lobby));
  const table = FakeTable.lobby(lobby);
  const pilot = {
    table,
    db,
    sqlite,
    code: lobby.code,
    /** The seats at the table, 1 first. */
    seats,
    /** Every result sync the table ran, by the commit that caused it. */
    settles: [] as string[],
    /** Signs seat `n` in: the seat belongs to that account from now on. */
    signIn(n: number, account = accountOf(n)) {
      sqlite
        .prepare(
          'INSERT INTO accounts (id,name,email,created) VALUES (?,?,?,0) ON CONFLICT(id) DO NOTHING',
        )
        .run(account, account, account + '@example.invalid');
      sqlite
        .prepare(
          'INSERT INTO account_seats (id,account,code,player,host) VALUES (?,?,?,?,0)',
        )
        .run(`${lobby.code}:${seatId(n)}`, account, lobby.code, seatId(n));
    },
    /** The table as it wakes from its own storage after an eviction. */
    evict() {
      pilot.table = attach(pilot.table.evicted());
      return pilot.table;
    },
    /** The recorded games and their seats, as plain rows in a fixed order. */
    recorded() {
      return {
        games: sqlite
          .prepare(
            "SELECT id,code,host_account,host_name,host_xp,ranked,winner,reason,players,days,nights,script,json_extract(recap,'$.storyteller') AS storyteller FROM games ORDER BY started,id",
          )
          .all()
          .map((row) => ({ ...row })) as Row[],
        seats: sqlite
          .prepare(
            'SELECT game,player,account,name,role,role_type,team,won,alive,base_xp,mvp_xp,mvp_votes,rating_before,opponent_rating,team_rating,elo_delta FROM game_players ORDER BY game,player',
          )
          .all()
          .map((row) => ({ ...row })) as Row[],
      };
    },
    count(tableName: 'ranked_seats' | 'storyteller_ratings' | 'games') {
      return Number(
        (
          sqlite.prepare(`SELECT COUNT(*) AS n FROM ${tableName}`).get() as {
            n: number;
          }
        ).n,
      );
    },
  };
  let round = 0;
  function attach(next: FakeTable) {
    next.secret = () => {
      round++;
      return options.secret?.(round) ?? `pilot-${round}`;
    };
    // What the table object does around a commit: the progression snapshot
    // of a game that starts, the saved copy and the result sync.
    next.started = (g) => prepareProgression(db, g, !!options.needsAi);
    next.settled = async (before, game, action, now) => {
      sqlite
        .prepare('UPDATE sessions SET state=?,version=? WHERE code=?')
        .run(JSON.stringify(game), next.meta.version, game.code);
      if (!effectful(before, game, action)) return;
      pilot.settles.push(action);
      await settleEffects(
        db,
        game,
        {
          before: before.phase,
          started: before.gameStartedAt ?? 0,
          action,
          now,
        },
        0,
        next.meta.version,
      );
    };
    return next;
  }
  attach(table);
  for (const n of accounts) pilot.signIn(n);
  return pilot;
}

export type Plan = {
  /** Whom the group executes each day: the Monster, or anybody else but the
   * Jester, whose execution ends the game. */
  execute: 'monster' | 'others';
  /** The day from which a Vigilante declares their kill; never if left out. */
  kill?: number;
  /** Seats whose devices are closed: they answer nothing. */
  away?: number[];
  /** Stop once this returns true. */
  until?: (table: FakeTable) => boolean;
  /** Called with the table before each alarm. */
  probe?: (table: FakeTable, now: number) => void;
  /** Every open device plays its vigil's puzzle on its turn. */
  rite?: boolean;
};

const optionsOf = (
  control: { fields: { key: string; options?: { value: string }[] }[] },
  key: string,
) =>
  control.fields.find((f) => f.key === key)?.options?.map((o) => o.value) ?? [];
const isMonster = (g: Game, id: string) =>
  role(g.players.find((p) => p.id === id)?.role ?? '')?.team === 'demon';
/** Whether the group's plan is to be rid of this seat. Never the Jester's:
 * their execution ends the game. */
const planned = (g: Game, plan: Plan) => (id: string) =>
  isMonster(g, id) === (plan.execute === 'monster') &&
  g.players.find((p) => p.id === id)?.role !== 'jester';

/**
 * Plays the game on from `from` until it ends, stops or `until` says so,
 * and returns the clock. At night every open device answers its own
 * choice with the first players it is offered. By day a seat owed a
 * Vengeful declaration declares the first player offered, a Vigilante who
 * is planned to kill declares it on the planned seat, the first seat
 * whose device offers a nomination nominates the planned seat and every
 * device that is offered a vote votes yes. Everything else is the alarm.
 */
export async function playOut(pilot: Pilot, from: number, plan: Plan) {
  let now = from;
  const open = pilot.seats.filter((n) => !plan.away?.includes(n));
  for (let i = 0; i < 800; i++) {
    const table = pilot.table;
    const g = table.game;
    if (g.phase === 'ended' || g.phase === 'lobby') return now;
    if (plan.until?.(table)) return now;
    let sent = false;
    if (g.phase === 'night')
      for (const n of open) {
        const choice = seen(table, n, now + 1_000).nightChoice;
        if (!choice || choice.choice) continue;
        const ids = choice.options.filter((o) => o.eligible).map((o) => o.id);
        now += 1_000;
        await table.act(
          seat(n),
          {
            action: 'nightChoice',
            task: choice.task,
            round: choice.round,
            target: ids[0],
            ...(choice.pick && { pick: choice.pick.options[0].value }),
            ...(choice.count > 1 && { target2: ids[1] }),
          },
          now,
        );
        sent = true;
      }
    if (
      !sent &&
      plan.rite &&
      g.phase === 'night' &&
      (await playTurns(
        open,
        g.night,
        (n) => seen(table, n, now).rite,
        (n, c) => table.act(seat(n), c, (now += 100)),
      ))
    )
      continue;
    // A stop that no open device can end is where the play stops.
    if (!sent && pilot.table.game.director?.pause) return now;
    // A seat owed a Vengeful declaration makes it as soon as its device
    // offers it, naming the first player offered.
    if (g.phase !== 'night')
      for (const n of open) {
        const control = seen(table, n, now + 1_000).controls.find(
          (c) => c.action === 'hagDeclare',
        );
        const target = control && optionsOf(control, 'target')[0];
        if (!target) continue;
        now += 1_000;
        await table.act(seat(n), { action: 'hagDeclare', target }, now);
        sent = true;
        break;
      }
    // Anybody may declare a kill; here only the Vigilante does.
    if (!sent && plan.kill && g.day >= plan.kill && g.phase !== 'night')
      for (const n of open.filter((at) =>
        g.players.some((p) => p.id === seatId(at) && p.role === 'vigilante'),
      )) {
        const control = seen(table, n, now + 1_000).controls.find(
          (c) => c.action === 'vigilanteDeclare' && !c.reason,
        );
        const target =
          control && optionsOf(control, 'target').find(planned(g, plan));
        if (!target) continue;
        now += 1_000;
        await table.act(
          seat(n),
          { action: 'vigilanteDeclare', target, confirm: true },
          now,
        );
        sent = true;
        break;
      }
    if (g.phase === 'nomination' && !g.nominees.length)
      for (const n of open) {
        const control = seen(table, n, now + 1_000).controls.find(
          (c) => c.action === 'nominate',
        );
        const target =
          control && optionsOf(control, 'target').find(planned(g, plan));
        if (!target) continue;
        now += 1_000;
        await table.act(seat(n), { action: 'nominate', target }, now);
        sent = true;
        break;
      }
    if (pilot.table.game.phase === 'voting')
      for (const n of open) {
        if (pilot.table.game.phase !== 'voting') break;
        const mine = seen(pilot.table, n, now + 1_000);
        if (
          !mine.controls.some((c) => c.action === 'vote') ||
          mine.active?.myVoteSubmitted
        )
          continue;
        now += 1_000;
        await pilot.table.act(seat(n), { action: 'vote', yes: true }, now);
        sent = true;
      }
    if (sent) continue;
    const due = [
      pilot.table.wake(now),
      nextDeadline(pilot.table.game, now),
    ].filter((t): t is number => t !== null);
    if (!due.length) return now;
    now = Math.max(now + 1, Math.min(...due));
    plan.probe?.(pilot.table, now);
    await pilot.table.alarm(now);
  }
  throw Error('The game did not finish.');
}

/** Starts a game from the lobby as the organizer and returns the clock. */
export async function start(pilot: Pilot, now: number) {
  await pilot.table.act(seat(1), { action: 'startAutomatic' }, now);
  return now;
}
