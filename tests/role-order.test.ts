// Role lists by main category, then from the lowest to the highest strength
// (lib/game/hof/role-ranks.ts, lib/game/role-order.ts).
import './shown-role-order.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankedRoles } from '../lib/game/hof/role-ranks.ts';
import { roleRating } from '../lib/game/hof/strength.ts';
import { inRoleOrder, roleCategory } from '../lib/game/role-order.ts';
import { scriptSections } from '../lib/game/rules-reference.ts';
import { HMS_ROLES, HOF_ROLES, role, scriptRoles } from '../lib/game/types.ts';
import { TEAM_ORDER } from '../lib/game/types/setup.ts';

const idOf = (r: { id: string }) => r.id;
/** The ids of a script's team as a list shows them, by category. */
function shown(script: string, team: string) {
  const groups: Record<string, string[]> = {};
  for (const { id } of inRoleOrder(scriptRoles(script), idOf))
    if (role(id)!.team === team) (groups[roleCategory(id)] ??= []).push(id);
  return Object.entries(groups);
}

void test('Horrors of Fearville stands by category, then by strength', () => {
  assert.deepEqual(shown('horrorsPlus', 'townsfolk'), [
    ['Knowledge', ['carpenter', 'hoflibrarian', 'teacher', 'mayor']],
    [
      'Investigation',
      [
        'mortician',
        'judge',
        'tracker',
        // Equally strong, so by name.
        'detective',
        'apothecary',
        'watchman',
      ],
    ],
    ['Defense', ['magistrate', 'pastor', 'bodydouble', 'doctor']],
    ['Utility', ['hunter', 'vigilante', 'exorcist', 'hofmedium']],
  ]);
  assert.deepEqual(shown('horrorsPlus', 'minion'), [
    ['Disruption', ['banshee', 'basilisk', 'hexer']],
    ['Utility', ['sphinx', 'succubus']],
  ]);
  assert.deepEqual(shown('horrorsPlus', 'demon'), [
    ['Killing', ['monster', 'ghoul']],
    ['Deception', ['wraith']],
  ]);
});

void test('a Traveler has no category and stands by strength, then by name', () => {
  const travelers = inRoleOrder(scriptRoles('horrorsPlus'), idOf).filter(
    (r) => r.team === 'traveler',
  );
  assert.ok(travelers.every((r) => roleCategory(r.id) === ''));
  for (const [i, r] of travelers.slice(1).entries()) {
    const before = travelers[i];
    const by = roleRating(r.id)!.strength - roleRating(before.id)!.strength;
    assert.ok(by > 0 || (by === 0 && before.name.localeCompare(r.name) < 0));
  }
});

void test('a Standard list is the Plus list without its Plus roles', () => {
  for (const [standard, plus] of [
    ['horrors', 'horrorsPlus'],
    ['holyMoonStars', 'celestialsPlus'],
  ])
    assert.deepEqual(
      inRoleOrder(scriptRoles(standard), idOf).map(idOf),
      inRoleOrder(scriptRoles(plus), idOf)
        .filter((r) => !r.plus)
        .map(idOf),
    );
});

void test('every role has its place, its team together and its strength rising', () => {
  const order = rankedRoles();
  assert.deepEqual(
    order.map(([id]) => id).sort(),
    [...HOF_ROLES, ...HMS_ROLES].map(idOf).sort(),
  );
  for (const [i, [id, category]] of order.slice(1).entries()) {
    const [before, categoryBefore] = order[i];
    const [team, teamBefore] = [id, before].map((r) =>
      TEAM_ORDER.indexOf(role(r)!.team),
    );
    assert.ok(team >= teamBefore, id);
    if (team === teamBefore && category === categoryBefore)
      assert.ok(
        roleRating(id)!.strength >= roleRating(before)!.strength,
        `${before}, ${id}`,
      );
  }
});

void test('the Rules page lists each team and the Plus group in this order', () => {
  const ordered = (team: string) =>
    shown('horrorsPlus', team).flatMap(([, ids]) => ids);
  for (const { id, side, items } of scriptSections('horrors'))
    if (side && side !== 'curse')
      assert.deepEqual(
        items.map((item) => item.id.replace(/^role-/, '')),
        side === 'plus'
          ? ['townsfolk', 'traveler', 'minion', 'demon']
              .flatMap(ordered)
              .filter((r) => role(r)!.plus)
          : ordered(side).filter((r) => !role(r)!.plus),
        id,
      );
});

void test('a list is a sorted copy, with a role of no script last', () => {
  const list = ['witch-of-old', 'wraith', 'doctor'];
  assert.deepEqual(
    inRoleOrder(list, (id) => id),
    ['doctor', 'wraith', 'witch-of-old'],
  );
  assert.deepEqual(list, ['witch-of-old', 'wraith', 'doctor']);
});

void test('what the pages get is ids and categories, never a rating', () => {
  for (const entry of rankedRoles()) {
    assert.equal(entry.length, 2);
    assert.ok(entry.every((part) => /^[A-Za-z]*$/.test(part)));
  }
  // The module players' pages import takes only a type from the ratings' side.
  const source = readFileSync(
    new URL('../lib/game/role-order.ts', import.meta.url),
    'utf8',
  );
  for (const [line] of source.matchAll(/^import .*$/gm))
    assert.match(line, /^import type /);
});
