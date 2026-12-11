import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ITEM_CATALOG, RETIRED_ITEMS, itemName } from '../lib/admin/catalog.ts';
import { validDeathEffect } from '../lib/game/cosmetics.ts';

void test('FEAR-45: death animations can no longer be granted, but old grants still read', () => {
  assert.ok(!ITEM_CATALOG.some((item) => item.id.startsWith('effect:')));
  assert.ok(RETIRED_ITEMS.some((item) => item.id === 'effect:embers'));
  assert.equal(itemName('effect:embers'), 'Last ember');
});

void test('FEAR-45: stored death animation ids still validate so saved data loads', () => {
  for (const id of ['spirit', 'embers', 'petals', 'mist', 'none'])
    assert.ok(validDeathEffect(id));
  assert.equal(validDeathEffect('bogus'), false);
});

void test('FEAR-45: no death-effect component or finisher CSS remains', () => {
  assert.equal(existsSync('components/death-effect.tsx'), false);
  assert.equal(existsSync('components/death-effect-picker.tsx'), false);
  const css = readFileSync('app/globals.css', 'utf8');
  assert.doesNotMatch(css, /death-fx|finisher-|death-scene|death-preview/);
});

void test('FEAR-45: the catalog migration withdraws death animations', () => {
  const sql = readFileSync('drizzle/0020_death_animation_catalog.sql', 'utf8');
  assert.match(
    sql,
    /UPDATE cosmetics SET available=0 WHERE category='death_animation'/,
  );
});
