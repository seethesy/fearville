// Rank badges by Elo, and the words for when a friend was last there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { RANKS, rankOf } from '../lib/social/ranks.ts';
import { lastSeen } from '../lib/social/last-seen.ts';

void test('A rank starts exactly at its limit', () => {
  const at = (elo: number) => rankOf(elo).name;
  assert.equal(at(0), 'Bronze');
  assert.equal(at(1999), 'Bronze');
  assert.equal(at(2000), 'Silver');
  assert.equal(at(3999), 'Silver');
  assert.equal(at(4000), 'Gold');
  assert.equal(at(5999), 'Gold');
  assert.equal(at(6000), 'Platinum');
  assert.equal(at(7999), 'Platinum');
  assert.equal(at(8000), 'Diamond');
});

void test('Every rank picture exists and is small; a rank without one has none', () => {
  assert.deepEqual(
    RANKS.filter((r) => r.picture).map((r) => r.name),
    ['Bronze', 'Silver'],
  );
  for (const { picture } of RANKS)
    if (picture)
      assert.ok(
        statSync('public/ranks/' + picture.split('/').at(-1)).size <= 30_000,
        picture,
      );
});

void test('Last seen is told in the largest whole unit', () => {
  const now = Date.UTC(2026, 11, 20, 12);
  const minute = 60_000;
  const ago = (ms: number) => lastSeen(now - ms, now);
  assert.equal(ago(minute), 'Last seen just now');
  assert.equal(ago(5 * minute), 'Last seen 5 minutes ago');
  assert.equal(ago(60 * minute), 'Last seen 1 hour ago');
  assert.equal(ago(26 * 60 * minute), 'Last seen 1 day ago');
  assert.equal(ago(3 * 24 * 60 * minute), 'Last seen 3 days ago');
});
