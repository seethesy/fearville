// Comparing pairs of games: which pair comes next, what is shown of a game,
// and what the answers say of the score's weights.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import {
  AVERAGE,
  PART_IDS,
  PARTS,
  tableParts,
  WEIGHTS,
  type Parts,
  type Weights,
} from '../lib/ai-games/enjoyment.ts';
import {
  margin,
  NEEDED,
  nextPair,
  pairsIn,
  verdictOf,
  type Answer,
  type Answered,
  type Suitable,
} from '../lib/ai-games/pairs.ts';
import { answerPair, pairAt, resultsOf } from '../lib/ai-games/pairs-store.ts';
import { drawsFor } from '../lib/game/cpu/draw.ts';
import { all, stored, type Store } from './ai-kept.ts';

/** Made-up games of 5 to 12 players whose parts differ by game and player. */
const GAMES = Array.from({ length: 150 }, (_, i) => {
  const draw = drawsFor('made up', `game ${i}`);
  const players = Array.from(
    { length: 5 + (i % 8) },
    (__, seat) =>
      Object.fromEntries(
        PART_IDS.map((p) => [
          p,
          Math.round((draw(p) * 7 + draw(`${p} ${seat}`) * 3) * 10) / 10,
        ]),
      ) as Parts,
  );
  return { id: i + 1, players };
});
const suitable: Suitable[] = GAMES.map(({ id, players }) => ({
  id,
  ...tableParts(players),
  players: players.length,
}));
const partsOf = (id: number) => GAMES[id - 1].players;

/** The score of a table under other weights, worked out the long way. */
function scoreUnder(players: readonly Parts[], weights: Weights) {
  const each = players
    .map((p) => PART_IDS.reduce((n, id) => n + p[id] * weights[id], 0) / 100)
    .toSorted((a, b) => a - b);
  const mean = (list: number[]) => list.reduce((a, b) => a + b) / list.length;
  const unhappy = each.slice(0, Math.ceil(each.length / 4));
  return (mean(each) * AVERAGE + mean(unhappy) * (100 - AVERAGE)) / 100;
}
/** Answers so many pairs, as the page picks them. */
function answered(
  who: string,
  count: number,
  say: (first: number, second: number) => Answer,
): Answered[] {
  const kept: Answered[] = [];
  while (kept.length < count) {
    const [first, second] = nextPair(who, kept, suitable)!;
    kept.push({
      first,
      second,
      answer: say(first, second),
      parts: [partsOf(first), partsOf(second)],
    });
  }
  return kept;
}
const byWeights = (weights: Weights) => (first: number, second: number) => {
  const gap =
    scoreUnder(partsOf(first), weights) - scoreUnder(partsOf(second), weights);
  return Math.abs(gap) < 0.05 ? 'same' : gap > 0 ? 'first' : 'second';
};
const FLIPPED: Weights = {
  suspense: 5,
  surprise: 5,
  agency: 10,
  social: 45,
  presence: 15,
  mastery: 15,
  fairness: 5,
};

void test('answers made with known weights give back weights close to them, and say they are better', () => {
  const verdict = verdictOf(answered('ann', 150, byWeights(FLIPPED)))!;
  for (const p of PART_IDS)
    assert.ok(
      Math.abs(verdict.weights[p] - FLIPPED[p]) <= 6,
      `${PARTS[p].name}: ${verdict.weights[p]} for ${FLIPPED[p]}`,
    );
  assert.equal(
    PART_IDS.reduce((n, p) => n + verdict.weights[p], 0),
    100,
  );
  assert.ok(verdict.better);
  assert.ok(verdict.unseen.proposed > verdict.unseen.today);
  assert.equal(verdict.alike, verdict.twice);
});

void test('answers made with the weights in use agree with the score, and no others are better', () => {
  const verdict = verdictOf(answered('ann', 60, byWeights(WEIGHTS)))!;
  assert.equal(verdict.agreed, verdict.decided);
  assert.ok(!verdict.better);
});

void test('random answers give no better weights, and a share near half', () => {
  const verdicts = Array.from({ length: 10 }, (_, i) => {
    const draw = drawsFor(`admin ${i}`, 'coin');
    return verdictOf(
      answered(`admin ${i}`, 40, (a, b) =>
        draw(`${a} ${b}`) < 0.5 ? 'first' : 'second',
      ),
    )!;
  });
  assert.equal(verdicts.filter((v) => v.better).length, 0);
  const near = verdicts.filter((v) => v.low < 0.5 && v.high > 0.5);
  assert.ok(near.length >= 9, String(near.length));
});

void test('nothing is said of the score before there are enough different pairs', () => {
  const say = byWeights(WEIGHTS);
  const kept = answered('ann', NEEDED + 10, say);
  const short = kept.slice(0, NEEDED);
  // Some of them came twice, so that many answers are fewer pairs.
  assert.ok(pairsIn(short) < NEEDED);
  assert.equal(verdictOf(short), null);
  assert.ok(verdictOf(kept));
  // Skipping is no answer.
  assert.equal(
    verdictOf(kept.map((a) => ({ ...a, answer: 'skip' as const }))),
    null,
  );
});

