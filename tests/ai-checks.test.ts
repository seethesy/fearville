// The rules an AI game is held to, and the Breaker who tries to get round
// them. Each check is shown to catch a rule broken on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leaks } from '../lib/ai-games/checks.ts';
import { CHECKS, type CheckName } from '../lib/ai-games/events.ts';
import { playOut, replay, startMatch, step } from '../lib/ai-games/match.ts';
import { pageOf } from '../lib/ai-games/moment.ts';
import { ENGINE, type Engine } from '../lib/ai-games/state.ts';
import type { Game } from '../lib/game/types.ts';
import { UserError } from '../lib/http/response.ts';
import { aiSettings, only, play } from './ai-table.ts';

const breakers = (seed: string, players = 9) =>
  aiSettings('horrors', players, seed, {
    cpu: { archetype: 'Breaker', skill: 'Expert' },
  });

void test('every forbidden move a Breaker tries is refused and recorded: what, expected and what happened', () => {
  const tried = new Set<string>();
  for (const seed of ['break-1', 'break-2', 'break-3', 'break-4']) {
    const { match, events } = play(breakers(seed));
    assert.equal(match.ending?.kind, 'won');
    assert.deepEqual(match.checks.failed, []);
    for (const e of only(events, 'attempt')) {
      assert.equal(e.expected, 'refused');
      assert.equal(e.accepted, false);
      assert.equal(e.ok, true);
      assert.ok(e.tried && e.happened && e.why);
      tried.add(e.tried);
    }
  }
  // Late, repeated, out of turn, from the dead, at somebody who cannot be
  // chosen, and with a command that is the Storyteller's.
  for (const kind of [
    /too late|after the night/,
    /nominates again|a second time/,
    /out of turn|no vote open/,
    /from the dead/,
    /cannot be chosen|who is dead|not at the table/,
    /ends the day|brings on the dawn|clears a vote|ends this part/,
  ])
    assert.ok(
      [...tried].some((t) => kind.test(t)),
      `${kind} was never tried`,
    );
});

void test('a Breaker also plays legal but odd moves', () => {
  const odd = { own: 0, silent: 0, unanswered: 0, again: 0 };
  for (let i = 0; i < 6; i++) {
    const { events } = play(breakers(`odd-${i}`));
    odd.own += only(events, 'nominate').filter(
      (e) => e.target === e.seat,
    ).length;
    odd.silent += only(events, 'say').filter((e) => !e.claim).length;
    odd.unanswered += only(events, 'vote').filter((e) => e.yes === null).length;
    const last = new Map<string, string>();
    for (const e of only(events, 'visit')) {
      if (e.targets[0] && last.get(e.seat) === e.targets[0]) odd.again++;
      last.set(e.seat, e.targets[0] ?? '');
    }
  }
  for (const [kind, times] of Object.entries(odd))
    assert.ok(times > 0, `never ${kind}`);
});

/** Changes the game a real step leaves, once `when` holds. */
const after = (change: (g: Game, before: Game) => void): Partial<Engine> => ({
  turn: (g, d, revision, now) => {
    const turn = ENGINE.turn(g, d, revision, now);
    if (turn) change(turn.game, g);
    return turn;
  },
  tick: (g, now) => {
    const before = structuredClone(g);
    const changed = ENGINE.tick(g, now);
    if (changed) change(g, before);
    return changed;
  },
  execute: (g, actor, c, now) => {
    const before = structuredClone(g);
    const text = ENGINE.execute(g, actor, c, now);
    change(g, before);
    return text;
  },
});
const BROKEN: Record<
  Exclude<CheckName, 'views' | 'private'>,
  Partial<Engine>
