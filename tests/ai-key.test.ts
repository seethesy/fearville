// What the settings of an AI game mean: everything that can be chosen is
// explained, with the numbers it is played by.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PART_IDS, PARTS, WEIGHTS } from '../lib/ai-games/enjoyment.ts';
import { capital } from '../lib/ai-games/figures.ts';
import { KEY, TOPICS, type Topic } from '../lib/ai-games/key.ts';
import { defaultSeat, SPEEDS } from '../lib/ai-games/settings.ts';
import { ARCHETYPES, HUNCHES, SKILLS } from '../lib/game/cpu/types.ts';
import {
  STYLE_PARTS,
  STYLES,
  styleOf,
  type StyleId,
} from '../lib/game/storyteller/styles.ts';

const items = (topic: Topic, list = 0) => KEY[topic].lists[list].items;
const names = (topic: Topic, list = 0) => items(topic, list).map(([n]) => n);

void test('everything that can be chosen is explained', () => {
  assert.deepEqual(names('archetype'), [...ARCHETYPES]);
  assert.deepEqual(names('skill'), [...SKILLS]);
  assert.deepEqual(
    names('speed'),
    SPEEDS.map((s) => `${s}x`),
  );
  assert.equal(names('hunches').length, HUNCHES.length);
  assert.deepEqual(names('style'), STYLE_PARTS.map(capital));
  assert.deepEqual(names('style', 1), [
    ...Object.values(STYLES).map((s) => s.name),
    'Custom',
  ]);
  // Whatever is set for a player has an entry of its own. Only games from
  // before there were hunches have a randomness other than 0.
  const { randomness, ...set } = defaultSeat(0).cpu;
  assert.equal(randomness, 0);
  for (const setting of Object.keys(set))
    assert.ok(TOPICS.includes(setting as Topic), setting);
  // An entry that is missing would read "undefined".
  for (const topic of TOPICS) {
    const { name, says, lists } = KEY[topic];
    assert.ok(name && says.length, topic);
    for (const text of [
      ...says,
      ...lists.flatMap((l) => l.items.map(([, means]) => means)),
    ]) {
      assert.match(text, /^[A-Z].{12,}\.$/, `${topic}: ${text}`);
      assert.doesNotMatch(text, /undefined|NaN|null/, topic);
    }
  }
});

void test('a style shows the weights the AI Storyteller scores with', () => {
  for (const id of Object.keys(STYLES) as StyleId[]) {
    const [, means] = items('style', 1).find(([n]) => n === STYLES[id].name)!;
    const shown = [...means.matchAll(/(\w+) (\d+)%/g)].map(([, part, n]) => [
      part.toLowerCase(),
      Number(n),
    ]);
    assert.deepEqual(Object.fromEntries(shown), styleOf(id).weights ?? {});
  }
});

void test('enjoyment lists the parts and weights of the score, and is an estimate', () => {
  assert.deepEqual(
    names('enjoyment'),
    PART_IDS.map((p) => `${PARTS[p].name}, ${WEIGHTS[p]}%`),
  );
  assert.match(KEY.enjoyment.says[0], /^An estimate/);
});
