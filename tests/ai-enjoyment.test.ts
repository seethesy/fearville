// How much each player is likely to have enjoyed an AI game: every part on
// small games written by hand, and the score made of the parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PART_IDS,
  PARTS,
  scored,
  scoreOf,
  tableScore,
  WEIGHTS,
  type Parts,
} from '../lib/ai-games/enjoyment.ts';
import type { LogSeat } from '../lib/ai-games/entries.ts';
import { partsOf, storyOf } from '../lib/ai-games/parts.ts';
import { statsOf } from '../lib/ai-games/stats.ts';
import type { WinningSide } from '../lib/game/winner.ts';
import { aiSettings, play } from './ai-table.ts';
import {
  all,
  ballot,
  choice,
  dies,
  says,
  seatsFor,
  Story,
  visits,
} from './ai-story.ts';
import { logOf } from '../lib/ai-games/log.ts';

const SEATS = seatsFor();
const measure = (
  story: Story,
  winner: WinningSide = 'good',
  seats: readonly LogSeat[] = SEATS,
) =>
  Object.fromEntries(
    partsOf(storyOf(seats, story.events, winner)).map((p, i) => [
      seats[i].id,
      p,
    ]),
  );
const even = (n: number) =>
  Object.fromEntries(PART_IDS.map((p) => [p, n])) as Parts;
const average = (list: readonly number[]) =>
  list.reduce((a, b) => a + b, 0) / list.length;

void test('the weights are the seven that were asked for, and add up to 100', () => {
  assert.deepEqual(
    PART_IDS.map((p) => [PARTS[p].name, WEIGHTS[p]]),
    [
      ['Suspense', 20],
      ['Surprise', 15],
      ['Agency', 20],
      ['Social spark', 15],
      ['Time in the game', 10],
      ['Mastery', 10],
      ['Fairness', 10],
    ],
  );
  assert.equal(
    PART_IDS.reduce((n, p) => n + WEIGHTS[p], 0),
    100,
  );
  assert.equal(scoreOf(even(6.4)), 6.4);
  // Suspense alone is worth its weight and no more.
  assert.equal(scoreOf({ ...even(0), suspense: 10 }), 2);
  assert.equal(scoreOf({ ...even(10), social: 0 }), 8.5);
});

void test('the table scores 70% of the average player and 30% of the unhappiest quarter', () => {
  // Eight players: the quarter is the two lowest.
  const eight = [8, 7, 9, 2, 6, 8, 4, 7];
  const wanted = 0.7 * average(eight) + 0.3 * average([2, 4]);
  assert.equal(tableScore(eight), Math.round(wanted * 10) / 10);
  // Five players: a quarter is rounded up to two, and three to one.
  assert.equal(tableScore([10, 10, 10, 0, 0]), 4.2);
  assert.equal(tableScore([10, 10, 0]), Math.round(((0.7 * 20) / 3) * 10) / 10);
  assert.equal(tableScore([5]), 5);
  // A great game for three does not hide the bored.
  assert.ok(tableScore([9, 9, 9, 1, 1]) < average([9, 9, 9, 1, 1]));
  const { table, seats } = scored([even(8), even(4), even(6)]);
  assert.deepEqual(table.parts, even(6));
  assert.equal(table.score, tableScore(seats.map((s) => s.score)));
});

// Four days, and nobody sure of anything before the last of them.
const longGame = () => {
  const story = new Story();
  for (let day = 1; day <= 4; day++) {
    story.night(day, ...(day > 1 ? [dies(`p${3 + day}`)] : []));
    story.day(day);
    story.dusk(
      all(SEATS, day % 2 ? ['p1', 0.5] : ['p2', 0.5], [
        day % 2 ? 'p2' : 'p1',
        0.3,
      ]),
    );
  }
  return story.night(5, dies('p8')).day(5).end('evil');
};
const slaughter = () => {
  const story = new Story().night(
    1,
    ...['p3', 'p4', 'p5', 'p6', 'p7'].map((seat) => dies(seat)),
  );
  for (let day = 1; day <= 4; day++) {
    if (day > 1) story.night(day);
    story.day(day).dusk(all(SEATS, ['p1', 0.5], ['p2', 0.3]));
  }
  return story.end('evil');
};
const overOnDayOne = () =>
  new Story()
    .night(1)
    .day(1, ballot('p3', 'p1', ['p3', 'p4', 'p5', 'p6'], ['p1'], 4))
    .dusk(all(SEATS, ['p1', 0.9], ['p2', 0.05]))
    .end('good');

