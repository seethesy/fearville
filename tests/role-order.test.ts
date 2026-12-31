// Role lists: a team's Standard roles, then its Plus roles, each by main
// category, then from the lowest to the highest strength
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
/** The ids of a script's team as a list shows them. */
const ordered = (script: string, team: string) =>
  inRoleOrder(scriptRoles(script), idOf)
    .map(idOf)
    .filter((id) => role(id)!.team === team);
/** Those of one version, by category. */
function shown(script: string, team: string, plus: boolean) {
  const groups: Record<string, string[]> = {};
  for (const id of ordered(script, team))
    if (!!role(id)!.plus === plus) (groups[roleCategory(id)] ??= []).push(id);
  return Object.entries(groups);
}

void test('Horrors of Fearville stands by category, then by strength', () => {
  assert.deepEqual(shown('horrorsPlus', 'townsfolk', false), [
    ['Knowledge', ['carpenter', 'hoflibrarian', 'teacher']],
    [
      'Investigation',
      [
        'mortician',
        'judge',
        // Equally strong, so by name.
        'detective',
        'apothecary',
        'watchman',
      ],
    ],
    ['Defense', ['pastor', 'doctor']],
    ['Utility', ['vigilante']],
  ]);
  assert.deepEqual(shown('horrorsPlus', 'townsfolk', true), [
    ['Knowledge', ['mayor']],
    ['Investigation', ['tracker']],
    ['Defense', ['magistrate', 'bodydouble']],
    ['Utility', ['hunter', 'exorcist', 'hofmedium']],
  ]);
  assert.deepEqual(shown('horrorsPlus', 'minion', false), [
    ['Disruption', ['banshee', 'basilisk']],
    ['Utility', ['succubus']],
  ]);
  assert.deepEqual(shown('horrorsPlus', 'minion', true), [
    ['Disruption', ['hexer']],
    ['Utility', ['sphinx']],
  ]);
});

void test('each team of both scripts lists its Standard roles, then its Plus roles', () => {
  for (const script of ['horrorsPlus', 'celestialsPlus'])
    for (const team of TEAM_ORDER) {
      const plus = ordered(script, team).map((id) => !!role(id)!.plus);
      assert.deepEqual(
        plus,
        plus.toSorted((a, b) => Number(a) - Number(b)),
        `${script} ${team}`,
      );
    }
});

void test('a Traveler has no category and stands by strength, then by name', () => {
  for (const plus of [false, true]) {
    const travelers = inRoleOrder(scriptRoles('horrorsPlus'), idOf).filter(
      (r) => r.team === 'traveler' && !!r.plus === plus,
    );
    assert.ok(travelers.every((r) => roleCategory(r.id) === ''));
    for (const [i, r] of travelers.slice(1).entries()) {
      const before = travelers[i];
      const by = roleRating(r.id)!.strength - roleRating(before.id)!.strength;
      assert.ok(by > 0 || (by === 0 && before.name.localeCompare(r.name) < 0));
    }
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

void test('Divine Celestials lists its roles in the order of its roster', () => {
  assert.deepEqual(
    inRoleOrder(scriptRoles('celestialsPlus'), idOf).map(idOf),
    HMS_ROLES.map(idOf),
  );
});

void test('every role has its place, and the Horrors teams their strength rising', () => {
  const ranked = rankedRoles();
  assert.deepEqual(
    ranked.map(([id]) => id).sort(),
    [...HOF_ROLES, ...HMS_ROLES].map(idOf).sort(),
  );
  const horrors = new Set(HOF_ROLES.map(idOf));
  const order = ranked.filter(([id]) => horrors.has(id));
  for (const [i, [id, category]] of order.slice(1).entries()) {
    const [before, categoryBefore] = order[i];
    const [team, teamBefore] = [id, before].map((r) =>
      TEAM_ORDER.indexOf(role(r)!.team),
    );
    assert.ok(team >= teamBefore, id);
    const sameVersion = !!role(id)!.plus === !!role(before)!.plus;
    if (team === teamBefore && sameVersion && category === categoryBefore)
      assert.ok(
        roleRating(id)!.strength >= roleRating(before)!.strength,
        `${before}, ${id}`,
      );
  }
});

void test('the Rules page lists each team in this order', () => {
  for (const [script, plus] of [
    ['horrors', 'horrorsPlus'],
    ['holyMoonStars', 'celestialsPlus'],
  ] as const)
    for (const { id, side, items } of scriptSections(script))
      if (side && side !== 'curse')
        assert.deepEqual(
          items.map((item) => item.id.replace(/^role-/, '')),
          ordered(plus, side),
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
