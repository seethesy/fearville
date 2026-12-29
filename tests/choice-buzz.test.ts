// When a player's phone buzzes about a night choice that waits off screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  watchChoice,
  type ChoiceWatch,
} from '../app/table/page/choice-buzz.ts';

/** Looks at the page twice a second, as the reminder does. */
function player(opened = true) {
  let watch: ChoiceWatch | null = null;
  let at = 0;
  return (seconds: number, choice: string | null, seen: boolean) => {
    const buzzes: string[] = [];
    for (const end = at + seconds * 1000; at < end; at += 500) {
      const next = watchChoice(watch, { choice, seen, opened, at });
      watch = next.watch;
      if (next.buzz) buzzes.push(`${next.buzz}@${at / 1000}`);
    }
    return buzzes;
  };
}

void test('off screen, a choice buzzes as it opens and every ten seconds until it is sent, passed or out of time', () => {
  const look = player();
  assert.deepEqual(look(5, null, false), []);
  assert.deepEqual(look(31, 'a', false), [
    'waiting@5',
    'waiting@15',
    'waiting@25',
    'waiting@35',
  ]);
  assert.deepEqual(look(60, null, false), []);
});

void test('the card on screen stops it, and leaving without choosing starts it again', () => {
  const look = player();
  assert.deepEqual(look(12, 'a', false), ['waiting@0', 'waiting@10']);
  assert.deepEqual(look(30, 'a', true), []);
  assert.deepEqual(look(11, 'a', false), ['waiting@42', 'waiting@52']);
});

void test('a choice that opens on the card in view gives one light tap and no double buzz on top', () => {
  const look = player();
  look(1, null, true);
  assert.deepEqual(look(0.5, 'a', true), ['tap@1']);
  // The card is covered at once: the tap was the buzz for now.
  assert.deepEqual(look(10, 'a', false), ['waiting@11']);
});

void test('a page opened onto its card gives nothing, one opened elsewhere buzzes at once', () => {
  assert.deepEqual(player(false)(30, 'a', true), []);
  assert.deepEqual(player(false)(5, 'a', false), ['waiting@0']);
});

void test('a second choice later in the night buzzes as it opens, however recent the last buzz', () => {
  const look = player();
  assert.deepEqual(look(1, 'a', false), ['waiting@0']);
  assert.deepEqual(look(1, 'b', false), ['waiting@1']);
});
