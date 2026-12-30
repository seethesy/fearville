// Plays a scripted Lanterns game at a unit-test table the server runs, and
// replays what happened at a table a person runs. The script says what the
// players do; the server's own steps are never scripted.
import {
  automaticWinner,
  eligibleVoters,
  execute,
  nextDeadline,
  nightChoiceTask,
} from '../lib/game/engine.ts';
import { nightChoiceDeadlineFor, pendingDeath } from '../lib/game/hms.ts';
import { lanternsFixture, seatId } from '../lib/game/storyteller/fixture.ts';
import type { Command, Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable, type TableEvent } from './director-table.ts';
import { playTurns } from './rite-play.ts';
import { settled } from './night-answer.ts';
import { dayLeader, ruledToday } from '../lib/game/engine/ruling.ts';
import { followVotes, nightOrWinner } from './end-day.ts';
import { closeFullVote, onTime } from './prompt-storyteller.ts';

const host = { id: 'host', host: true };
export const seat = (n: number) => ({ id: seatId(n), host: false });
const numberOf = (id: string) => Number(id.slice(1));

/** One nomination: who nominates whom and which seats vote yes. */
export type Nomination = {
  by: number;
  target: number;
  yes: number[];
  /** Seats that never vote, so the ballot closes on its timer. */
  silent?: number[];
};
export type PlayScript = {
  /**
   * Night choices by night, then by seat: the seats each one picks. A
   * Succubus left out visits the Jester, or else the first living seat;
   * one with no picks stays silent.
   */
  nights: Record<number, Record<number, number[]>>;
  /** Nominations by day, in order. */
  days: Record<number, Nomination[]>;
};
// The first day ends in a tie, the Monster kills seat 1 on the second
// night and is executed on the second day. The Succubus turns a vote that
// would have been no as well. The Jester lives.
export const GOOD: PlayScript = {
  nights: { 1: { 5: [2, 4] }, 2: { 8: [1], 5: [7, 8], 2: [1], 7: [6] } },
  days: {
    1: [
      { by: 1, target: 2, yes: [1, 3, 5, 6] },
      { by: 3, target: 6, yes: [1, 2, 3, 5], silent: [7, 8] },
    ],
    2: [{ by: 3, target: 8, yes: [2, 3, 4, 5] }],
  },
};
// A Villager is executed every day and the Monster kills every night, the
// Jester first, until two players are left at the fourth dawn.
export const EVIL: PlayScript = {
  nights: {
    1: { 5: [2, 4] },
    2: { 8: [4], 5: [4, 8], 2: [4] },
    3: { 8: [5], 5: [6, 7], 2: [5] },
    4: { 8: [1], 2: [1] },
  },
  days: {
    1: [{ by: 1, target: 3, yes: [1, 2, 5, 8] }],
    2: [{ by: 1, target: 6, yes: [1, 2, 5, 8] }],
    3: [{ by: 1, target: 7, yes: [1, 2, 8] }],
  },
};
export type PlayOptions = {
  /** Deliver every alarm this many times, at once. */
  alarms?: number;
  /** Send every player command twice. */
  resend?: boolean;
  /** Stop once this returns true. */
  until?: (table: FakeTable) => boolean;
  /** The clock to carry on from, when a game is played in parts. */
  from?: number;
  /** Every vigil member plays the Night Rite's puzzle on their turn. */
  rite?: boolean;
};

/** The Succubus's standing plan, for scripts about something else. */
export function succubusVisit(g: Game): Record<number, number[]> {
  const me = g.players.find((p) => p.role === 'succubus' && p.alive);
  const others = g.players.filter((p) => p !== me && p.alive);
  const target = others.find((p) => p.role === 'jester') ?? others[0];
  return me && target ? { [me.seat]: [target.seat] } : {};
}
async function act(
  table: FakeTable,
  n: number,
  c: Command,
  now: number,
  options: PlayOptions,
) {
  await table.act(seat(n), c, now);
  // The same request again: refused or harmless, never a second effect.
  if (options.resend) await table.act(seat(n), c, now).catch(() => undefined);
}
async function alarm(table: FakeTable, now: number, options: PlayOptions) {
  await Promise.all(
    Array.from({ length: options.alarms ?? 1 }, () => table.alarm(now)),
  );
}

/**
 * Plays `script` until the game ends (or `until` says stop). Players send
 * their night choices one second into each night and their nominations
 * and votes as soon as each is open; everything else is the alarm. Returns
 * the clock, to carry on from.
 */
