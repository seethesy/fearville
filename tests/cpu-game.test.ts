// Whole games with a CPU player in every seat and nobody else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYERS, type AiScript } from '../lib/ai-games/role-sets.ts';
import { setupsFor } from '../lib/game/storyteller/setups.ts';
import type { MatchEvent, Weighed } from '../lib/ai-games/events.ts';
import type { Archetype, Skill } from '../lib/game/cpu/types.ts';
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

void test('in a game from before hunches, at 100% randomness every choice is random, marked so and accepted', () => {
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const { match, events } = play(
      aiSettings(script, 9, 'dice', {
        cpu: { hunches: undefined, randomness: 100 },
      }),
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

void test('with no hunches no choice is random or a hunch, and every one has its reason', () => {
  const { events } = play(
    aiSettings('horrors', 8, 'calm', { cpu: { hunches: 0 } }),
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
    assert.equal((e.choice as Weighed).hunch, undefined);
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
      cpu: { skill: 'Skilled', hunches: 0 },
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
    'pastor',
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

/** Every choice of these games, with who made it. */
const choicesOf = (events: readonly MatchEvent[]) =>
  events.flatMap((e) =>
    e.type === 'visit' ||
    e.type === 'nominate' ||
    e.type === 'vote' ||
    e.type === 'declare' ||
    e.type === 'say'
      ? [e]
      : [],
  );
function hunchesAt(
  hunches: number,
  cpu: { skill?: Skill; archetype?: Archetype } = {},
  games = 6,
) {
  const all = [];
  const costs: number[] = [];
  const kinds: Record<string, number> = {};
  for (let i = 0; i < games; i++) {
    const { match, events } = play(
      aiSettings('horrors', 9, `hunch-${i}`, { cpu: { hunches, ...cpu } }),
    );
    assert.deepEqual(match.checks.failed, []);
    for (const e of choicesOf(events)) {
      all.push(e);
      const { hunch } = e.choice;
      if (!hunch) continue;
      costs.push(hunch.cost);
      kinds[hunch.kind] = (kinds[hunch.kind] ?? 0) + 1;
    }
  }
  return { all, costs, kinds, share: costs.length / all.length };
}

void test('more hunches make more choices a hunch, and at 100% every one is still legal', () => {
  const shares = [0, 20, 60, 100].map((n) => hunchesAt(n).share);
  assert.equal(shares[0], 0);
  for (let i = 1; i < shares.length; i++)
    assert.ok(shares[i] > shares[i - 1] + 0.05, shares.join());
});

void test('no hunch turns a player against their own side', () => {
  for (let i = 0; i < 6; i++) {
    const { match, events } = play(
      aiSettings('horrorsPlus', 11, `loyal-${i}`, { cpu: { hunches: 100 } }),
    );
    for (const e of choicesOf(events)) {
      if (!e.choice.hunch) continue;
      const { mates, boss, seat } = match.minds.find((m) => m.seat === e.seat)!;
      const own = [seat, boss, ...mates];
      const against =
        e.type === 'visit'
          ? e.targets
          : e.type === 'nominate' || (e.type === 'vote' && e.yes)
            ? [e.target]
            : e.type === 'say' && e.claim?.kind === 'accuse'
              ? [e.claim.target]
              : [];
      // Those told nothing of each other cannot spare who they do not know.
      if (boss)
        for (const id of against)
          assert.ok(!own.includes(id), JSON.stringify(e));
    }
  }
});

void test('small mistakes are commoner than large ones, and an Expert’s largest is smaller than a new player’s', () => {
  const fresh = hunchesAt(100, { skill: 'New' }, 8).costs;
  const able = hunchesAt(100, { skill: 'Expert' }, 8).costs;
  for (const [costs, reach] of [
    [fresh, 0.5],
    [able, 0.14],
  ] as const) {
    const small = costs.filter((c) => c <= reach / 2).length;
    assert.ok(small > costs.length / 2, `${small} of ${costs.length}`);
  }
  assert.ok(Math.max(...able) < Math.max(...fresh));
});

void test('a feeling about somebody lasts for days, and a Follower goes with the table more than a Sleuth', () => {
  const about = new Map<string, Set<number>>();
  for (let i = 0; i < 12; i++) {
    const { events } = play(
      aiSettings('horrors', 10, `gut-${i}`, {
        cpu: { hunches: 100, archetype: 'Chaotic' },
      }),
    );
    for (const e of choicesOf(events))
      if (e.choice.hunch?.kind === 'gut') {
        const key = `${i} ${e.seat} ${e.choice.why}`;
        about.set(key, (about.get(key) ?? new Set()).add(e.cycle));
      }
  }
  assert.ok([...about.values()].some((days) => days.size > 1));

  const follows = (archetype: Archetype) => {
    const { kinds, all } = hunchesAt(100, { archetype });
    return (kinds.follow ?? 0) / all.length;
  };
  assert.ok(follows('Follower') > 1.5 * follows('Sleuth'));
});

void test('a Breaker still tries what is refused, whatever its hunches', () => {
  for (const hunches of [0, 100]) {
    const { events } = play(
      aiSettings('horrors', 8, 'breaks', {
        cpu: { archetype: 'Breaker', hunches },
      }),
    );
    assert.ok(only(events, 'attempt').some((e) => !e.accepted));
  }
});