void test('pairs differ in score and in size, and some come back the other way around', () => {
  const kept = answered('ann', 48, byWeights(WEIGHTS));
  const key = (a: Answered) =>
    `${Math.min(a.first, a.second)} ${Math.max(a.first, a.second)}`;
  const twice = kept.filter(
    (a) => kept.filter((b) => key(a) === key(b)).length > 1,
  );
  assert.equal(twice.length, 16);
  for (const a of twice)
    assert.ok(kept.some((b) => b.first === a.second && b.second === a.first));
  assert.ok(kept.every((a) => a.first !== a.second));
  const gaps = kept.map((a) =>
    Math.abs(partsOf(a.first).length - partsOf(a.second).length),
  );
  assert.ok(gaps.filter((n) => n >= 3).length > kept.length / 4);
  // The better one stands first about as often as not.
  const first = kept.filter((a) => a.answer === 'first').length;
  assert.ok(first > 12 && first < 36, String(first));
  // The same admin with the same answers is asked the same, wherever they are.
  assert.deepEqual(
    nextPair('ann', kept, suitable),
    nextPair('ann', kept, suitable.toReversed()),
  );
});

void test('the margin of a share is wide for a few pairs and narrow for many', () => {
  const [low, high] = margin(24, 30);
  assert.ok(Math.abs(low - 0.627) < 0.01 && Math.abs(high - 0.905) < 0.01);
  assert.deepEqual(margin(0, 0), [0, 1]);
  const [near, far] = margin(800, 1000);
  assert.ok(far - near < 0.06);
});

// --------------------------------------------------------- the saved answers

let store: Store;
before(async () => {
  store = await stored();
});

void test('a pair is two games told from their logs, with no score, part or mark', async () => {
  const { pair, answered: count, missing } = await pairAt(store.db, 'ann');
  assert.equal(count, 0);
  assert.equal(missing, '');
  const sent = JSON.stringify(pair);
  assert.doesNotMatch(sent, /enjoyment|formula|score|mark/i);
  for (const p of PART_IDS)
    assert.ok(!sent.includes(`"${p}"`) && !sent.includes(PARTS[p].name));
  const seats = all<{ game: number; name: string; role: string }>(
    store,
    'ai_game_seats',
  );
  for (const [i, id] of [pair!.first, pair!.second].entries()) {
    const game = pair!.games![i];
    assert.deepEqual(
      game.players.map((x) => [x.name, x.role]),
      seats.filter((s) => s.game === id).map((s) => [s.name, s.role]),
    );
    assert.match(game.result, /^(Good|Evil|The Jester) wins on/);
    assert.equal(game.days[0].title, 'Night 1');
    assert.ok(game.days.every((d) => d.lines.length));
  }
});

void test('an answer is kept with who gave it, can be changed, and is one answer when sent twice', async () => {
  const { pair } = await pairAt(store.db, 'ann');
  const { n, first, second } = pair!;
  const give = (who: string, answer: Answer, at = 1) =>
    answerPair(store.db, who, { n, first, second, answer }, at);
  await give('ann', 'first');
  await give('ann', 'first', 2);
  await give('ben', 'second');
  const next = await pairAt(store.db, 'ann');
  assert.equal(next.pair!.n, 2);
  assert.equal(next.answered, 1);
  assert.equal((await pairAt(store.db, 'ann', 1)).pair!.answer, 'first');
  await give('ann', 'same', 3);
  assert.equal((await pairAt(store.db, 'ann', 1)).pair!.answer, 'same');
  assert.equal((await pairAt(store.db, 'ben', 1)).pair!.answer, 'second');
  // Another page took this place for another pair.
  await assert.rejects(
    answerPair(
      store.db,
      'ann',
      { n: 1, first: second, second: first, answer: 'first' },
      4,
    ),
    /another page/,
  );
  await assert.rejects(
    answerPair(
      store.db,
      'ann',
      { n: 2, first: 999, second, answer: 'first' },
      4,
    ),
    /no longer here/,
  );
  assert.deepEqual(await resultsOf(store.db, 'ann'), {
    answered: 1,
    admins: 1,
    left: NEEDED - 1,
    verdict: null,
  });
  // Together, the same pair of two admins is two answers.
  assert.deepEqual(await resultsOf(store.db), {
    answered: 2,
    admins: 2,
    left: NEEDED - 2,
    verdict: null,
  });
});

void test('an answer outlives the log it was given on, and too few logs are said to be missing', async () => {
  const pair = (await pairAt(store.db, 'ann', 1)).pair!;
  store.sqlite.exec(`DELETE FROM ai_game_logs WHERE game=${pair.first}`);
  const gone = await pairAt(store.db, 'ann', 1);
  assert.deepEqual(gone.pair, { ...pair, games: null });
  await answerPair(store.db, 'ann', { ...pair, answer: 'second' }, 5);
  assert.equal((await resultsOf(store.db, 'ann')).answered, 1);
  store.sqlite.exec(`DELETE FROM ai_game_logs WHERE game!=${pair.second}`);
  assert.match(
    (await pairAt(store.db, 'cat')).missing,
    /takes two finished games.*There is one\./,
  );
  store.sqlite.exec('DELETE FROM ai_game_logs');
  assert.match((await pairAt(store.db, 'cat')).missing, /There is none\./);
  assert.match((await pairAt(store.db, 'ann')).missing, /has a log any more/);
});