void test('a night on which most players die costs Time in the game, and a game over on day 1 has little Suspense', () => {
  const table = (story: Story, winner: WinningSide) =>
    scored(partsOf(storyOf(SEATS, story.events, winner))).table;
  const long = table(longGame(), 'evil');
  const first = table(slaughter(), 'evil');
  const short = table(overOnDayOne(), 'good');
  assert.ok(first.parts.presence < long.parts.presence - 2);
  assert.ok(short.parts.suspense < long.parts.suspense - 5);
  assert.ok(long.score > first.score && long.score > short.score);
});

void test('Suspense is how open the question was as each day ended', () => {
  const one = (chance: number, days: number) => {
    const story = new Story();
    for (let day = 1; day <= days; day++)
      story
        .night(day)
        .day(day)
        .dusk(all(SEATS, ['p1', chance], ['p2', 0]));
    return measure(story).p3.suspense;
  };
  assert.equal(one(0.5, 3), 10);
  assert.equal(one(1, 3), 0);
  assert.ok(one(0.2, 3) < one(0.4, 3));
  // There has to be time for it: one evening is a third of it at most.
  assert.equal(one(0.5, 1), 3.3);
  assert.equal(one(0.5, 6), 10);
});

void test('Surprise is how far a suspicion turned, and nobody who knew the Horror is surprised by the end', () => {
  const steady = new Story();
  const turning = new Story();
  for (let day = 1; day <= 3; day++) {
    steady
      .night(day)
      .day(day)
      .dusk(all(SEATS, ['p1', 1], ['p2', 0]));
    turning
      .night(day)
      .day(day)
      .dusk(all(SEATS, [day % 2 ? 'p4' : 'p5', 1], ['p1', 0]));
  }
  const calm = measure(steady);
  const wild = measure(turning);
  // Only the first evening taught them anything.
  assert.equal(calm.p3.surprise, 4.3);
  assert.equal(wild.p3.surprise, 10);
  // Two of eight: a player sees seven others, so 1/7 each to begin with.
  const untold = measure(new Story().night(1).day(1).end('good'));
  assert.equal(untold.p3.surprise, 4.3);
  assert.equal(untold.p1.surprise, 0);
});

void test('Agency counts the nights and days a choice changed, and not one that came to nothing', () => {
  const story = new Story()
    .night(
      1,
      visits('p1', 'monster', 'p7'),
      visits('p3', 'doctor', 'p4'),
      visits('p6', 'detective', 'p1', 'p2'),
      {
        type: 'tell',
        seat: 'p6',
        role: 'detective',
        sent: [],
        true: true,
        effects: [],
      },
      dies('p7'),
    )
    .day(1, ballot('p4', 'p2', ['p4', 'p5', 'p6'], ['p1', 'p2'], 3), {
      type: 'execution',
      seat: 'p2',
      why: 'led the vote',
    })
    .night(2, visits('p1', 'monster', 'p4'), visits('p3', 'doctor', 'p4'), {
      ...dies('p4'),
      died: false,
      spared: 'the Doctor',
    })
    .day(2, ballot('p5', 'p8', ['p5', 'p6'], ['p3', 'p4'], 3))
    .end('evil');
  const { p1, p3, p4, p5, p6, p7, p8 } = measure(story, 'evil');
  // Four nights and days: two of three are full marks.
  const share = (n: number) => Math.round((n / (8 / 3)) * 100) / 10;
  // The Horror killed once. Its second kill was stopped, by the Doctor.
  assert.equal(p1.agency, share(1));
  // The Doctor saved one player and stopped a vote that was one short.
  assert.equal(p3.agency, share(2));
  // One nominated and stopped a vote; one voted; one learned and voted.
  assert.equal(p4.agency, share(2));
  assert.equal(p5.agency, share(1));
  assert.equal(p6.agency, share(2));
  assert.equal(p7.agency, 0);
  assert.equal(p8.agency, 0);
});

