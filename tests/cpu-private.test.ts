// What CPU players say in private: who hears it, who does not, and that
// nothing but who stood together is ever seen from outside.
import test from 'node:test';
import assert from 'node:assert/strict';
import { overheard } from '../lib/ai-games/checks.ts';
import { playOut, startMatch, step } from '../lib/ai-games/match.ts';
import { ENGINE, type Match } from '../lib/ai-games/state.ts';
import { saidAloud } from '../lib/ai-games/teller.ts';
import { answerDecision, placeDecision } from '../lib/game/cpu/company.ts';
import { daysTogether } from '../lib/game/cpu/hearing.ts';
import { talkDecision } from '../lib/game/cpu/talk.ts';
import { sentence } from '../lib/game/cpu/talk-text.ts';
import { think } from '../lib/game/cpu/think.ts';
import type { Claim, Spoken } from '../lib/game/cpu/types.ts';
import { aiSettings, only, play } from './ai-table.ts';
import { dealt, forget, says, sightOf, until, whispers } from './cpu-seat.ts';

const EIGHT = [
  'detective',
  'doctor',
  'pastor',
  'teacher',
  'vigilante',
  'jester',
  'basilisk',
  'monster',
];
/** A table in Discovery with nothing said, in private or aloud. */
const table = (seed: string, cpu = {}): Match =>
  forget(
    until(
      dealt('horrors', EIGHT, seed, cpu),
      (x) => x.game.phase === 'discovery',
    ),
  );
const role = (id: string): Claim => ({ kind: 'role', role: id });
const half = () => 0.5;

void test('whoever was there knows a private line, and nobody else does', () => {
  const m = table('inside');
  whispers(m, 's1', ['s2', 's3'], role('detective'));
  const claim = (seat: string) => think(sightOf(m, seat)).claims.s1;
  for (const seat of ['s2', 's3']) assert.equal(claim(seat), 'detective');
  for (const seat of ['s4', 's5', 's6', 's7', 's8'])
    assert.equal(claim(seat), undefined, seat);
  // Nor is it with what the whole table knows.
  assert.doesNotMatch(JSON.stringify(m.open), /"detective"/);

  // Somebody who comes later hears what is said from then on.
  whispers(m, 's2', ['s1', 's3', 's4'], role('doctor'));
  assert.deepEqual(think(sightOf(m, 's4')).claims, { s2: 'doctor' });
});

void test('a game keeps every private line with those who were in the conversation, and a conversation ends with Discovery', () => {
  for (const [script, players] of [
    ['horrors', 8],
    ['horrorsPlus', 12],
  ] as const) {
    const m = startMatch(aiSettings(script, players, 'rooms'));
    const inside = new Map<number, Set<string>>();
    const heard = new Map(m.minds.map((x) => [x.seat, 0]));
    let joined = 0;
    while (!m.ending) {
      for (const e of step(m)) {
        if (e.type === 'join') {
          const there = e.begins ? new Set(e.with) : inside.get(e.room)!;
          assert.deepEqual([...there].toSorted(), e.with.toSorted());
          assert.ok(!there.has(e.seat));
          if (!e.begins) joined++;
          inside.set(e.room, there.add(e.seat));
        }
        if (e.type === 'leave') {
          const there = inside.get(e.room)!;
          for (const id of e.seats) assert.ok(there.delete(id), id);
          assert.deepEqual([...there], e.left);
          if (there.size < 2) inside.delete(e.room);
        }
        if (e.type === 'say') {
          const there = [...inside.values()].find((r) => r.has(e.seat));
          assert.deepEqual(
            e.to?.toSorted(),
            there && [...there].filter((id) => id !== e.seat).toSorted(),
          );
          if (e.to && e.claim)
            for (const id of [e.seat, ...e.to])
              heard.set(id, heard.get(id)! + 1);
        }
        // Nobody is in two places.
        const seats = [...inside.values()].flatMap((r) => [...r]);
        assert.equal(new Set(seats).size, seats.length);
      }
      if (m.game.phase !== 'discovery') assert.deepEqual(m.open.rooms, []);
      for (const mind of m.minds)
        assert.equal(mind.heard.length, heard.get(mind.seat), mind.seat);
    }
    assert.ok(joined > 0, 'nobody ever joined a conversation');
    assert.deepEqual(m.checks.failed, []);
    // The record has who stood together, and not a word of what was said.
    assert.ok(m.open.together.length > 5);
    for (const t of m.open.together)
      assert.deepEqual(Object.keys(t).toSorted(), ['day', 'seats']);
    assert.ok(m.open.spoken.every((s) => !('with' in s)));
  }
});

void test('a line kept with the wrong player is caught', () => {
  const m = table('caught');
  whispers(m, 's1', ['s2'], role('detective'));
  const line = m.minds.find((x) => x.seat === 's1')!.heard[0];
  assert.deepEqual(overheard(m, line), []);
  m.minds.find((x) => x.seat === 's5')!.heard.push(line);
  assert.match(overheard(m, line)[0], /heard what .+ said in private/);
  m.minds.find((x) => x.seat === 's5')!.heard.pop();
  m.minds.find((x) => x.seat === 's2')!.heard.pop();
  assert.match(overheard(m, line)[0], /did not hear/);
});