export async function play(
  table: FakeTable,
  script: PlayScript,
  options: PlayOptions = {},
) {
  let now = options.from ?? 10;
  for (let i = 0; i < 400; i++) {
    const g = table.game;
    if (g.phase === 'ended' || g.phase === 'lobby' || options.until?.(table))
      return now;
    if (g.director?.pause) return now;
    if (g.phase === 'night') {
      const picks = Object.entries({
        ...succubusVisit(g),
        ...script.nights[g.night],
      });
      let sent = false;
      for (const [n, targets] of picks) {
        const task = nightChoiceTask(g, seatId(Number(n)));
        if (!targets.length || !task || g.nightChoices?.[task.key]) continue;
        // Choices are open only while the window is: the night's, or the
        // task's own when it opened later.
        if (now + 1_000 >= nightChoiceDeadlineFor(g, task)) continue;
        now += 1_000;
        await act(
          table,
          Number(n),
          {
            action: 'nightChoice',
            task: task.key,
            round: task.round,
            target: seatId(targets[0]),
            ...(targets[1] && { target2: seatId(targets[1]) }),
          },
          now,
          options,
        );
        sent = true;
      }
      if (sent) continue;
    }
    if (g.phase === 'nomination') {
      const next = script.days[g.day]?.[g.nominees.length];
      if (next) {
        now += 1_000;
        await act(
          table,
          next.by,
          { action: 'nominate', target: seatId(next.target) },
          now,
          options,
        );
        continue;
      }
    }
    if (g.phase === 'voting' && g.active) {
      const ballot = g.active;
      const day = script.days[g.day] ?? [];
      const current = day.find((x) => seatId(x.target) === ballot.target)!;
      const voters = eligibleVoters(g)
        .map((p) => numberOf(p.id))
        .filter(
          (n) =>
            !current.silent?.includes(n) &&
            !Object.hasOwn(ballot.votes, seatId(n)),
        );
      if (voters.length) {
        now += 1_000;
        for (const n of voters) {
          if (table.game.phase !== 'voting') break;
          await act(
            table,
            n,
            { action: 'vote', yes: current.yes.includes(n) },
            now,
            options,
          );
        }
        continue;
      }
    }
    if (
      options.rite &&
      g.phase === 'night' &&
      (await playTurns(
        g.players.map((p) => numberOf(p.id)),
        g.night,
        (n) => view(table.game, seat(n), 1, now).rite,
        (n, c) => act(table, n, c, (now += 100), options),
      ))
    )
      continue;
    const due = [table.wake(now), nextDeadline(g, now)].filter(
      (t): t is number => t !== null,
    );
    if (!due.length) return now;
    now = Math.max(now, Math.min(...due));
    await alarm(table, now, options);
  }
  throw Error('The scripted game did not finish.');
}

/**
 * The same events at a table a person runs: the players' commands as they
 * were sent, the clock at the same moments and, for each server step, the
 * Storyteller command with the same picks.
 */
export function replayByHand(events: readonly TableEvent[], game?: Game) {
  const g = game ?? lanternsFixture();
  for (const e of events) {
    if (e.kind === 'alarm') {
      onTime(g, e.now);
      continue;
    }
    if (e.kind === 'act') {
      onTime(g, e.now);
      const c = { ...e.command };
      // A round belongs to the table that issued it.
      if (c.action === 'nightChoice')
        c.round = nightChoiceTask(g, e.actor.id)?.round;
      execute(g, e.actor, c, e.now);
      closeFullVote(g, e.now);
      continue;
    }
    const step = e.step;
    switch (step.kind) {
      case 'night-task': {
        const { choiceId: _theirs, ...fields } = step.fields;
        const mine = g.nightChoices?.[step.task]?.id;
        execute(
          g,
          host,
          // The server leaves an answer empty where it tells the truth to a
          // player whose ability fails; a person has to say so.
          settled(
            g,
            {
              action: 'night',
              task: step.task,
              night: g.night,
              ...fields,
              ...(mine && { choiceId: mine }),
            },
            e.now,
          ),
          e.now,
        );
        break;
      }
      case 'death':
        execute(
          g,
          host,
          {
            action: 'resolveDeath',
            ...step.fields,
            death: pendingDeath(g)?.id,
          },
          e.now,
        );
        break;
      case 'target':
        execute(
          g,
          host,
          { action: 'newTarget', player: step.player, target: step.target },
          e.now,
        );
        break;
      case 'dawn': {
        execute(g, host, { action: 'dawn' }, e.now);
        // At a table a person runs, the Storyteller reads the win check
        // at dawn and ends the game by hand.
        const winner = automaticWinner(g);
        if (winner)
          execute(
            g,
            host,
            { action: 'end', winner: winner.toLowerCase() },
            e.now,
          );
        break;
      }
      case 'day-end':
        // The Storyteller rules as the votes have it, then announces the
        // side the rules name or begins the night.
        if (!ruledToday(g) && dayLeader(g).leader) followVotes(g, e.now);
        else nightOrWinner(g, e.now, step.roles);
        break;
    }
  }
  return g;
}

/**
 * What a game came to, without ids, clocks or who pressed what: the two
 * tables may differ only there.
 */
export function outcome(g: Game) {
  return {
    phase: g.phase,
    day: g.day,
    night: g.night,
    winner: g.winner,
    players: g.players.map((p) => ({
      id: p.id,
      role: p.role,
      alive: p.alive,
      publicAlive: p.publicAlive,
      ghost: p.ghost,
      feared: !!p.feared,
      fearNight: p.fearNight ?? 0,
      nightDeath: p.nightDeath,
    })),
    told: g.messages
      .filter((m) => m.kind !== 'chat')
      .map((m) => `${m.to}: ${m.text}`),
    ballots: g.ballots.map((b) => ({
      by: b.by,
      target: b.target,
      votes: b.votes,
      count: b.count,
      threshold: b.threshold,
    })),
    execution: g.execution,
    travelers: g.hms?.travelerWins ?? [],
    announced: g.dawnAnnouncement?.names ?? [],
  };
}
