// Suspicion that somebody is the Jester, who wins alone when executed: who
// comes under it, whom it saves from a vote, and where it plays no part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { voteDecision } from '../lib/game/cpu/day.ts';
import { jesterInPlay } from '../lib/game/cpu/jester.ts';
import { think } from '../lib/game/cpu/think.ts';
import type { Match } from '../lib/ai-games/state.ts';
import { only, play, aiSettings } from './ai-table.ts';
import { dealt, forget, says, sightOf, until, votingOn } from './cpu-seat.ts';

const DRAW = () => 0.5;
const TEN = [
  'detective',
  'doctor',
  'pastor',
  'teacher',
  'judge',
  'vigilante',
  'jester',
  'watchman',
  'basilisk',
  'monster',
];
const table = (seed: string, roles = TEN) =>
  forget(
    until(dealt('horrors', roles, seed), (m) => m.game.phase === 'discovery'),
  );
/** Seat 7 asks for the vote and changes their claim from one role to another. */
function recklessly(m: Match) {
  says(m, 's7', { kind: 'role', role: 'apothecary' });
  says(m, 's7', { kind: 'role', role: 'mortician' });
  says(m, 's7', { kind: 'dare' });
}
const voteOf = (m: Match, seat: string, target: string) => {
  const sight = votingOn(m, seat, target);
  return voteDecision(sight, think(sight), DRAW)!;
};

void test('a player who asks to be executed and claims recklessly is taken for a Jester and spared', () => {
  const m = table('reckless');
  const before = think(sightOf(m, 's1')).jester.s7;
  recklessly(m);
  const after = think(sightOf(m, 's1')).jester.s7;
  assert.ok(after > before + 0.2, `${before} to ${after}`);
  for (const seat of ['s1', 's2', 's3', 's6']) {
    const vote = voteOf(m, seat, 's7');
    assert.equal(vote.value, false, `${seat}: ${vote.why}`);
    assert.match(vote.why, /may be the Jester \(\d+%\): .+\. Then we lose/);
  }
});

void test('strong evidence that they are the Horror still gets a yes', () => {
  const m = table('strong');
  recklessly(m);
  // The Detective learned that it is one of two, and that it is not the other.
  m.minds[0].results = [
    {
      night: 1,
      result: { ability: 'detective', seats: ['s7', 's8'], yes: true },
    },
    {
      night: 1,
      result: { ability: 'detective', seats: ['s8', 's9'], yes: false },
    },
    {
      night: 1,
      result: { ability: 'detective', seats: ['s7', 's10'], yes: true },
    },
  ];
  const vote = voteOf(m, 's1', 's7');
  assert.equal(vote.value, true, vote.why);
  assert.doesNotMatch(vote.why, /Jester/);
});

void test('with no Jester possible, votes are the same as without the suspicion', () => {
  const roles = TEN.slice(0, 5).concat('basilisk', 'monster');
  const m = table('none', roles);
  says(m, 's4', { kind: 'role', role: 'judge' });
  says(m, 's4', { kind: 'role', role: 'pastor' });
  says(m, 's4', { kind: 'dare' });
  for (const { id } of m.open.seats) {
    const sight = votingOn(m, id, 's4');
    assert.equal(jesterInPlay(sight), 0);
    const thought = think(sight);
    assert.deepEqual(
      voteDecision(sight, thought, DRAW),
      voteDecision(sight, { ...thought, jester: {}, jesterWhy: {} }, DRAW),
    );
  }
});

void test('a new player hardly thinks of it, and an able one tells it from a slip', () => {
  const read = (skill: 'New' | 'Expert') => {
    const m = table('skills');
    for (const mind of m.minds) mind.cpu = { ...mind.cpu, skill };
    recklessly(m);
    return think(sightOf(m, 's1')).jester.s7;
  };
  assert.ok(read('Expert') > 2 * read('New'));
});

/** Jesters who win and shots on the first day, over the same deals. */
void test('over 300 games of ten a Jester seldom wins and a Vigilante mostly waits [slow]', () => {
  const seen = { jester: 0, won: 0, shots: 0, first: 0 };
  for (let i = 0; i < 300; i++) {
    const { match, events } = play(aiSettings('horrors', 10, `patient-${i}`));
    const { ending } = match;
    if (match.game.players.some((p) => p.role === 'jester')) {
      seen.jester++;
      if (ending?.kind === 'won' && ending.winner === 'jester') seen.won++;
    }
    for (const e of only(events, 'declare'))
      if (e.what === 'kill' && e.target) {
        seen.shots++;
        if (e.cycle === 1) seen.first++;
      }
  }
  assert.ok(seen.jester > 40 && seen.shots > 40, JSON.stringify(seen));
  assert.ok(seen.first <= seen.shots / 2, JSON.stringify(seen));
  assert.ok(seen.won, 'no Jester won at all');
  assert.ok(seen.won / seen.jester < 0.35, JSON.stringify(seen));
});
