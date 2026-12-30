import test from 'node:test';
import assert from 'node:assert/strict';
import { role, teamsIn, type Curse, type Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { introduce } from '../lib/game/engine/night-run.ts';
import { suggestions } from '../lib/game/hms/suggestions.ts';
import { automaticWinner } from '../lib/game/rules/winner.ts';
import { travelerHints, winTraveler } from '../lib/game/rules/traveler-wins.ts';
import { winnerSentence } from '../lib/game/winner.ts';
import { deriveResult } from '../lib/social/derive.ts';
import { distributionText } from '../app/table/page/phase.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  choose,
  clock,
  finishNight,
  game,
  host,
  later,
  resolve,
  toNight,
  upTo,
} from './celestials.ts';

// A Traveler at a Divine Celestials table: on neither side for every ability,
// and with a goal of their own beside whoever wins.

// Seat 1 Astronaut, 2 a Traveler (dealt a Villager), 3 Halo, 4 Insomniac,
// 5 Stargazer, 6 Astrophage, 7 Shinigami.
const SKY = [
  'astronaut',
  'quasar',
  'halo',
  'insomniac',
  'stargazer',
  'astrophage',
  'grimreaper',
];
const TRAVELER = 'juror';
function table(curses: Record<number, Curse> = {}) {
  const g = game(SKY, curses);
  P(g, 2).role = P(g, 2).shown = TRAVELER;
  return g;
}
const told = (g: Game, r: string) =>
  suggestions(
    g,
    tasks(g).find((t) => t.role === r)!,
  );
const end = (g: Game, winner: string, extra = {}) =>
  execute(g, host, { action: 'end', winner, ...extra }, later());

void test('beside a Traveler, the Astronaut and the Halo count no Evil neighbor', () => {
  const g = table({ 3: 'sinful' });
  // Seat 7 and seat 1 sit next to each other, and seat 4 is Sinful.
  assert.equal(told(g, 'astronaut'), '1');
  choose(g, 3, { target: P(g, 1).id });
  const halo = tasks(g).find((t) => t.role === 'halo')!;
  assert.equal(suggestions(g, halo, g.nightChoices![halo.key]), '1');
  // Were the Traveler Evil, both numbers would be another one.
  P(g, 2).role = 'dyingstar';
  assert.equal(suggestions(g, halo, g.nightChoices![halo.key]), '2');
});

void test('an infection fears the Good neighbors of who died of it, not a Traveler', () => {
  const g = table();
  finishNight(g);
  g.hms!.infected = {
    target: P(g, 3).id,
    by: P(g, 6).id,
    night: g.night,
  };
  toNight(g);
  upTo(g, 'plague');
  resolve(g);
  const feared = [2, 4].map((n) => P(g, n).poisoned);
  assert.deepEqual(feared, [false, true]);
});

void test('Evil doesn’t learn of a Traveler, nor a Traveler of Evil', () => {
  const g = table();
  g.messages = [];
  introduce(g, later());
  assert.ok(g.messages.length > 0, 'at 7 players Evil is introduced');
  for (const m of g.messages) {
    assert.notEqual(m.to, P(g, 2).id);
    assert.doesNotMatch(JSON.stringify(m), /P2/);
  }
});

void test('a Traveler counts among the living when Evil’s win is checked', () => {
  const g = table();
  for (const n of [1, 3, 4, 5]) P(g, n).alive = false;
  assert.equal(automaticWinner(g), '', 'three live, one of them the Traveler');
  P(g, 6).alive = false;
  assert.equal(automaticWinner(g), 'Evil');
});

void test('a Traveler can’t be given a curse', () => {
  const g = table();
  const p = P(g, 2);
  const edit = {
    action: 'edit',
    player: p.id,
    name: p.name,
    role: TRAVELER,
    shown: TRAVELER,
    alive: true,
  };
  assert.throws(
    () => execute(g, host, { ...edit, curse: 'drunk' }, later()),
    /Villager/,
  );
  assert.equal(p.curse, undefined);
});

for (const winner of ['good', 'evil'])
  void test(`a met goal is kept while the game goes on, and stands beside ${winner}`, () => {
    const g = table();
    const p = P(g, 2);
    winTraveler(g, p, later(), 'testing');
    winTraveler(g, p, later(), 'testing again');
    assert.equal(g.phase, 'night', 'the game goes on');
    assert.deepEqual(travelerHints(g), [
      'Travelers who have met their goal: P2.',
    ]);
    assert.ok(
      view(g, host, 1, clock).hints.includes(
        'Travelers who have met their goal: P2.',
      ),
    );
    // Nothing on a player's page tells of it, their own included.
    for (const q of g.players)
      assert.doesNotMatch(
        JSON.stringify(view(g, { id: q.id, host: false }, 1, clock)),
        /met their goal|meets their goal/,
      );
    p.alive = false;
    end(g, winner);
    const team = winner === 'good' ? 'Good' : 'Evil';
    assert.equal(
      winnerSentence(g.winner),
      `${team} wins and the Traveler P2 (${role(TRAVELER)!.name}) also wins`,
    );
    const recap = view(g, { id: P(g, 1).id, host: false }, 1, clock).recaps[0];
    assert.ok(recap.winners.includes(p.id));
    const record = deriveResult(g, 1, 2)!;
    const seat = record.seats.find((s) => s.player === p.id)!;
    assert.deepEqual([seat.team, seat.won], ['neutral', true]);
  });

void test('a Traveler without their goal is named as no winner, whoever wins', () => {
  for (const winner of ['good', 'evil']) {
    const g = table();
    end(g, winner);
    assert.match(winnerSentence(g.winner), /wins and no Traveler wins$/);
    const seat = deriveResult(g, 1, 2)!.seats.find(
      (s) => s.player === P(g, 2).id,
    )!;
    assert.deepEqual([seat.team, seat.won], ['neutral', false]);
    assert.equal(
      view(g, host, 1, clock).recaps[0].winners.includes(P(g, 2).id),
      false,
    );
  }
});

void test('the Storyteller announces a Traveler with the winners, or takes them out', () => {
  const g = table();
  const field = () =>
    view(g, host, 1, clock)
      .controls.find((c) => c.action === 'end')!
      .fields.find((f) => f.key === `traveler_${P(g, 2).id}`)!;
  assert.equal(field().value, false);
  winTraveler(g, P(g, 2), later(), 'testing');
  assert.equal(field().value, true);
  end(g, 'good', { [`traveler_${P(g, 2).id}`]: false });
  assert.equal(winnerSentence(g.winner), 'Good wins and no Traveler wins');
});

void test('a table without a Traveler ends as before', () => {
  const g = game(SKY);
  end(g, 'good');
  assert.equal(g.winner, 'Good');
});

void test('the counts name Travelers when the script has any', () => {
  const counts = {
    townsfolk: 5,
    outsider: 0,
    traveler: 0,
    minion: 1,
    demon: 1,
  };
  for (const script of ['holyMoonStars', 'celestialsPlus', 'horrors'])
    assert.equal(
      /Traveler/.test(
        distributionText({
          script,
          roleDistribution: counts,
          customRoleDistribution: false,
          cursedCount: 0,
        } as Parameters<typeof distributionText>[0])!,
      ),
      teamsIn(script).includes('traveler'),
      script,
    );
});