> = {
  deaths: after((g) => {
    const dead = g.players.find((p) => !p.publicAlive);
    if (dead && g.day > 1) dead.alive = true;
  }),
  votes: after((g, before) => {
    const b = g.ballots.at(-1);
    if (b && b.id !== before.ballots.at(-1)?.id) b.count = (b.count ?? 0) + 1;
  }),
  execution: after((g, before) => {
    if (g.execution && !before.execution)
      g.execution = g.players.find(
        (p) => !g.ballots.some((b) => b.target === p.id),
      )!.id;
  }),
  winner: after((g) => {
    if (g.phase === 'ended')
      g.winner = g.winner.startsWith('Good') ? 'Evil' : 'Good';
  }),
  curses: after((g) => {
    const horror = g.players.find((p) =>
      ['monster', 'wraith'].includes(p.role),
    )!;
    horror.curse = 'drunk';
  }),
  roles: after((g) => {
    if (g.day === 2) g.players[0].role = 'teacher';
    if (g.day === 3) g.players[0].role = 'judge';
  }),
  order: after((g, before) => {
    if (before.phase === 'discovery' && g.phase === 'discussion')
      g.phase = 'dayReview';
  }),
  truth: after((g) => {
    for (const result of Object.values(g.nightResults ?? {}))
      if (g.night === 1) result.untrue = true;
  }),
  legal: {
    execute: (g, actor, c, now) => {
      if (c.action === 'nominate' && c.target !== 'nobody')
        throw new UserError('Not today.');
      return ENGINE.execute(g, actor, c, now);
    },
  },
  refused: {
    execute: (g, actor, c, now) => {
      try {
        return ENGINE.execute(g, actor, c, now);
      } catch {
        return 'Very well.';
      }
    },
  },
  errors: {
    execute: (g, actor, c, now) => {
      if (c.action === 'vote' && c.yes === true && g.day === 1)
        throw new TypeError('Something is undefined');
      return ENGINE.execute(g, actor, c, now);
    },
  },
};

for (const [name, broken] of Object.entries(BROKEN))
  void test(`a broken rule is caught and named: ${CHECKS[name as CheckName]}`, () => {
    const engine = { ...ENGINE, ...broken };
    // A game that goes on for more than two days.
    const settings = breakers('broken-1', 8);
    const m = startMatch(settings);
    const events = playOut(m, engine);
    const failed = m.checks.failed.find((f) => f.check === name);
    assert.ok(failed, JSON.stringify(m.checks.failed));
    assert.ok(failed.found);
    // It is in the game's own record, with the step that repeats it.
    const [first] = only(events, 'check').filter((e) => e.check === name);
    assert.deepEqual(
      { check: first.check, found: first.found, step: first.step },
      failed,
    );
    // The same seed reaches the same failure at that step and not before.
    const again = replay(settings, failed.step, engine);
    assert.deepEqual(
      again.checks.failed.find((f) => f.check === name),
      failed,
    );
    const before = replay(settings, failed.step - 1, engine);
    assert.ok(!before.checks.failed.some((f) => f.found === failed.found));
  });

void test('a page that shows a secret is caught', () => {
  const m = startMatch(aiSettings('horrors', 8, 'pages'));
  while (m.game.phase !== 'discussion') step(m);
  const seat = 's1';
  const page = () => structuredClone(pageOf(m, seat));
  assert.deepEqual(leaks(m.game, seat, page()), []);

  const role = page();
  Object.assign(role.players[1], { role: 'monster' });
  assert.match(leaks(m.game, seat, role)[0], /shows role of/);

  const theirs = m.game.messages.find((x) => !['all', seat].includes(x.to))!;
  const words = page();
  words.messages.push({ ...words.messages[0], text: theirs.text });
  assert.match(leaks(m.game, seat, words)[0], /words sent to somebody else/);

  const log = page();
  log.phaseLabel = m.game.log.find((l) => !l.public)!.text;
  assert.match(leaks(m.game, seat, log)[0], /Storyteller’s own log/);

  // A death in the night is nobody's to know before dawn.
  const early = page();
  early.players[1].alive = false;
  assert.match(leaks(m.game, seat, early)[0], /death too soon/);
});

void test('a game that stops moving is ended as stuck, with its last step', () => {
  const m = startMatch(aiSettings('horrors', 7, 'halt'));
  const events = playOut(m, {
    ...ENGINE,
    // The AI Storyteller falls silent on the second night.
    turn: (g, d, revision, now) =>
      g.night > 1 ? null : ENGINE.turn(g, d, revision, now),
  });
  assert.equal(m.ending?.kind, 'stuck');
  assert.ok(m.ending.kind === 'stuck' && m.ending.reason);
  assert.equal(
    m.ending.kind === 'stuck' && m.ending.last,
    `step ${m.steps}, night 2`,
  );
  assert.equal(events.at(-1)!.type, 'end');
});
