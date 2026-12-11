import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollEdges } from '../hooks/use-scroll-edges.ts';

// FEAR-22: the Sphinx street cue shows on each edge that hides content.
void test('no cue when the street fits', () => {
  assert.deepEqual(
    scrollEdges({ scrollLeft: 0, clientWidth: 900, scrollWidth: 900 }),
    {
      start: false,
      end: false,
    },
  );
  assert.deepEqual(
    scrollEdges({ scrollLeft: 0, clientWidth: 900, scrollWidth: 901 }),
    {
      start: false,
      end: false,
    },
  );
});

void test('east cue only at the west end of a long street', () => {
  assert.deepEqual(
    scrollEdges({ scrollLeft: 0, clientWidth: 332, scrollWidth: 560 }),
    {
      start: false,
      end: true,
    },
  );
});

void test('both cues in the middle of the street', () => {
  assert.deepEqual(
    scrollEdges({ scrollLeft: 100, clientWidth: 332, scrollWidth: 560 }),
    {
      start: true,
      end: true,
    },
  );
});

void test('west cue only at the east end, allowing sub-pixel scroll positions', () => {
  assert.deepEqual(
    scrollEdges({ scrollLeft: 228, clientWidth: 332, scrollWidth: 560 }),
    {
      start: true,
      end: false,
    },
  );
  assert.deepEqual(
    scrollEdges({ scrollLeft: 227.4, clientWidth: 332, scrollWidth: 560 }),
    {
      start: true,
      end: false,
    },
  );
});
