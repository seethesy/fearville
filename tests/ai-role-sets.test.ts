// An AI game can start from any set of roles that keeps the script's counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countsFor,
  PLAYERS,
  pickedSetup,
  randomSet,
  type RoleSet,
  roleSetIssue,
  type AiScript,
} from '../lib/ai-games/role-sets.ts';
import { drawsFor } from '../lib/game/cpu/draw.ts';
import { rolesIssue } from '../lib/ai-games/settings.ts';
import { startMatch } from '../lib/ai-games/match.ts';
import { setupsFor } from '../lib/game/storyteller/setups.ts';
import { automaticIssue } from '../lib/game/storyteller/director.ts';
import { aiSettings, play } from './ai-table.ts';

const random = (seed: string) => {
  const draw = drawsFor(seed, 'test');
  let n = 0;
  return () => draw(String(n++));
};
const drawn = (...asked: Parameters<typeof randomSet>): RoleSet => {
  const set = randomSet(...asked);
  assert.ok(set, 'no legal set could be drawn');
  return set;
};
const sorted = (ids: readonly string[]) => ids.toSorted().join();
const listed = (script: AiScript, players: number, roles: readonly string[]) =>
  setupsFor(players, script).some((s) => sorted(s.roles) === sorted(roles));

for (const [script, from, to] of [
  ['horrors', 5, 10],
  ['horrorsPlus', 8, 12],
  ['horrorsPlus', 13, 16],
  ['horrorsPlus', 17, 20],
] as const)
  void test(`any legal set starts and finishes: ${script}, ${from} to ${to} players`, () => {
    let unlisted = 0;
    for (let players = from; players <= to; players++)
      for (let i = 0; i < (players > 12 ? 1 : 3); i++) {
        const seed = `set-${players}-${i}`;
        const set = drawn(script, players, random(seed));
        assert.equal(roleSetIssue(script, players, set), '');
        if (!listed(script, players, set.roles)) unlisted++;
        const { match } = play(
          aiSettings(script, players, seed, {
            roles: { from: 'picked', ...set },
          }),
        );
        assert.equal(match.ending?.kind, 'won', JSON.stringify(match.ending));
        assert.deepEqual(match.checks.failed, []);
        assert.equal(
          sorted(match.game.players.map((p) => p.role)),
          sorted(set.roles),
        );
      }
    assert.ok(unlisted, 'every set drawn was a listed one');
  });

void test('a set that misses a count is refused, and the team is named', () => {
  const set = drawn('horrors', 8, random('short'));
  const swap = (from: string, to: string) => ({
    ...set,
    roles: set.roles.map((r) => (r === from ? to : r)),
  });
  const haunt = set.roles.find((r) =>
    ['basilisk', 'banshee', 'succubus'].includes(r),
  )!;
  const other = ['basilisk', 'banshee', 'succubus'].find((r) => r !== haunt)!;
  const villager =
    set.roles.find(
      (r) =>
        r === 'doctor' || r === 'judge' || r === 'teacher' || r === 'vigilante',
    ) ?? set.roles[0];
  assert.match(
    roleSetIssue('horrors', 8, swap(villager, other)),
    /^(Villagers: 4 picked, 5 needed|Haunts?: 2 picked, 1 needed)\.$/,
  );
  assert.match(
    roleSetIssue('horrors', 8, {
      roles: set.roles.slice(1),
      curses: set.curses,
    }),
    /picked, \d needed\.$/,
  );
  assert.match(
    roleSetIssue('horrors', 8, { roles: set.roles, curses: [] }),
    /^Curses: 0 picked, 1 needed\.$/,
  );
  assert.throws(
    () =>
      startMatch(
        aiSettings('horrors', 8, 'short', {
          roles: { from: 'picked', ...swap(haunt, 'nobody') },
        }),
      ),
    /./,
  );
  // Each size has its own counts.
  for (const script of ['horrors', 'horrorsPlus'] as const)
    for (let n = PLAYERS[script][0]; n <= PLAYERS[script][1]; n++)
      assert.equal(
        Object.values(countsFor(script, n)!.teams).reduce((a, b) => a + b),
        n,
      );
});

void test('a role fixed to a seat is dealt there, whatever the rest is', () => {
  for (let i = 0; i < 10; i++) {
    const m = startMatch(
      aiSettings('horrors', 7, `fixed-${i}`, {
        seats: { 2: { role: 'monster' }, 5: { role: 'teacher' } },
      }),
    );
    assert.equal(m.game.players[1].role, 'monster');
    assert.equal(m.game.players[4].role, 'teacher');
  }
  const seats = (...roles: string[]) =>
    Array.from({ length: 7 }, (_, i) => ({ role: roles[i] ?? '' }));
  assert.match(
    rolesIssue('horrors', seats('monster', 'wraith'), { from: 'random' }),
    /2 picked, 1 needed/,
  );
  assert.match(
    rolesIssue('horrors', seats('teacher', 'teacher'), { from: 'random' }),
    /same role/,
  );
  assert.match(
    rolesIssue('horrors', seats('ghoul'), { from: 'random' }),
    /cannot be in this game/,
  );
});

void test('a real table with the same unlisted set is still refused', () => {
  let i = 0;
  let set = drawn('horrors', 8, random('real'));
  while (listed('horrors', 8, set.roles))
    set = drawn('horrors', 8, random(`real-${i++}`));
  const { game } = startMatch(
    aiSettings('horrors', 8, 'real', { roles: { from: 'picked', ...set } }),
  );
  // An AI game names what it asked for. A real table has no way to.
  assert.equal(automaticIssue(game, pickedSetup(set)), '');
  assert.equal(automaticIssue(game), 'roles');
});