void test('the AI Storyteller is given what was said aloud and no private line', () => {
  const m = startMatch(aiSettings('horrorsPlus', 9, 'teller'));
  const given: string[] = [];
  const events = playOut(m, {
    ...ENGINE,
    turn: (...args) => {
      given.push(JSON.stringify(args[5]));
      return ENGINE.turn(...args);
    },
  });
  const lines = only(events, 'say').filter((e) => e.claim);
  assert.ok(lines.filter((e) => e.to).length > 20);
  // Every talk it was ever given is the public one up to some line of it.
  const aloud = lines.filter((e) => !e.to);
  const spoken = aloud.map((e) => ({ by: e.seat, claim: e.claim! }) as Spoken);
  const talks = new Set(
    Array.from({ length: spoken.length + 1 }, (_, n) =>
      JSON.stringify(saidAloud({ spoken: spoken.slice(0, n) })),
    ),
  );
  assert.ok(given.length > 20);
  for (const talk of given) assert.ok(talks.has(talk), talk);
});

void test('every Discovery has some public talk, and about three private conversations or more', () => {
  let conversations = 0;
  let days = 0;
  for (let i = 0; i < 8; i++) {
    const { events } = play(
      aiSettings(i % 2 ? 'horrorsPlus' : 'horrors', 8, `days-${i}`),
    );
    const mornings = Map.groupBy(
      events.filter((e) => e.phase === 'discovery'),
      (e) => e.cycle,
    );
    for (const [day, list] of mornings) {
      days++;
      conversations += only(list, 'join').filter((e) => e.begins).length;
      assert.ok(
        only(list, 'say').some((e) => e.claim && !e.to),
        `game ${i}, day ${day}`,
      );
    }
  }
  assert.ok(conversations / days >= 3, `${conversations} in ${days} days`);
});

void test('nobody is accused to their face, and whoever is asked in private is there to answer', () => {
  for (let i = 0; i < 6; i++) {
    const { events } = play(aiSettings('horrors', 9, `face-${i}`));
    for (const e of only(events, 'say')) {
      if (!e.to || !e.claim) continue;
      if (e.claim.kind === 'accuse')
        assert.ok(!e.to.includes(e.claim.target), e.text);
      if (e.claim.kind === 'ask')
        assert.ok(e.to.includes(e.claim.target), e.text);
      assert.notEqual(e.claim.kind, 'dare');
    }
  }
});

void test('somebody may say in private what they already said to others, but not twice to the same people', () => {
  const m = table('again', { skill: 'Expert' });
  whispers(m, 's1', ['s2'], role('detective'));
  says(m, 's3', { kind: 'ask', target: 's1', about: 'role' });
  const options = (seats: string[]) => {
    m.open.rooms = [{ id: 1, seats }];
    const sight = sightOf(m, 's1');
    const d = talkDecision(sight, think(sight), half, 'day');
    return [d.label, ...d.considered.map((c) => c.label)];
  };
  const line = sentence(role('detective'), 's1', () => '');
  assert.ok(!options(['s1', 's2']).includes(line));
  assert.ok(options(['s1', 's2', 's4']).includes(line));
});

void test('an able player turns down somebody they think is Evil and talks to somebody they trust', () => {
  const m = table('wary', { skill: 'Expert', archetype: 'Sleuth' });
  const sight = sightOf(m, 's1');
  const answer = (evil: number) => {
    const thought = think(sight);
    thought.evil.s5 = evil;
    return answerDecision(sight, thought, half, 's5');
  };
  assert.equal(answer(0.1).value, true);
  assert.equal(answer(0.9).value, false);
  assert.match(answer(0.9).why, /I do not trust/);
  const thought = think(sight);
  for (const id of Object.keys(thought.evil)) thought.evil[id] = 0.9;
  thought.evil.s4 = 0.02;
  assert.deepEqual(placeDecision(sight, thought, half).value, {
    to: 'aside',
    seat: 's4',
  });
});

void test('being seen with somebody who looks Evil on two days is a slight hint, and only for those who notice', () => {
  const change = (skill: 'New' | 'Expert', days: number[]) => {
    const m = table('seen', { skill });
    // Two players say they are what s1 knows they cannot be.
    says(m, 's8', role('detective'));
    const before = think(sightOf(m, 's1')).evil;
    for (const day of days) m.open.together.push({ day, seats: ['s8', 's4'] });
    return think(sightOf(m, 's1')).evil.s4 - before.s4;
  };
  assert.equal(change('Expert', [1, 1]), 0);
  const moved = change('Expert', [1, 2]);
  assert.ok(moved > 0 && moved < 0.06, String(moved));
  assert.equal(change('New', [1, 2]), 0);
  // A crowd says nothing about who is close to whom.
  assert.equal(
    daysTogether(
      { together: [1, 2].map((day) => ({ day, seats: ['a', 'b', 'c', 'd'] })) },
      'a',
      'b',
    ),
    0,
  );
});

void test('a game stored before there was private talk goes on and ends', () => {
  const m = startMatch(aiSettings('horrors', 8, 'older'));
  while (m.game.phase !== 'discovery') step(m);
  const old = JSON.parse(JSON.stringify(m)) as Match;
  delete (old.open as Partial<Match['open']>).rooms;
  delete (old.open as Partial<Match['open']>).together;
  for (const mind of old.minds) delete (mind as Partial<typeof mind>).heard;
  const events = playOut(old);
  assert.equal(old.ending?.kind, 'won');
  assert.deepEqual(old.checks.failed, []);
  assert.ok(only(events, 'join').length > 0);
});
