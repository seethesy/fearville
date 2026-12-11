import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHATS_NEW_GUEST_KEY,
  hasUnread,
  isWhatsNewSeenId,
  latestEntry,
  readGuestWhatsNew,
  seenId,
  sortedEntries,
  splitSeen,
  writeGuestWhatsNew,
} from '../lib/tutorials/whats-new.ts';
import { WHATS_NEW } from '../lib/tutorials/whats-new-entries.ts';
import { parseItems } from '../lib/tutorials/validate.ts';
import type { WhatsNewEntry } from '../lib/tutorials/types.ts';

const OLD: WhatsNewEntry = { date: '2026-12-11', points: ['First.'] };
const NEW: WhatsNewEntry = { date: '2027-01-08', points: ['Second.'] };

void test('unread: nothing seen, latest seen, then a newer entry added', () => {
  assert.equal(hasUnread([], [OLD]), true, 'nothing seen shows the dot');
  assert.equal(
    hasUnread([seenId(OLD)], [OLD]),
    false,
    'latest seen clears the dot',
  );
  assert.equal(
    hasUnread([seenId(OLD)], [NEW, OLD]),
    true,
    'a newer entry shows the dot again',
  );
  assert.equal(
    hasUnread([seenId(NEW)], [NEW, OLD]),
    false,
    'seeing the newest covers older entries',
  );
  assert.equal(hasUnread([], []), false, 'no entries, no dot');
});

void test('entries list newest first, by date', () => {
  assert.deepEqual(sortedEntries([OLD, NEW]), [NEW, OLD]);
  assert.equal(latestEntry([OLD, NEW]), NEW);
  // Two releases on one date are told apart by an explicit id.
  const same = { date: OLD.date, id: `${OLD.date}-b`, points: ['Later.'] };
  assert.notEqual(seenId(same), seenId(OLD));
  assert.equal(hasUnread([seenId(OLD)], [same, OLD]), true);
});

void test('the entries file is valid and already newest first', () => {
  assert.ok(WHATS_NEW.length > 0, 'ships at least one entry');
  const ids = WHATS_NEW.map(seenId);
  assert.equal(new Set(ids).size, ids.length, 'entry ids are unique');
  assert.deepEqual(WHATS_NEW, sortedEntries(WHATS_NEW), 'newest first');
  for (const entry of WHATS_NEW) {
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`)));
    assert.ok(entry.points.length > 0, `${entry.date} has points`);
    for (const point of entry.points) assert.ok(point.trim().length > 0);
  }
});

void test('account read state rides on tutorial progress', () => {
  const id = seenId(WHATS_NEW[0]);
  assert.equal(isWhatsNewSeenId(id), true);
  assert.equal(isWhatsNewSeenId('whats-new:1999-01-01'), false);
  assert.equal(isWhatsNewSeenId(42), false);
  assert.deepEqual(parseItems({ items: [{ id, status: 'completed' }] }), [
    { id, status: 'completed' },
  ]);
  assert.throws(() =>
    parseItems({ items: [{ id: 'whats-new:nope', status: 'completed' }] }),
  );
  assert.deepEqual(
    splitSeen([
      { id: 'walkthrough.lobby', status: 'completed' },
      { id, status: 'completed' },
    ]),
    {
      tutorials: [{ id: 'walkthrough.lobby', status: 'completed' }],
      whatsNew: [id],
    },
  );
});

void test('guests keep the newest read entry on the device', () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
  assert.deepEqual(readGuestWhatsNew(store), []);
  writeGuestWhatsNew(store, seenId(OLD));
  assert.equal(data.get(WHATS_NEW_GUEST_KEY), seenId(OLD));
  assert.equal(hasUnread(readGuestWhatsNew(store), [OLD]), false);
  assert.equal(hasUnread(readGuestWhatsNew(store), [NEW, OLD]), true);
  const broken = {
    getItem: () => {
      throw Error('blocked');
    },
    setItem: () => {
      throw Error('blocked');
    },
  };
  assert.deepEqual(readGuestWhatsNew(broken), []);
  writeGuestWhatsNew(broken, seenId(OLD));
  assert.deepEqual(readGuestWhatsNew(null), []);
});
