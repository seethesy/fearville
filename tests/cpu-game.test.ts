// Whole games with a CPU player in every seat and nobody else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYERS, type AiScript } from '../lib/ai-games/role-sets.ts';
import { setupsFor } from '../lib/game/storyteller/setups.ts';
import { aiSettings, only, play } from './ai-table.ts';

const sizes = (script: AiScript) =>
  Array.from(
    { length: PLAYERS[script][1] - PLAYERS[script][0] + 1 },
    (_, i) => PLAYERS[script][0] + i,
  );

for (const script of ['horrors', 'horrorsPlus'] as const)
  for (const players of sizes(script))
    void test(`${script} with ${players} players: every setup the AI Storyteller runs reaches a winner by itself`, () => {
      const setups = setupsFor(players, script);
      assert.ok(setups.length);
      for (const { id } of setups) {
        const { match, events } = play(
          aiSettings(script, players, `setup-${id}`, {
            roles: { from: 'preset', preset: id },
          }),
        );
        assert.equal(
          match.ending?.kind,
          'won',
          `${id}: ${JSON.stringify(match.ending)}`,
        );
        assert.deepEqual(match.checks.failed, [], id);
        assert.equal(only(events, 'end').length, 1);
        assert.equal(events.at(-1)!.type, 'end');
      }
    });

void test('the same settings play the same game choice for choice, and another seed another', () => {
  const once = (seed: string) =>
    play(aiSettings('horrorsPlus', 9, seed)).events;
  assert.deepEqual(once('again'), once('again'));
  assert.notDeepEqual(once('again'), once('other'));
});

void test('at 100% randomness every choice is random, marked so and accepted', () => {
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const { match, events } = play(
      aiSettings(script, 9, 'dice', { cpu: { randomness: 100 } }),
    );
    assert.equal(match.ending?.kind, 'won');
    let choices = 0;
    for (const e of events) {
      if (
        !('choice' in e) ||
        e.type === 'tell' ||
        e.type === 'death' ||
        !e.choice
      )
        continue;
      choices++;
      assert.equal(e.choice.random, true, JSON.stringify(e));
      assert.ok(e.choice.legal >= 1);
    }
    assert.ok(choices > 100);
    // A choice the game refuses would be a failed check.
    assert.deepEqual(match.checks.failed, []);
    assert.ok(!only(events, 'attempt').some((e) => e.expected === 'accepted'));
  }
});

void test('at 0% randomness no choice is random and every one has its reason', () => {
  const { events } = play(
    aiSettings('horrors', 8, 'calm', { cpu: { randomness: 0 } }),
  );
  for (const e of events) {
    if (
      !('choice' in e) ||
      e.type === 'tell' ||
      e.type === 'death' ||
      !e.choice
    )
      continue;
    assert.equal(e.choice.random, false);
    assert.ok(e.choice.why, JSON.stringify(e));
    assert.equal(typeof e.choice.score, 'number');
    // The choice made is the best of those it weighed.
    for (const other of e.choice.considered)
      assert.ok(other.score <= e.choice.score!, JSON.stringify(e));
  }
});

/** How often Good wins with players this able against the same Evil. */
function goodWins(skill: 'New' | 'Expert', games: number, from = 0) {
  let won = 0;
  for (let i = from; i < from + games; i++) {
    const settings = aiSettings('horrors', 8, `able-${i}`, {
      cpu: { skill: 'Skilled', randomness: 0 },
    });
    // The seats are dealt first, so only Good's skill differs.
    const { match } = play(withGood(settings, skill));
    if (match.ending?.kind === 'won' && match.ending.winner === 'good') won++;
  }
  return won / games;
}
function withGood(
  settings: ReturnType<typeof aiSettings>,
  skill: 'New' | 'Expert',
) {
  const roles = [
    'detective',
    'doctor',
    'tracker',
    'teacher',
    'judge',
    'executioner',
    'basilisk',
    'monster',
  ];
  return {
    ...settings,
    roles: { from: 'picked' as const, roles, curses: ['drunk'] },
    seats: settings.seats.map((s, i) => ({
      ...s,
      role: roles[i],
      cpu: { ...s.cpu, skill: i < 5 ? skill : ('Skilled' as const) },
    })),
  };
}
void test('able Good players win more than new ones against the same Evil', () => {
  assert.ok(goodWins('Expert', 24) > goodWins('New', 24));
});
void test('over 200 games Expert Good wins clearly more than New Good [slow]', () => {
  const [expert, fresh] = [goodWins('Expert', 200), goodWins('New', 200)];
  // Twenty points apart is over four standard errors for 200 games each.
  assert.ok(expert - fresh > 0.2, `${expert} against ${fresh}`);
});
