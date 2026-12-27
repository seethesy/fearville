// A CPU player is shown what a person in its seat would be shown and nothing
// else. Two things hold that: its code cannot reach the game, and what it is
// handed is the seat's own page, what the whole table sees, and its memory of
// the two.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { nextAt, startMatch, step } from '../lib/ai-games/match.ts';
import { sightOf } from '../lib/ai-games/moment.ts';
import { nightDecision } from '../lib/game/cpu/night.ts';
import { nominateDecision, voteDecision } from '../lib/game/cpu/day.ts';
import { talkDecision } from '../lib/game/cpu/talk.ts';
import { think } from '../lib/game/cpu/think.ts';
import { view } from '../lib/game/view.ts';
import { aiSettings } from './ai-table.ts';

const CPU = 'lib/game/cpu/';

void test('no CPU file can reach the game, the engine or the Storyteller', () => {
  // Values may come from the CPU folder itself and the public list of roles.
  // Types are erased, and the only types of the game named are its view's.
  const VALUES = /^\.\/|^\.\.\/types(\/roles)?\.ts$/;
  const TYPES = /^\.\/|^\.\.\/(types(\/\w+)?|view)\.ts$/;
  for (const file of readdirSync(CPU)) {
    const text = readFileSync(CPU + file, 'utf8');
    for (const [, kind, from] of text.matchAll(
      /import\s+(type\s+)?[^;]*?from\s+'([^']+)'/g,
    ))
      assert.match(from, kind ? TYPES : VALUES, `${file} imports ${from}`);
    assert.doesNotMatch(text, /import\(/, `${file} imports while running`);
    assert.doesNotMatch(
      text.replaceAll(/\/\/.*|\/\*[^]*?\*\//g, ''),
      /\bGame\b|\bPlayer\b/,
      `${file} names the game or its players`,
    );
  }
});

const NOBODY = { id: '', host: false };
/** Everything a seat might decide now. */
function decisions(sight: ReturnType<typeof sightOf>) {
  const draw = () => 0.5;
  const thought = think(sight);
  return JSON.stringify([
    thought,
    nightDecision(sight, thought, draw),
    nominateDecision(sight, thought, draw),
    voteDecision(sight, thought, draw),
    talkDecision(sight, thought, draw, 'day', null),
  ]);
}

for (const [script, players] of [
  ['horrors', 8],
  ['horrorsPlus', 11],
] as const)
  void test(`${script}: a CPU is handed the page its player would get, and nothing it decides moves when a secret does`, () => {
    const m = startMatch(aiSettings(script, players, 'sight'));
    let compared = 0;
    for (let n = 0; !m.ending; n++) {
      step(m);
      if (m.ending || n % 9) continue;
      const seat = m.game.players[(n / 9) % players].id;
      const page = view(m.game, { id: seat, host: false }, m.revision, m.now);
      const sight = sightOf(m, seat);
      // The page is the very one a person would be sent, no field more.
      assert.deepEqual(sight.view, page);
      assert.deepEqual(Object.keys(sight).toSorted(), ['mind', 'open', 'view']);
      assert.equal(sight.mind.seat, seat);

      // Give somebody whose role this seat was never told another one, and
      // point their night choice elsewhere: neither the page nor what the
      // seat makes of it may move.
      const other = m.game.players.find(
        (p) =>
          p.id !== seat &&
          !sight.mind.mates.includes(p.id) &&
          sight.mind.boss !== p.id &&
          !Object.keys(sight.mind.glimpsed).length,
      );
      if (!other) continue;
      const before = decisions(sight);
      const twin = structuredClone(m);
      const them = twin.game.players.find((p) => p.id === other.id)!;
      them.role = them.shown = them.role === 'judge' ? 'teacher' : 'judge';
      them.notes = 'A secret';
      them.curse = undefined;
      const theirs = twin.game.nightChoiceTasks?.find(
        (t) => t.player === other.id,
      );
      const choice = theirs && twin.game.nightChoices?.[theirs.key];
      if (choice) choice.target = choice.target === 's1' ? 's2' : 's1';
      assert.equal(
        decisions(sightOf(twin, seat)),
        before,
        `${seat} at ${twin.stretch} noticed ${other.id}`,
      );
      compared++;
    }
    assert.ok(compared > 15, `only ${compared} compared`);
  });

void test('what the whole table knows is read from the page of somebody with no seat', () => {
  const m = startMatch(aiSettings('horrors', 7, 'open'));
  while (!m.ending && m.game.day < 2) step(m);
  const open = JSON.stringify(m.open);
  for (const p of m.game.players) {
    assert.ok(!('role' in (m.open.seats.find((s) => s.id === p.id) ?? {})));
    for (const x of m.game.messages.filter((x) => x.to === p.id))
      assert.ok(!open.includes(JSON.stringify(x.text)));
  }
  const page = view(m.game, NOBODY, m.revision, m.now);
  assert.deepEqual(
    m.open.seats.map((s) => s.name),
    page.players.map((p) => p.name),
  );
  assert.ok(nextAt(m)! > m.now);
});