void test('Social spark counts what was believed, what landed and who was spoken up for, once a day', () => {
  const role = { kind: 'role', role: 'teacher' } as const;
  const story = new Story()
    .night(1)
    .day(
      1,
      says('p2', role, false),
      says('p2', role, false),
      says('p4', role, true),
      says('p5', { kind: 'accuse', target: 'p4', of: 'horror' }),
      says('p6', { kind: 'accuse', target: 'p8', of: 'horror' }),
      says('p3', { kind: 'defend', target: 'p7' }),
      says('p3', { kind: 'defend', target: 'p3' }),
    )
    .dusk(all(SEATS, ['p4', 0.6], ['p1', 0.2]))
    .end('evil');
  const parts = measure(story, 'evil');
  const spark = 4;
  assert.equal(parts.p2.social, spark, 'a lie nobody saw through');
  assert.equal(parts.p4.social, 0, 'everybody suspects them');
  assert.equal(parts.p5.social, spark, 'the accusation landed');
  assert.equal(parts.p6.social, 0, 'nobody followed the accusation');
  assert.equal(parts.p7.social, spark, 'somebody spoke up for them');
  assert.equal(parts.p3.social, 0, 'speaking for oneself is nothing');
});

void test('Time in the game: a player who dies on night 1 has as much of it as they still take part in', () => {
  const vote = (day: number) => ({
    type: 'vote' as const,
    seat: 'p5',
    target: 'p' + day,
    yes: true,
    choice,
  });
  const story = new Story()
    .night(1, dies('p4'), dies('p5'))
    .day(1, vote(1))
    .night(2)
    .day(2, vote(2))
    .end('evil');
  const { p3, p4, p5 } = measure(story, 'evil');
  assert.equal(p3.presence, 10);
  assert.equal(p4.presence, 2.5);
  // Two days of the four count for half.
  assert.equal(p5.presence, 5);
});

void test('Mastery is the average of what a player had the chance to show', () => {
  const story = new Story()
    .night(1)
    .day(
      1,
      says('p3', { kind: 'accuse', target: 'p1', of: 'horror' }),
      says('p4', { kind: 'accuse', target: 'p5', of: 'horror' }),
      ballot('p3', 'p1', ['p3'], ['p4', 'p2'], 4),
    )
    .dusk(all(SEATS, ['p1', 0.5], ['p5', 0.3]))
    .end('evil');
  const { p2, p3, p4, p8 } = measure(story, 'evil');
  // A right vote, a right accusation and half a read.
  assert.equal(p3.mastery, 8.3);
  assert.equal(p4.mastery, 1.7);
  // An Evil player's no kept the Horror alive, and half the town is not sure.
  assert.equal(p2.mastery, 7.5);
  assert.equal(p8.mastery, 5);
});

void test('Fairness is the same for all, and lower the surer one side was of it late', () => {
  const late = (chance: number) => {
    const story = new Story();
    for (let day = 1; day <= 4; day++)
      story
        .night(day)
        .day(day, ballot('p3', 'p1', ['p3', 'p4', 'p5'], [], 4))
        .dusk(all(SEATS, ['p1', day > 2 ? chance : 0.5], ['p2', 0]));
    const parts = Object.values(measure(story.end('evil'), 'evil'));
    assert.equal(new Set(parts.map((p) => p.fairness)).size, 1);
    return parts[0].fairness;
  };
  assert.ok(late(0.5) > late(0.2));
  assert.ok(late(0.2) > late(0));
  assert.ok(late(0.5) > late(1));
});

void test('a game nobody wins has no score', () => {
  const story = longGame();
  const { enjoyment, seats } = statsOf(SEATS, story.events, {
    kind: 'stuck',
    reason: 'Nothing happened',
    last: 'dusk',
  });
  assert.equal(enjoyment, null);
  assert.ok(seats.every((s) => s.enjoyment === null && s.won === null));
  assert.equal(statsOf(SEATS, [], { kind: 'stopped' }).enjoyment, null);
});

void test('the same settings and seed give the same score, and every part of a real game is out of 10', () => {
  const once = () => {
    const { match, events } = play(aiSettings('horrorsPlus', 9, 'again'));
    return logOf(match, events, {
      id: 1,
      place: 1,
      of: 1,
      speeds: [8],
      realMs: 1,
      app: 'a',
      policy: 'p',
      bots: 1,
    }).result;
  };
  const first = once();
  assert.deepEqual(first, once());
  for (const e of [first.enjoyment!, ...first.seats.map((s) => s.enjoyment!)])
    for (const n of [e.score, ...Object.values(e.parts)])
      assert.ok(
        n >= 0 && n <= 10 && Number.isInteger(Math.round(n * 1e6) / 1e5),
      );
});
